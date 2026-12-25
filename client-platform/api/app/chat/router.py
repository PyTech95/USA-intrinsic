"""Chat: one conversation per request, for the client and the service desk.

Messages travel over REST. The WebSocket only carries small signals ("something changed in
request X"), and the apps then read the data through the normal, permission-checked endpoints.
If the socket is not available the apps poll every 10 seconds.
"""
import asyncio
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from ..deps import ACCESS_COOKIE, CtxDep, Svc, limit, load_ctx
from ..errors import ApiError
from ..models import MessageOut
from ..notifications.service import notify, ticket_staff
from ..services import Conn
from ..tickets import service as tickets
from ..util import display_name, new_id, now, parse_iso
from ..views import public_message

router = APIRouter(tags=["Chat"])
log = logging.getLogger("client_platform.live")


class MessageIn(BaseModel):
    text: str = Field(default="", max_length=4000)
    attachment_ids: list[str] = Field(default=[], max_length=10)


async def _present(svc, ctx, messages: list[dict]) -> list[dict]:
    users = await tickets.users_map(svc, [m["sender_id"] for m in messages])
    atts = await tickets.attachments_map(svc, [a for m in messages for a in m.get("attachment_ids", [])])
    return [public_message(m, viewer=ctx, users=users, attachments=atts) for m in messages]


@router.get("/tickets/{ticket_id}/messages", response_model=list[MessageOut])
async def list_messages(ticket_id: str, ctx: CtxDep, svc: Svc, after: str | None = None, limit: int = 100):
    """Oldest first. `after` (a time) returns only newer messages, for polling."""
    ticket = await tickets.get_visible(svc, ctx, ticket_id)
    limit = max(1, min(limit, 200))
    q: dict = {"org_id": ticket["org_id"], "ticket_id": ticket_id}
    if after:
        q["created_at"] = {"$gt": parse_iso(after)}
        docs = await svc.db.messages.find(q, {"_id": 0}).sort([("created_at", 1)]).to_list(length=limit)
    else:
        docs = await svc.db.messages.find(q, {"_id": 0}).sort([("created_at", -1)]).to_list(length=limit)
        docs.reverse()
    return await _present(svc, ctx, docs)


@router.post("/tickets/{ticket_id}/messages", response_model=MessageOut, status_code=201)
async def send_message(ticket_id: str, body: MessageIn, ctx: CtxDep, svc: Svc):
    ticket = await tickets.get_visible(svc, ctx, ticket_id)
    text = body.text.strip()
    if not text and not body.attachment_ids:
        raise ApiError(400, "Please type a message or add a file.", "empty_message")
    if ticket["status"] in ("closed", "cancelled"):
        raise ApiError(409, "This request is closed. Please send a new request.", "request_closed")
    await limit(svc, "message:" + ctx.id, 120, 600)
    t = now()
    message = {"id": new_id(), "ticket_id": ticket_id, "org_id": ticket["org_id"], "sender_id": ctx.id,
               "sender_kind": ctx.kind, "text": text, "attachment_ids": [], "read_by": [ctx.id], "created_at": t}
    message["attachment_ids"] = await tickets.link_attachments(svc, ticket["org_id"], ctx.id,
                                                               body.attachment_ids, ticket_id)
    await svc.db.messages.insert_one(dict(message))
    upd: dict = {"last_message_at": t, "updated_at": t}
    if ctx.is_staff and not ticket.get("first_response_at"):
        upd["first_response_at"] = t
    await svc.db.tickets.update_one({"id": ticket_id}, {"$set": upd})
    ticket = {**ticket, **upd}
    n = ticket["number"]
    if ctx.is_staff:
        await notify(svc, "ticket.message", [ticket["requester_id"]],
                     title=f"New message from {display_name(ctx.user.get('name', ''))}",
                     body=f"#{n} {ticket['subject']}", link=f"/requests/{ticket_id}/chat",
                     push_body=f"New message about your request #{n}")
    else:
        if ticket["status"] == "waiting_on_client":
            ticket = await tickets.set_status(svc, ticket, "in_progress", actor=ctx, quiet=True)
        await notify(svc, "staff.message.new", await ticket_staff(svc, ticket), title="New client message",
                     body=f"#{n} {ticket['subject']}", link=f"/staff/requests/{ticket_id}")
    await svc.hub.to_ticket(ticket, {"type": "message.new", "ticket_id": ticket_id, "number": n,
                                     "message_id": message["id"], "sender_kind": ctx.kind})
    if svc.desk:
        await svc.desk.comment_added(svc, ticket, message)
    return (await _present(svc, ctx, [message]))[0]


@router.post("/tickets/{ticket_id}/read")
async def mark_read(ticket_id: str, ctx: CtxDep, svc: Svc):
    ticket = await tickets.get_visible(svc, ctx, ticket_id)
    result = await svc.db.messages.update_many({"ticket_id": ticket_id, "read_by": {"$ne": ctx.id}},
                                               {"$addToSet": {"read_by": ctx.id}})
    if result.modified_count:
        await svc.hub.to_ticket(ticket, {"type": "message.read", "ticket_id": ticket_id, "reader_kind": ctx.kind})
    return {"read": result.modified_count}


# --------------------------------------------------------------------------- live connection
async def _ws_ctx(websocket: WebSocket, svc):
    """Browser: the HttpOnly cookie, with an Origin check. Phone: the first message carries the
    access token, so it never appears in a URL or a log.

    The phone app connects with ?auth=token. That matters where its browser preview is served from
    the same address as the portal: the browser then sends the portal's cookie with the app's
    connection too, and without the marker the app would get the live signals of whoever is
    signed in to the portal instead of its own."""
    origin = websocket.headers.get("origin")
    by_token = websocket.query_params.get("auth") == "token"
    cookie = None if by_token else websocket.cookies.get(ACCESS_COOKIE)
    try:
        if cookie:
            allowed = {*svc.settings.origins, svc.settings.portal_url.rstrip("/")}
            if origin and origin.rstrip("/") not in allowed:
                # Without this line the only sign is a portal that updates every 10 seconds instead of at once.
                log.warning("Live connection refused: the page was opened at %s, which is not in PORTAL_URL or "
                            "CORS_ORIGINS. The portal now asks for news every 10 seconds instead.", origin)
                return None
            return await load_ctx(svc, cookie)
        first = await asyncio.wait_for(websocket.receive_json(), timeout=10)
        if first.get("type") != "auth" or not isinstance(first.get("token"), str):
            return None
        return await load_ctx(svc, first["token"])
    except (TimeoutError, ApiError, ValueError, KeyError):
        return None


@router.websocket("/chat/ws")
async def live(websocket: WebSocket):
    svc = websocket.app.state.svc
    await websocket.accept()
    try:
        ctx = await _ws_ctx(websocket, svc)
    except WebSocketDisconnect:
        return
    if ctx is None:
        await websocket.close(code=4401)
        return
    conn = Conn(ws=websocket, user_id=ctx.id, session_id=ctx.session["id"], org_id=ctx.org_id, kind=ctx.kind,
                role=ctx.role, scope=ctx.scope, location_ids=ctx.location_ids)
    svc.hub.add(conn)
    try:
        await websocket.send_json({"type": "ready"})
        while True:
            msg = await websocket.receive_json()
            kind = msg.get("type") if isinstance(msg, dict) else None
            if kind == "ping":
                # The app pings every 25 seconds; a signed-out session is closed here.
                session = await svc.db.sessions.find_one({"id": conn.session_id}, {"_id": 0, "revoked_at": 1})
                if not session or session.get("revoked_at"):
                    await websocket.close(code=4401)
                    break
                await websocket.send_json({"type": "pong"})
            elif kind == "typing" and isinstance(msg.get("ticket_id"), str):
                try:
                    ticket = await tickets.get_visible(svc, ctx, msg["ticket_id"])
                except ApiError:
                    continue
                name = display_name(ctx.user.get("name", "")) if ctx.is_staff else ctx.user.get("name", "")
                await svc.hub.to_ticket(ticket, {"type": "typing", "ticket_id": ticket["id"],
                                                 "user_id": ctx.id, "name": name, "sender_kind": ctx.kind},
                                        skip_user=ctx.id)
    except (WebSocketDisconnect, RuntimeError, ValueError):
        pass
    finally:
        svc.hub.remove(conn)

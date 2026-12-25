"""The Users page of a client manager or executive: invite, set role and offices, disable, remove."""
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..deps import Ctx, Svc, limit, org_of, require
from ..models import ClientRole, Email, Line, Message, UserOut
from ..views import public_user
from . import service

router = APIRouter(prefix="/users", tags=["Users"])
Manager = Annotated[Ctx, Depends(require("users.manage"))]


class InviteIn(BaseModel):
    email: Email
    name: Line = Field(min_length=2, max_length=120)
    role: ClientRole = "employee"
    scope: Literal["org", "locations"] = "org"
    location_ids: list[str] = Field(default=[], max_length=50)
    job_title: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=40)


class UserPatch(BaseModel):
    name: Line | None = Field(default=None, min_length=2, max_length=120)
    role: ClientRole | None = None
    scope: Literal["org", "locations"] | None = None
    location_ids: list[str] | None = Field(default=None, max_length=50)
    job_title: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=40)


@router.get("", response_model=list[UserOut])
async def list_users(ctx: Manager, svc: Svc):
    q: dict = {"org_id": ctx.org_id, "kind": "client", "deleted_at": None}
    if ctx.scope == "locations":
        q["location_ids"] = {"$in": ctx.location_ids}
    docs = await svc.db.users.find(q, {"_id": 0}).sort([("name", 1)]).to_list(length=1000)
    return [public_user(d) for d in docs]


@router.post("", response_model=UserOut, status_code=201)
async def invite(body: InviteIn, ctx: Manager, svc: Svc):
    await limit(svc, "invite:" + ctx.id, 60, 3600)
    org = await org_of(ctx, svc)
    user = await service.invite_client(svc, org=org, actor=ctx, **body.model_dump())
    return public_user(user)


@router.patch("/{user_id}", response_model=UserOut)
async def change(user_id: str, body: UserPatch, ctx: Manager, svc: Svc):
    org = await org_of(ctx, svc)
    user = await service.get_org_user(svc, ctx.org_id, user_id)
    return public_user(await service.update_client(svc, org=org, actor=ctx, user=user,
                                                   **body.model_dump(exclude_unset=True)))


@router.post("/{user_id}/disable", response_model=UserOut)
async def disable(user_id: str, ctx: Manager, svc: Svc):
    user = await service.get_org_user(svc, ctx.org_id, user_id)
    return public_user(await service.set_disabled(svc, actor=ctx, user=user, disabled=True))


@router.post("/{user_id}/enable", response_model=UserOut)
async def enable(user_id: str, ctx: Manager, svc: Svc):
    user = await service.get_org_user(svc, ctx.org_id, user_id)
    return public_user(await service.set_disabled(svc, actor=ctx, user=user, disabled=False))


@router.post("/{user_id}/resend-invitation", response_model=Message)
async def resend(user_id: str, ctx: Manager, svc: Svc):
    await limit(svc, "invite:" + ctx.id, 60, 3600)
    org = await org_of(ctx, svc)
    user = await service.get_org_user(svc, ctx.org_id, user_id)
    await service.send_invitation(svc, user, org["name"])
    return {"detail": "The invitation was sent again."}


@router.post("/{user_id}/reset-second-factor", response_model=Message)
async def reset_second_factor(user_id: str, ctx: Manager, svc: Svc):
    user = await service.get_org_user(svc, ctx.org_id, user_id)
    await service.reset_second_factor(svc, actor=ctx, user=user)
    return {"detail": "Done. They will set up the authenticator app again at the next sign-in."}


@router.delete("/{user_id}", response_model=Message)
async def remove(user_id: str, ctx: Manager, svc: Svc):
    user = await service.get_org_user(svc, ctx.org_id, user_id)
    await service.remove(svc, actor=ctx, user=user)
    return {"detail": "The user was removed."}

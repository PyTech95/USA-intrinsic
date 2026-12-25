"""Adding, changing and removing users. Used by a client manager (their own organization) and by
staff (any organization, by role)."""
from ..audit import audit
from ..auth.service import is_demo_account, revoke_all
from ..config import COMPANY_NAME
from ..errors import ApiError, forbidden, not_found
from ..notifications.service import notify
from ..permissions import CLIENT_ROLES, SENIOR_STAFF_ROLES, STAFF_ROLES
from ..services import Services
from ..util import new_id, now


def _check_locations(org: dict, location_ids: list[str]) -> list[str]:
    known = {x["id"] for x in org.get("locations") or []}
    ids = list(dict.fromkeys(location_ids or []))
    if any(i not in known for i in ids):
        raise ApiError(400, "Please choose offices of this organization.", "bad_location")
    return ids


def _manager_may_touch(actor, target_role: str, target_locations: list[str], scope: str) -> None:
    """Extra limits for a client manager; staff are checked by capability in the router."""
    if actor.is_staff:
        return
    if target_role == "executive" and actor.role != "executive":
        raise forbidden()
    if actor.scope == "locations":
        if scope == "org" or not target_locations or not set(target_locations) <= set(actor.location_ids):
            raise forbidden()


def staff_may_touch(actor, user: dict) -> None:
    """Who may change a staff account: an administrator the service desk and the account
    managers, a super administrator every staff account."""
    if user["kind"] != "staff":
        return
    if not actor.can("staff.admin") or (user["role"] in SENIOR_STAFF_ROLES and not actor.can("staff.accounts")):
        raise forbidden()


def _domain_allowed(org: dict | None, email: str) -> None:
    domains = [d.lower() for d in (org or {}).get("allowed_email_domains") or []]
    if domains and email.split("@")[-1] not in domains:
        raise ApiError(400, f"Please use a work email address ending in {' or '.join('@' + d for d in domains)}.",
                       "email_domain_not_allowed")


async def _active_super_administrators(svc: Services) -> int:
    return await svc.db.users.count_documents({"kind": "staff", "role": "super_administrator",
                                               "status": {"$in": ["active", "invited"]}, "deleted_at": None})


async def _active_executives(svc: Services, org_id: str) -> int:
    return await svc.db.users.count_documents({"org_id": org_id, "kind": "client", "role": "executive",
                                               "status": {"$in": ["active", "invited"]}})


async def get_org_user(svc: Services, org_id: str, user_id: str) -> dict:
    user = await svc.db.users.find_one({"id": user_id, "org_id": org_id, "kind": "client",
                                        "deleted_at": None}, {"_id": 0})
    if not user:
        raise not_found("That user")
    return user


async def invite_client(svc: Services, *, org: dict, actor, email: str, name: str, role: str,
                        scope: str = "org", location_ids: list[str] | None = None, job_title: str | None = None,
                        phone: str | None = None) -> dict:
    if role not in CLIENT_ROLES:
        raise ApiError(400, "Please choose a role.", "bad_role")
    _domain_allowed(org, email)
    if await svc.db.users.find_one({"email": email}, {"_id": 0, "id": 1}):
        raise ApiError(409, "That email address already has an account.", "email_in_use")
    locations = _check_locations(org, location_ids or [])
    if role == "employee":
        scope = "org"
    _manager_may_touch(actor, role, locations, scope)
    t = now()
    user = {"id": new_id(), "org_id": org["id"], "kind": "client", "role": role, "scope": scope,
            "location_ids": locations, "name": name.strip(), "email": email, "phone": phone,
            "job_title": job_title, "status": "invited", "totp": {"enabled": False}, "notification_prefs": {},
            "last_login_at": None, "deleted_at": None, "invited_by": actor.id, "created_at": t, "updated_at": t}
    await svc.db.users.insert_one(dict(user))
    await send_invitation(svc, user, org["name"])
    await audit(svc, "user.invited", actor=actor, org_id=org["id"], target=user["id"], detail={"role": role})
    return user


async def invite_staff(svc: Services, *, actor, email: str, name: str, role: str) -> dict:
    if role not in STAFF_ROLES:
        raise ApiError(400, "Please choose a role.", "bad_role")
    if role in SENIOR_STAFF_ROLES and not actor.can("staff.accounts"):
        raise forbidden()                     # only a super administrator makes administrators
    if await svc.db.users.find_one({"email": email}, {"_id": 0, "id": 1}):
        raise ApiError(409, "That email address already has an account.", "email_in_use")
    t = now()
    user = {"id": new_id(), "org_id": None, "kind": "staff", "role": role, "scope": "org", "location_ids": [],
            "name": name.strip(), "email": email, "phone": None, "job_title": None, "status": "invited",
            "totp": {"enabled": False}, "notification_prefs": {}, "last_login_at": None, "deleted_at": None,
            "invited_by": actor.id, "created_at": t, "updated_at": t}
    await svc.db.users.insert_one(dict(user))
    await send_invitation(svc, user, COMPANY_NAME)
    await audit(svc, "user.invited", actor=actor, org_id=None, target=user["id"], detail={"role": role})
    return user


async def send_invitation(svc: Services, user: dict, org_name: str) -> None:
    link = "/staff" if user["kind"] == "staff" else "/sign-in"
    await notify(svc, "user.invited", [user["id"]], title="Invitation", body="", link=link,
                 email={"subject": f"Your {COMPANY_NAME} client app account",
                        "heading": f"Welcome to the {COMPANY_NAME} client app",
                        "paragraphs": [f"An account was created for you ({org_name}).",
                                       "Sign in with this email address. We send you a 6-digit code, "
                                       "so there is no password to remember.",
                                       "You can use the portal in any browser, or the app on your phone."],
                        "button_label": "Sign in"})


async def update_client(svc: Services, *, org: dict, actor, user: dict, name: str | None = None,
                        role: str | None = None, scope: str | None = None, location_ids: list[str] | None = None,
                        job_title: str | None = None, phone: str | None = None) -> dict:
    _manager_may_touch(actor, user["role"], user.get("location_ids") or [], user.get("scope") or "org")
    upd: dict = {}
    if name is not None:
        upd["name"] = name.strip()
    if job_title is not None:
        upd["job_title"] = job_title.strip() or None
    if phone is not None:
        upd["phone"] = phone.strip() or None
    new_role = role if role is not None else user["role"]
    new_scope = scope if scope is not None else (user.get("scope") or "org")
    new_locations = _check_locations(org, location_ids) if location_ids is not None \
        else (user.get("location_ids") or [])
    if new_role == "employee":
        new_scope = "org"
    if role is not None and role != user["role"]:
        if role not in CLIENT_ROLES:
            raise ApiError(400, "Please choose a role.", "bad_role")
        if user["id"] == actor.id:
            raise ApiError(400, "You cannot change your own role.", "own_role")
        if user["role"] == "executive" and await _active_executives(svc, org["id"]) <= 1:
            raise ApiError(400, "This is the last executive. Add another executive first.", "last_executive")
    _manager_may_touch(actor, new_role, new_locations, new_scope)
    upd.update({"role": new_role, "scope": new_scope, "location_ids": new_locations, "updated_at": now()})
    await svc.db.users.update_one({"id": user["id"]}, {"$set": upd})
    if new_role != user["role"]:
        await audit(svc, "user.role_changed", actor=actor, org_id=org["id"], target=user["id"],
                    detail={"from": user["role"], "to": new_role})
        await revoke_all(svc, user["id"], reason="role_changed")  # the next sign-in carries the new role
    return {**user, **upd}


async def change_staff_role(svc: Services, *, actor, user: dict, role: str) -> dict:
    """Give a staff account another role. Its sessions end, so the next sign-in carries the new role."""
    if role not in STAFF_ROLES:
        raise ApiError(400, "Please choose a role.", "bad_role")
    if user["id"] == actor.id:
        raise ApiError(400, "You cannot change your own role.", "own_role")
    staff_may_touch(actor, user)
    if role in SENIOR_STAFF_ROLES and not actor.can("staff.accounts"):
        raise forbidden()                     # only a super administrator makes administrators
    await svc.db.users.update_one({"id": user["id"]}, {"$set": {"role": role, "updated_at": now()}})
    await audit(svc, "user.role_changed", actor=actor, org_id=None, target=user["id"],
                detail={"from": user["role"], "to": role})
    await revoke_all(svc, user["id"], reason="role_changed")
    return {**user, "role": role}


async def change_email(svc: Services, *, actor, user: dict, email: str) -> dict:
    """Change the address a person signs in with. Only a super administrator may do this (the
    router checks it). The person is signed out everywhere and signs in again with the new
    address; the authenticator app stays as it is. The old address is told, so a change nobody
    asked for is noticed."""
    old = user["email"]
    if email == old:
        return user
    if user["kind"] == "client":
        _domain_allowed(await svc.db.organizations.find_one({"id": user["org_id"]}, {"_id": 0}), email)
    if await svc.db.users.find_one({"email": email}, {"_id": 0, "id": 1}):
        raise ApiError(409, "That email address already has an account.", "email_in_use")
    await svc.db.users.update_one({"id": user["id"]}, {"$set": {"email": email, "updated_at": now()}})
    await svc.db.otp_codes.delete_many({"email": {"$in": [old, email]}})
    await revoke_all(svc, user["id"], reason="email_changed")
    await audit(svc, "user.email_changed", actor=actor, org_id=user.get("org_id"), target=user["id"],
                detail={"from": old, "to": email})
    if not is_demo_account(svc, old, user):   # a demo never sends mail to a sample or a named person's address
        await svc.spawn(svc.mailer.send(
            old, "Your sign-in address was changed", "Your sign-in address was changed",
            [f"From now on you sign in to the {COMPANY_NAME} client app and portal with {email}.",
             "If you did not expect this change, please call the service desk."]))
    return {**user, "email": email}


async def _guard_removal(svc: Services, actor, user: dict) -> None:
    _manager_may_touch(actor, user["role"], user.get("location_ids") or [], user.get("scope") or "org")
    staff_may_touch(actor, user)
    if user["id"] == actor.id:
        raise ApiError(400, "You cannot remove or disable your own account here.", "own_account")
    if user["kind"] == "staff" and user["role"] == "super_administrator" and user["status"] != "disabled" \
            and await _active_super_administrators(svc) <= 1:
        raise ApiError(400, "This is the last super administrator. Make another person a super administrator "
                       "first.", "last_super_administrator")
    if user["kind"] == "client" and user["role"] == "executive" and user["status"] != "disabled" \
            and await _active_executives(svc, user["org_id"]) <= 1:
        raise ApiError(400, "This is the last executive. Add another executive first.", "last_executive")


async def set_disabled(svc: Services, *, actor, user: dict, disabled: bool) -> dict:
    if disabled:
        await _guard_removal(svc, actor, user)
    status = "disabled" if disabled else ("active" if user.get("last_login_at") else "invited")
    await svc.db.users.update_one({"id": user["id"]}, {"$set": {"status": status, "updated_at": now()}})
    if disabled:
        await revoke_all(svc, user["id"], reason="disabled")
    await audit(svc, "user.disabled" if disabled else "user.enabled", actor=actor, org_id=user.get("org_id"),
                target=user["id"])
    return {**user, "status": status}


async def remove(svc: Services, *, actor, user: dict, reason: str = "removed") -> None:
    """Remove a user. The record stays so old requests still make sense, but the person's
    details are erased: the name becomes "Former user"."""
    await _guard_removal(svc, actor, user)
    await revoke_all(svc, user["id"], reason="removed")
    # What belonged to the person alone goes with them: their push tokens, their notification
    # list, the questions they asked and their lesson progress. Requests and chats stay with
    # the organization, under the name "Former user".
    for name in ("push_tokens", "notifications", "ai_conversations", "lesson_progress"):
        await svc.db[name].delete_many({"user_id": user["id"]})
    await svc.db.users.update_one({"id": user["id"]}, {"$set": {
        "name": "Former user", "email": f"removed-{user['id']}@removed.invalid", "phone": None, "job_title": None,
        "status": "disabled", "totp": {"enabled": False}, "notification_prefs": {}, "deleted_at": now(),
        "updated_at": now()}})
    await audit(svc, "account.deleted" if reason == "deletion_request" else "user.removed", actor=actor,
                org_id=user.get("org_id"), target=user["id"])


async def reset_second_factor(svc: Services, *, actor, user: dict) -> None:
    """For a lost phone: the user sets up the authenticator app again at the next sign-in."""
    _manager_may_touch(actor, user["role"], user.get("location_ids") or [], user.get("scope") or "org")
    staff_may_touch(actor, user)
    await svc.db.users.update_one({"id": user["id"]}, {"$set": {"totp": {"enabled": False}, "updated_at": now()}})
    await revoke_all(svc, user["id"], reason="second_factor_reset")
    await audit(svc, "user.second_factor_reset", actor=actor, org_id=user.get("org_id"), target=user["id"])

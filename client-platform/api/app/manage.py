"""Small commands for the person who runs the server.

    python -m app.manage create-admin --email name@company.com --name "Full Name"

Creates the first super administrator of the staff console on an empty database. The person
then signs in at /staff with a code sent to that address and sets up the authenticator app.
Afterwards the super administrator invites everyone else from the staff console."""
import argparse
import asyncio
import re
import sys

from .audit import audit
from .config import get_settings
from .db import close_client, ensure_indexes, make_client
from .permissions import SENIOR_STAFF_ROLES
from .services import build_services
from .util import new_id, now


async def create_admin(svc, email: str, name: str) -> dict:
    """Create a super administrator: the one staff account that can make administrators.
    Returns the user and whether it was created now."""
    email = email.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise ValueError("That does not look like an email address.")
    if len(name.strip()) < 2:
        raise ValueError("Please give the person's full name.")
    existing = await svc.db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        if existing["kind"] != "staff" or existing["role"] not in SENIOR_STAFF_ROLES:
            raise ValueError("That email address already belongs to an account that is not an administrator.")
        return {"user": existing, "created": False}
    t = now()
    user = {"id": new_id(), "org_id": None, "kind": "staff", "role": "super_administrator", "scope": "org",
            "location_ids": [], "name": name.strip(), "email": email, "phone": None, "job_title": None,
            "status": "invited", "totp": {"enabled": False}, "notification_prefs": {}, "last_login_at": None,
            "deleted_at": None, "invited_by": None, "created_at": t, "updated_at": t}
    await svc.db.users.insert_one(dict(user))
    await audit(svc, "user.invited", target=user["id"], detail={"role": "super_administrator", "by": "command line"})
    return {"user": user, "created": True}


async def _run(args) -> int:
    settings = get_settings()
    settings.check()
    if settings.in_memory:
        print("MONGO_URL=memory:// keeps nothing. Set MONGO_URL to the real database first.")
        return 2
    client = make_client(settings)
    try:
        svc = build_services(settings, client[settings.db_name])
        await ensure_indexes(svc.db)
        result = await create_admin(svc, args.email, args.name)
    except ValueError as exc:
        print(exc)
        return 1
    finally:
        await close_client(client)
    user = result["user"]
    if result["created"]:
        print(f"Created the super administrator {user['name']} <{user['email']}>.")
        print(f"Next: open {settings.portal_url.rstrip('/')}/staff, sign in with that address, and set up the "
              "authenticator app.")
    else:
        print(f"{user['email']} already has an administrator's account. Nothing was changed.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m app.manage", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    admin = sub.add_parser("create-admin", help="create the first super administrator of the staff console")
    admin.add_argument("--email", required=True)
    admin.add_argument("--name", required=True)
    return asyncio.run(_run(parser.parse_args()))


if __name__ == "__main__":
    sys.exit(main())

"""Audit log: append only. There is no endpoint that changes or deletes an entry."""
from ..services import Services
from ..util import new_id, now

ACTIONS = {
    "sign_in", "sign_in_failed", "sign_out", "user.invited", "user.role_changed", "user.email_changed", "user.removed",
    "user.disabled", "user.enabled", "user.second_factor_reset", "approval.decided", "document.downloaded",
    "ticket.status_changed", "ticket.merged", "notice.published", "advisory.published", "event.published",
    "feature.changed", "org.created", "org.updated", "settings.changed", "data.export",
    "account.deletion_requested", "account.deleted", "identity.check_requested", "identity.check_answered",
    "sessions.signed_out_everywhere", "retention.purged",
}


async def audit(svc: Services, action: str, *, actor=None, actor_id: str | None = None,
                actor_kind: str | None = None, org_id: str | None = None, target: str | None = None,
                detail: dict | None = None, ip: str | None = None) -> None:
    assert action in ACTIONS, f"unknown audit action {action}"
    if actor is not None:
        actor_id, actor_kind, ip = actor.id, actor.kind, ip or actor.ip
        org_id = org_id if org_id is not None else actor.org_id
    await svc.db.audit_log.insert_one({
        "id": new_id(), "at": now(), "actor_id": actor_id, "actor_kind": actor_kind or "system",
        "org_id": org_id, "action": action, "target": target,
        "ip_hash": svc.crypto.hash_ip(ip) if ip else None, "detail": detail or {},
    })

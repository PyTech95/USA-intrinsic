"""Database access. One place decides which MongoDB client is used, so it can be changed here only.

The driver is PyMongo's own async client. Motor, used by the website backend, was deprecated by
MongoDB on 14 May 2026; the two have the same style of calls (see docs/DECISIONS.md, D2).
MONGO_URL=memory:// starts an in-memory stand-in for tests and quick demos. It is refused in production.
"""
import logging

from .config import Settings

logger = logging.getLogger("client_platform")


def make_client(settings: Settings):
    if settings.in_memory:
        from mongomock_motor import AsyncMongoMockClient  # development dependency
        return AsyncMongoMockClient()
    from pymongo import AsyncMongoClient
    return AsyncMongoClient(settings.mongo_url, tz_aware=False, serverSelectionTimeoutMS=5000)


async def close_client(client) -> None:
    result = client.close()
    if hasattr(result, "__await__"):
        await result


# Every query in the code has an index here. Compound indexes start with org_id where the data is
# owned by a client organization. The same list is described in docs/ARCHITECTURE.md.
INDEXES: dict[str, list[tuple]] = {
    "organizations": [("id", {"unique": True}), ("slug", {"unique": True}), ("entra_tenant_ids", {})],
    "users": [("id", {"unique": True}), ("email", {"unique": True}),
              ([("org_id", 1), ("status", 1), ("role", 1)], {}), ([("kind", 1), ("role", 1), ("status", 1)], {})],
    "sessions": [("id", {"unique": True}), ([("user_id", 1), ("revoked_at", 1)], {}),
                 ("purge_at", {"expireAfterSeconds": 0})],
    "otp_codes": [("email", {}), ("expires_at", {"expireAfterSeconds": 0})],
    "ms_nonces": [("nonce_hash", {"unique": True}), ("expires_at", {"expireAfterSeconds": 0})],
    "push_tokens": [("expo_token", {"unique": True}), ("user_id", {}), ("session_id", {})],
    "counters": [("name", {"unique": True})],
    "tickets": [("id", {"unique": True}), ("number", {"unique": True}),
                ([("org_id", 1), ("requester_id", 1), ("created_at", -1)], {}),
                ([("org_id", 1), ("status", 1), ("created_at", -1)], {}),
                ([("org_id", 1), ("location_id", 1), ("created_at", -1)], {}),
                ([("org_id", 1), ("resolved_at", 1)], {}),
                ([("status", 1), ("urgent", -1), ("created_at", -1)], {}),
                ([("assignee_id", 1), ("status", 1)], {}),
                ([("category", 1), ("created_at", -1)], {})],
    "ticket_events": [([("org_id", 1), ("ticket_id", 1), ("created_at", 1)], {})],
    "messages": [("id", {"unique": True}), ([("org_id", 1), ("ticket_id", 1), ("created_at", 1)], {}),
                 ([("ticket_id", 1), ("sender_kind", 1), ("read_by", 1)], {})],
    "attachments": [("id", {"unique": True}), ([("org_id", 1), ("owner_id", 1), ("created_at", -1)], {}),
                    ([("ticket_id", 1)], {})],
    "approvals": [("id", {"unique": True}), ([("org_id", 1), ("status", 1), ("created_at", -1)], {}),
                  ([("approver_ids", 1), ("status", 1)], {}), ("ticket_id", {})],
    "notices": [("id", {"unique": True}), ([("published", 1), ("publish_at", -1)], {})],
    "advisories": [("id", {"unique": True}), ([("published", 1), ("publish_at", -1)], {})],
    "advisory_reads": [([("advisory_id", 1), ("user_id", 1)], {"unique": True})],
    "kb_articles": [("id", {"unique": True}), ([("org_id", 1), ("published", 1), ("category", 1)], {})],
    "documents": [("id", {"unique": True}), ([("org_id", 1), ("category", 1), ("created_at", -1)], {})],
    "events": [("id", {"unique": True}), ([("published", 1), ("starts_at", 1)], {})],
    "event_registrations": [([("event_id", 1), ("user_id", 1)], {"unique": True})],
    "service_catalog": [("id", {"unique": True}), ([("active", 1), ("order", 1)], {})],
    "notifications": [("id", {"unique": True}), ([("user_id", 1), ("created_at", -1)], {}),
                      ([("user_id", 1), ("read_at", 1)], {})],
    "audit_log": [([("at", -1), ("id", -1)], {}), ([("org_id", 1), ("at", -1)], {}), ([("action", 1), ("at", -1)], {})],
    "verifications": [("id", {"unique": True}), ([("user_id", 1), ("status", 1)], {})],
    "deletion_requests": [("user_id", {})],
    "assets": [("id", {"unique": True}), ([("org_id", 1), ("label", 1)], {})],
    "licenses": [("id", {"unique": True}), ([("org_id", 1), ("name", 1)], {})],
    "invoices": [("id", {"unique": True}), ([("org_id", 1), ("issued_at", -1)], {})],
    "security_snapshots": [([("org_id", 1), ("at", -1)], {})],
    "lessons": [("id", {"unique": True}), ([("published", 1), ("due_at", 1)], {})],
    "lesson_progress": [([("lesson_id", 1), ("user_id", 1)], {"unique": True}),
                        ([("org_id", 1), ("lesson_id", 1)], {})],
    "roadmap_items": [("id", {"unique": True}), ([("org_id", 1), ("quarter", 1)], {})],
    "ai_conversations": [("id", {"unique": True}), ([("org_id", 1), ("created_at", -1)], {})],
    "cache": [("key", {"unique": True})],
    "settings": [("key", {"unique": True})],
}


async def ensure_indexes(db, in_memory: bool = False) -> None:
    for name, specs in INDEXES.items():
        for keys, options in specs:
            await db[name].create_index(keys, **options)
    if not in_memory:
        # Search in the knowledge base. The in-memory stand-in has no text index and uses a word match.
        await db.kb_articles.create_index([("title", "text"), ("keywords", "text"), ("body", "text")],
                                          name="kb_text", weights={"title": 5, "keywords": 3, "body": 1})


async def ping(db) -> bool:
    try:
        await db.command("ping")
        return True
    except Exception:  # noqa: BLE001 - any failure means "not ready"
        logger.warning("database_not_reachable")
        return False

"""ServiceDeskAdapter: the link between requests in this platform and the service desk tool.

`builtin` is the default: the staff console is the service desk, so there is nothing to sync.
A connector for the tool Intrinsic Technology Group names (open decision 2) implements the same
four methods. No vendor connector is written before the tool is named.

Rules for a real connector:
- Requests sync both ways. `ticket_created` / `ticket_updated` / `comment_added` push changes out;
  `fetch_changes` pulls changes in and applies them with tickets.service.set_status and friends.
- Every outgoing call carries an idempotency key (the ticket id plus the event id), so a retry
  never creates a duplicate in the other system.
- The result is written to ticket.external: {system, id, url, sync_status, last_synced_at}.
  sync_status is one of: not_needed, pending, synced, failed.
"""
from typing import Protocol


class ServiceDeskAdapter(Protocol):
    name: str

    async def ticket_created(self, svc, ticket: dict) -> None: ...
    async def ticket_updated(self, svc, ticket: dict) -> None: ...
    async def comment_added(self, svc, ticket: dict, message: dict) -> None: ...
    async def fetch_changes(self, svc) -> int: ...


class BuiltinDesk:
    name = "builtin"

    async def ticket_created(self, svc, ticket: dict) -> None:
        return None

    async def ticket_updated(self, svc, ticket: dict) -> None:
        return None

    async def comment_added(self, svc, ticket: dict, message: dict) -> None:
        return None

    async def fetch_changes(self, svc) -> int:
        return 0


ADAPTERS = {"builtin": BuiltinDesk}


def make_desk(name: str):
    try:
        return ADAPTERS[(name or "builtin").strip().lower()]()
    except KeyError as exc:
        raise RuntimeError(f"SERVICE_DESK_ADAPTER={name!r} is not available. Available: {sorted(ADAPTERS)}") from exc

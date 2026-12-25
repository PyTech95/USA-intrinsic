"""AssistantProvider: instant answers.

The default answers by search only: it shows the steps of the best-matching knowledge base
article with the line "From your company knowledge base". No language model is called.
A language model may be added only after the client approves the provider and the data handling
(open decision 9), and then it may read knowledge base text only: never requests, chats or
personal data.
"""
from typing import Protocol

from ..kb.router import public_article, search

SOURCE_LABEL = "From your company knowledge base"


class AssistantProvider(Protocol):
    async def answer(self, svc, org: dict, question: str) -> dict: ...


class SearchOnlyAssistant:
    async def answer(self, svc, org: dict, question: str) -> dict:
        matches = await search(svc, org["id"], question, limit_=4)
        if not matches:
            return {"answer": None, "source_label": None, "related": []}
        best, rest = matches[0], matches[1:]
        return {"answer": public_article(best), "source_label": SOURCE_LABEL,
                "related": [{"id": a["id"], "title": a["title"],
                             "steps": len(a.get("steps") or [])} for a in rest]}


def assistant_for(org: dict):
    return SearchOnlyAssistant()

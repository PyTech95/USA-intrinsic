"""Case study: Managed IT Transition for a Multi-Site Organization (supplied by the client).

This is the client's revised version ("Final Revised", received 29 Dec 2026) of the Month 1 case
study. It replaces the longer two-document version prepared on 22 Dec 2026 ("Managed IT Transition
and Client Onboarding"), which was never published.

Wording is the client's, checked word for word against the Word file. Differences, on purpose:
- The section "Intended Transition Outcomes" of the Word file is replaced by "The Outcome", three
  paragraphs the client sent on 29 Dec 2026 for the Case Studies version.
- The company is named in full. The supplied outcome text says "Intrinsic's managed IT services"
  and the brief's SEO title and meta description say "Intrinsic"; the client confirmed on
  29 Dec 2026 to use "Intrinsic Technology Group" everywhere. See SUPPLIED below for the originals.
- The bold line under the title in the Word file is the page's category line (`tag`).

The opening calls this a representative scenario and the exhibits illustrative planning documents.
That wording is the client's and stays until the client changes it. It carries no result figures.
Do not add any.

Publishing brief (internal part of the Word file), followed here: address, card text, callout,
hero and exhibit asset names, alt texts and positions (Exhibit 2 large, 1 and 3 as previews, all
three open at full size), captions as visible text, links to Managed IT Services, vCIO & vCISO
and Contact.

`sections` is a list of {"heading", "level", "blocks"} read by frontend/src/pages/CaseStudy.jsx
and backend/ssr_render.py. A block is one of:
  {"type": "p", "text": str}                      text may carry links written as [text](/address)
  {"type": "list", "ordered": bool, "items": [str | {"lead": str, "text": str}], "style": "cards" (optional)}
  {"type": "table", "columns": [str], "rows": [[str]]}
  {"type": "exhibit", "number": int, "title": str, "text": str, "image": str, "alt": str,
   "width": int, "height": int, "display": "wide" | "compact"}
"""
import asyncio

NAME = "Intrinsic Technology Group"
SLUG = "transitioning-to-managed-it-services"          # the address the brief proposes
PATH = f"/case-studies/{SLUG}"

# What the client supplied where the page differs (see the notes above).
SUPPLIED = {
    "seo_title": "Managed IT Transition and Client Onboarding | Intrinsic",
    "seo_description": "Explore Intrinsic’s approach to managed IT transitions for multi-site organizations, including discovery, security, support onboarding and ongoing oversight.",
    "outcome_first_paragraph": "The structured transition enabled the client to move to Intrinsic’s managed IT services while maintaining continuity of IT support across its business locations and remote workforce.",
}


def p(text):
    return {"type": "p", "text": text}


def exhibit(number, title, text, image, alt, display):
    """One of the three planning documents (2400 x 1560 in the Word file, exported without loss)."""
    return {"type": "exhibit", "number": number, "title": title, "text": text, "image": image, "alt": alt,
            "width": 2400, "height": 1560, "display": display}


SECTIONS = [
    {"heading": "The Challenge", "level": 2, "blocks": [
        p("Incomplete infrastructure inventories, undocumented administrative access, unverified backups and informal user support processes can complicate the transfer of IT responsibilities."),
        p("These challenges become particularly significant when knowledge of critical systems and their dependencies resides with an internal IT lead or an outgoing service provider."),
        p("The transition requires a structured approach to capturing this knowledge, establishing visibility across the technology environment and minimizing disruption to daily operations."),
    ]},
    {"heading": "The Transition Approach", "level": 2, "blocks": [
        p("Intrinsic Technology Group's transition process begins with discovery and documentation. Administrative access, users, endpoints, servers, network infrastructure and existing system configurations are reviewed to establish an understanding of the technology environment."),
        exhibit(1, "Exhibit 1 — Transition Readiness & Dependencies.",
                "The illustrative plan identifies administrative access, inventories, management tools, backup documentation and knowledge transfer as readiness inputs.",
                "/images/cases/transition-readiness-dependencies.webp",
                "Pre-deployment dependency register showing required inputs, verification evidence and the monitoring pilot readiness decision.",
                display="compact"),
        p("Monitoring and automated patch management are introduced through a phased deployment. Initial pilot implementations help identify technical dependencies and potential operational issues before management capabilities are extended across the organization."),
        p("The security review addresses endpoint protection, Microsoft 365, Microsoft Entra ID and existing backup arrangements. Identified gaps inform remediation priorities and ongoing management requirements."),
        exhibit(2, "Exhibit 2 — Technical Deployment & Validation Plan.",
                "The illustrative plan covers monitoring and patching pilots, endpoint security, Microsoft 365, Entra ID and backup validation.",
                "/images/cases/technical-deployment-validation-plan.webp",
                "Technical deployment register for monitoring, patching, endpoint security, Microsoft 365 and Entra ID, and backup oversight.",
                display="wide"),
        p("The help desk transition establishes a centralized support channel, providing employees with access to a client portal, service request procedures and escalation arrangements."),
        p("The transition approach includes a dedicated project manager, weekly client meetings, documented action items and clearly assigned responsibilities."),
        p("Following onboarding, ongoing [managed IT services](/services/managed-it) encompass user support, infrastructure, cloud services, cybersecurity and backup oversight. Regular [vCIO reviews](/services/vcio-vciso) support technology roadmap development, budgeting and the prioritization of future technology initiatives."),
        exhibit(3, "Exhibit 3 — Operational Handover & Service Readiness.",
                "The illustrative plan covers support routing, user onboarding, service ownership, documentation and ongoing technology reviews.",
                "/images/cases/operational-handover-service-readiness.webp",
                "Operational handover register covering help desk routing, user onboarding, service ownership, documentation and acceptance criteria.",
                display="compact"),
    ]},
    {"heading": "The Outcome", "level": 2, "blocks": [
        p("The structured transition enabled the client to move to Intrinsic Technology Group’s managed IT services while maintaining continuity of IT support across its business locations and remote workforce."),
        p("The transfer of critical technical knowledge reduced dependency on the outgoing provider, while defined service responsibilities gave employees and leadership clarity on how their technology environment was supported and managed."),
        p("The client gained greater visibility into its IT environment, clearer operational accountability, and a foundation for ongoing technology planning aligned with its business priorities."),
    ]},
]

SUMMARY = "A structured managed IT transition for a multi-site environment, covering discovery, access handover, security review and support onboarding."

CASE_STUDY = {
    "slug": SLUG,
    "title": "Managed IT Transition for a Multi-Site Organization",
    "card_title": "Managed IT Transition for a Multi-Site Organization",
    "tag": "Managed IT Services — Client Transition and Onboarding",
    "previous_titles": [],
    "content_revision": "managed-it-transition-v2",
    # Callout beside the "Case Study" label: the brief allows a verified outcome, none, or this.
    "stat": "Structured IT Transition",
    "summary": SUMMARY,
    "seo_title": "Managed IT Transition and Client Onboarding | Intrinsic Technology Group",
    "seo_description": "Explore Intrinsic Technology Group’s approach to managed IT transitions for multi-site organizations, including discovery, security, support onboarding and ongoing oversight.",
    "seo_keywords": "managed IT transition, IT onboarding, switching IT providers, multi-site managed IT, managed IT services, IT transition plan",
    "body": "\n".join([
        "Transitioning a multi-site organization to a new managed IT services provider requires a coordinated transfer of administrative access, technical documentation, infrastructure management, cybersecurity responsibilities and user support.",
        "This representative scenario illustrates Intrinsic Technology Group’s approach to onboarding an organization with office-based and remote employees, on-premises infrastructure and a Microsoft 365 environment. The exhibits are illustrative planning documents, not completed client records.",
    ]),
    "challenge": "",
    "approach": "",
    "results": [],
    "sections": SECTIONS,
    "image": "/images/cases/managed-it-transition-onboarding.webp",
    # The brief asks for alt text that describes the final artwork; this one is PyTech's.
    "image_alt": "Abstract illustration in blue and sage: many separate record cards on the left flow along lines into one organized central list, with servers, layered platforms and devices on the right.",
    "heroBg": "#ffffff",
    "about": "\n".join([
        "Intrinsic Technology Group is a managed IT services and cybersecurity partner headquartered in New York City. We help organizations manage technology as a critical business function, bringing together infrastructure, cloud services, cybersecurity, user support and business continuity under one accountable team.",
        "We serve as an outsourced IT partner or work alongside internal teams, combining experienced professionals, defined processes and ongoing oversight. From 24/7 IT support and monitoring to long-term planning, we help keep technology secure, reliable and aligned with business priorities.",
    ]),
    # The last line of the copy, with its link: the page's call to action.
    "closing": "[Speak with our team](/contact) about transitioning your organization to managed IT services.",
}

# Type sizes of the published case study pages (set there with the site's visual editor: title 28,
# section headings 22 to 28, About heading 22, opening line 18 to 22). A new page starts from the
# theme's larger sizes, so the same settings are stored for this page. The admin can change them
# in the visual editor like any other.
PAGE_STYLE = [
    ('[data-testid="case-study-title"]', {"fontSize": "28"}),
    ('[data-testid="case-study-intro"] p:nth-of-type(1)', {"fontSize": "20"}),
    ('[data-testid="case-study-section-0"] h2', {"fontSize": "24"}),
    ('[data-testid="case-study-section-1"] h2', {"fontSize": "24"}),
    ('[data-testid="case-study-section-2"] h2', {"fontSize": "24"}),
    ('[data-testid="case-study-about"] h2', {"fontSize": "22"}),
]


# Same name as in the other case-study scripts.
UPDATE = CASE_STUDY


async def main():
    """Apply the update to the database named in backend/.env (the same step runs on server start)."""
    import server
    import content_updates

    try:
        print(await content_updates.apply_managed_it_transition_case_study_v2(server.db, "manual"))
    finally:
        server.client.close()


if __name__ == "__main__":
    asyncio.run(main())

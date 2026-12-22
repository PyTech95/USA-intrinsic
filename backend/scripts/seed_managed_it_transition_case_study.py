"""Case study: Managed IT Transition and Client Onboarding (supplied by the client, Dec 2026).

The client sent two Word documents for the same case study: an abridged overview and the full
case study. Both are on one page, the overview first and the full case study below it, so the
site has one address for the subject instead of two near-identical pages.

Wording is the client's. Two things differ from the documents, on purpose:
- "ITG" is written out as "Intrinsic Technology Group" (the company name is written in full
  everywhere on the site).
- The company paragraph appears once, in the page's "About Intrinsic Technology Group" block.
  The abridged document's "Why Intrinsic Technology Group" paragraph says the same thing and
  is not repeated.

It describes a representative engagement, not a named client, so it carries no result figures.
Do not add any.

`sections` is a list of {"heading", "level", "blocks"} read by frontend/src/pages/CaseStudy.jsx
and backend/ssr_render.py. A block is one of:
  {"type": "p", "text": str}
  {"type": "list", "ordered": bool, "items": [str | {"lead": str, "text": str}], "style": "cards" (optional)}
  {"type": "table", "columns": [str], "rows": [[str]]}
"""
import asyncio

NAME = "Intrinsic Technology Group"


def p(text):
    return {"type": "p", "text": text}


def ul(*items):
    return {"type": "list", "ordered": False, "items": list(items)}


def ol(*items):
    return {"type": "list", "ordered": True, "items": list(items)}


def lead(label, text):
    return {"lead": label, "text": text}


def table(columns, *rows):
    return {"type": "table", "columns": list(columns), "rows": [list(r) for r in rows]}


# ---- Overview (the abridged document) ----
OVERVIEW = [
    {"heading": "The challenge", "level": 2, "blocks": [
        p("Undocumented access, incomplete inventories, unverified backups and informal user processes put a change of IT support at risk."),
        p("The risk grows when a long-time IT lead or outgoing provider holds knowledge that was never written down. The organization needs a handover that captures it without interrupting daily work."),
    ]},
    {"heading": "Our approach", "level": 2, "blocks": [
        ol(
            lead("Discover", "secure the access handover and inventory users, devices, servers and network."),
            lead("Stabilize", "deploy monitoring and automated patching, piloting before full rollout."),
            lead("Protect", "review endpoint security, Microsoft 365 and Entra ID controls, and backups."),
            lead("Go live", "launch help desk support with a client portal and clear instructions for staff."),
            lead("Improve", "guide planning and budgets through virtual CIO (vCIO) reviews."),
        ),
        p("A project manager leads the transition, with a weekly client check-in and a named owner for every action item."),
    ]},
    {"heading": "What we manage", "level": 2, "blocks": [
        ul(
            lead("Help desk", "user support, ticketing portal, onboarding and offboarding"),
            lead("Network and servers", "monitoring, patching, firewalls, switches and wireless"),
            lead("Cloud and identity", "Microsoft 365, Azure, Entra ID and Intune"),
            lead("Security", "endpoint detection and response, email security and awareness training"),
            lead("Continuity", "backup oversight and disaster recovery planning"),
            lead("Strategy", "technology roadmap, budgeting and procurement"),
        ),
    ]},
    {"heading": "What the client gains", "level": 2, "blocks": [
        {**ul(
            "A documented view of the IT environment",
            "Consistent monitoring, patching and backup oversight",
            "One support channel with tracked tickets",
            "A technology roadmap tied to budget",
        ), "style": "cards"},
    ]},
]

# ---- Full case study (the full document) ----
FULL = [
    {"heading": "Full case study", "level": 2, "id": "full-case-study", "divider": True, "blocks": []},
    {"heading": "Executive summary", "level": 3, "blocks": [
        p(f"{NAME}'s phased onboarding moves a multi-site organization to managed IT while day-to-day support continues. The work covers access handover, discovery, tooling, security, backup, help desk go-live and ongoing strategy. The goal is a documented, monitored and supportable environment with clear ownership."),
    ]},
    {"heading": "Engagement profile", "level": 3, "blocks": [
        p("This case study describes a representative engagement rather than a single named client."),
        table(
            ("Environment", "Typical scope"),
            ("Users and sites", "Multi-site, office and remote staff"),
            ("Endpoints", "Windows and macOS laptops and desktops"),
            ("Servers", "Hyper-V or VMware virtual servers, some on-premises file services"),
            ("Cloud", "Microsoft 365, Entra ID, Azure"),
            ("Network", "Firewalls, switches, wireless, VPN"),
            ("Services", "Help desk, network operations (NOC), virtual CIO (vCIO)"),
        ),
    ]},
    {"heading": "The challenge", "level": 3, "blocks": [
        p("A change of IT support carries most risk where knowledge and access are undocumented."),
        ul(
            lead("Access", "admin credentials spread across staff, vendors or a previous provider."),
            lead("Visibility", "incomplete asset, server and application inventories."),
            lead("Overlap", "old and new monitoring or security agents can conflict."),
            lead("Recovery", "backup coverage and restore ability are often unverified."),
            lead("People processes", "user onboarding and offboarding handled informally."),
        ),
    ]},
    {"heading": "Transition approach", "level": 3, "blocks": [
        table(
            ("Phase", "Technical work", "Deliverable"),
            ("0. Pre-transition", "Collect runbooks, admin credentials and asset records by secure link; walk through sites; confirm vendor and ISP contacts", "Transition plan and access register"),
            ("1. Discovery and tooling", "Deploy monitoring agents; map the network with Auvik; audit servers and applications; apply patch policies; remove conflicting tools", "Asset inventory and network map"),
            ("2. Security and cloud", "Deploy or coordinate endpoint detection and response (EDR/MDR); add email security and DNS filtering; review backups; transfer cloud and software billing", "Security and backup baseline"),
            ("3. Help desk go-live", "Enable ticketing portal; tell staff how to get support; finalize onboarding and offboarding procedures", "Live support"),
            ("4. Steady state", "Hold operations reviews; build the technology roadmap; update the disaster recovery plan; plan budgets", "Roadmap and regular reporting"),
        ),
    ]},
    {"heading": "Indicative timeline", "level": 3, "blocks": [
        p("Timing depends on size, number of sites and how quickly access is handed over."),
        table(
            ("Period", "Milestone"),
            ("Before start", "Kickoff, access requests, site walkthrough planning"),
            ("Weeks 1\u20132", "Discovery and monitoring deployment"),
            ("Weeks 2\u20133", "Security, backup and cloud review"),
            ("Weeks 3\u20134", "Help desk go-live"),
            ("First 90 days", "Stabilization, operations meetings, roadmap development"),
        ),
        p("Larger or more complex environments can need two to three months before go-live."),
    ]},
    {"heading": "Roles and responsibilities", "level": 3, "blocks": [
        table(
            ("Role", f"{NAME} responsibility"),
            ("Project manager", "Transition plan, milestones, action items, status reporting"),
            ("Onboarding engineer", "Agent deployment, discovery, configuration"),
            ("Systems administrator", "Servers, network, cloud, escalations"),
            ("Help desk", "Ticket triage, user support, onboarding and offboarding"),
            ("vCIO", "Roadmap, budget planning, executive reviews"),
            ("Account manager", "Relationship and service oversight"),
        ),
        p("The client names a primary contact and backup, supplies access and records, and approves changes."),
    ]},
    {"heading": "Risks and mitigations", "level": 3, "blocks": [
        table(
            ("Risk", "Mitigation"),
            ("Missing or outdated credentials", "Request early, verify each login, store in a vault"),
            ("Key knowledge holder leaves", "Overlap period and written runbooks"),
            ("Agent or security tool conflicts", "Pilot first, then remove replaced tools"),
            ("Gap in backup coverage", "Keep existing backups until new coverage passes a restore test"),
            ("Service disruption", "Parallel operation and off-hours changes"),
            ("Staff unsure how to get help", "Go-live notice and help desk guide"),
        ),
    ]},
    {"heading": "Technical details", "level": 3, "blocks": []},
    {"heading": "Monitoring and patching", "level": 4, "blocks": [
        ul(
            "Pilot the remote monitoring agent on a small set of servers, then roll out to all servers and workstations.",
            "Install a network monitoring collector on a suitable host at each main site.",
            "Automate operating system, security and third-party application updates.",
        ),
    ]},
    {"heading": "Identity and devices", "level": 4, "blocks": [
        ul(
            "Administer Microsoft 365 and Entra ID, including Conditional Access policies.",
            "Enroll and provision devices with Microsoft Intune, using standard builds.",
            "Support remote access through VPN, Azure Virtual Desktop or Global Secure Access.",
        ),
    ]},
    {"heading": "Security", "level": 4, "blocks": [
        ul(
            "Coordinate EDR/MDR, whether newly deployed or under an existing contract.",
            "Run security awareness training and phishing simulations, for example with KnowBe4.",
            "Review Microsoft Secure Score and remediate gaps.",
        ),
    ]},
    {"heading": "Backup and recovery", "level": 4, "blocks": [
        ul(
            "Review servers, Microsoft 365 data and offsite copies, using tools such as Veeam or Datto.",
            "Test restores and write the business continuity and disaster recovery procedures.",
        ),
    ]},
    {"heading": "Documentation", "level": 4, "blocks": [
        ul(
            "Keep administrative credentials in a password vault with role-based access.",
            "Maintain asset inventory, network diagrams, vendor contacts and a change log.",
        ),
    ]},
    {"heading": "Governance and communication", "level": 3, "blocks": [
        ul(
            "A project manager owns the plan, with a weekly client sync during transition.",
            "Every action item has a named owner.",
            "Offboarding requests create an auditable ticket, including urgent account disables.",
        ),
    ]},
    {"heading": "Intended outcomes", "level": 3, "blocks": [
        ul(
            "A single documented view of users, devices, servers and vendors.",
            "Consistent patching, monitoring and backup oversight.",
            "One support channel with tracked tickets.",
            "A technology roadmap tied to budget planning.",
        ),
    ]},
    {"heading": "Measuring success", "level": 3, "blocks": [
        table(
            ("Measure", "What it shows"),
            ("Monitoring coverage", "Share of servers and workstations reporting"),
            ("Patch compliance", "Share of devices current on updates"),
            ("Restore test results", "Whether backups can be recovered"),
            ("SLA attainment", "Response and resolution against targets"),
            ("User satisfaction", "Feedback on closed tickets"),
            ("Documentation completeness", "Credentials, assets and procedures recorded"),
        ),
    ]},
    {"heading": "Next steps", "level": 3, "blocks": [
        p("A transition starts with a discovery conversation covering sites, users, systems, current support arrangements and target dates."),
    ]},
]

SUMMARY = f"How {NAME} moves a multi-site organization to managed IT while support keeps running."

CASE_STUDY = {
    "tag": "Multi-Site Organization \u00b7 Managed IT Transition",
    "title": "Managed IT Transition and Client Onboarding",
    "card_title": "Managed IT Transition and Client Onboarding",
    "previous_titles": [],
    "content_revision": "managed-it-transition-v1",
    # A representative engagement: no result figure to show.
    "stat": "Representative engagement",
    "summary": SUMMARY,
    "seo_title": f"Managed IT Transition and Onboarding | {NAME}",
    "seo_description": f"How {NAME} moves a multi-site organization to managed IT while support keeps running: phases, timeline, roles and risks.",
    "body": "\n".join([
        SUMMARY,
        "This overview describes a representative engagement: an organization with several locations, office and remote staff, on-premises servers and Microsoft 365.",
    ]),
    # The fixed "Challenge / Solution and Impact / Results" blocks are not used: the page shows `sections`.
    "challenge": "",
    "approach": "",
    "results": [],
    "sections": OVERVIEW + FULL,
    "cta": {
        "title": "Planning a change in IT support?",
        "link_text": f"Talk to {NAME}",
        "text": "about a transition plan for your organization.",
        "to": "/contact",
    },
    "related": [
        {"kind": "Article", "label": "When Is It Time to Change Your IT Service Provider?", "to": "/blog/when-to-change-it-service-provider"},
        {"kind": "Service", "label": "Managed IT Services", "to": "/services/managed-it"},
        {"kind": "Pricing", "label": "Managed IT Pricing", "to": "/managed-it-pricing"},
    ],
    "image": "/images/cases/case-managed-it-transition.webp",
    "heroBg": "#e9eef6",
    "about": f"{NAME} is a New York managed IT services provider founded in 2006. It is a certified Minority and Women-Owned Business Enterprise (MWBE). Its services span managed IT, cybersecurity, cloud and AI.",
    "contact_phone": "212-643-4808",
    "contact_linkedin": "https://www.linkedin.com/company/intrinsic",
}

# Same name as in the other case-study scripts, for server.py.
UPDATE = CASE_STUDY


async def main():
    import server
    import content_updates

    try:
        print(await content_updates.insert_case_study(server.db, CASE_STUDY))
    finally:
        server.client.close()


if __name__ == "__main__":
    asyncio.run(main())

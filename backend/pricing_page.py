"""Managed IT pricing page (/managed-it-pricing): the copy for the page source.

The React page (frontend/src/pages/PricingPage.jsx) shows the same text from
frontend/src/data/pricingPage.js; tests/test_pricing_page.py checks the two stay identical.
The price ranges are typical New York City market ranges for 2026 from published provider
pricing guides and industry surveys. They are not Intrinsic Technology Group's price list:
Intrinsic Technology Group prices each client's agreed scope.
"""

PRICING_PAGE = {
    "path": "/managed-it-pricing",
    "label": "Managed IT Pricing",
    "eyebrow": "Managed IT Pricing · New York City",
    "title": "How Much Does Managed IT Cost in New York City?",
    "seo_title": "Managed IT Pricing in NYC | Intrinsic Technology Group",
    "description": "What managed IT costs in New York City in 2026: per-user ranges, what each level includes, what changes the price, and a quick estimate for your team.",
    "tagline": "Typical ranges, what moves the price, and how to compare quotes.",
    "intro": [
        "In 2026, most New York City businesses pay about $100 to $200 per user a month for core managed IT, and $200 to $400 per user a month when advanced security and compliance are included. New York sits toward the upper end of national ranges because local IT labor costs more.",
        "Intrinsic Technology Group prices each client's agreed scope: we review your users, devices, locations, applications and security requirements, then give you a fixed monthly price and a written list of what is included.",
    ],
    "tiers": {
        "title": "Typical Price Ranges in New York City",
        "intro": "Per user, per month, for organizations of roughly 10 to 100 people. These are market ranges, not our price list.",
        "rows": [
            {"level": "Core managed IT", "range": "$100 to $175", "low": 100, "high": 175,
             "includes": "Help desk, monitoring, patching, backup, Microsoft 365 administration, endpoint protection",
             "fits": "Offices with standard needs and no regulated data"},
            {"level": "Managed IT with advanced security", "range": "$175 to $275", "low": 175, "high": 275,
             "includes": "Adds managed detection and response, email security, security awareness training, vulnerability management",
             "fits": "Professional services firms and nonprofits holding sensitive data"},
            {"level": "Regulated or compliance level", "range": "$250 to $400", "low": 250, "high": 400,
             "includes": "Adds compliance documentation, audit support and virtual CISO time",
             "fits": "Healthcare, financial services and law firms"},
        ],
        "note": "Ranges are based on published 2026 pricing guides from managed service providers and industry surveys.",
    },
    "estimator": {
        "title": "Get a Quick Estimate",
        "intro": "Choose your team size and the level of service to see a typical monthly and yearly range.",
        "disclaimer": "Estimate only. You receive a fixed price for your scope after a free review.",
    },
    "factors": {
        "title": "What Changes the Price",
        "items": [
            {"name": "Number of users", "body": "The price per user usually falls as a team passes about 25 and 50 users, because setup and tools are shared across more people."},
            {"name": "Security level", "body": "Detection and response, log monitoring and security awareness training add cost, and reduce risk."},
            {"name": "Compliance", "body": "Evidence for HIPAA, NYDFS Part 500 or SOC 2 needs written processes and more senior time."},
            {"name": "Onsite work", "body": "Ask whether onsite visits are included in the monthly fee or billed by the hour."},
            {"name": "Your environment", "body": "Older servers, several offices and extended support hours all add to the work."},
        ],
    },
    "models": {
        "title": "Per User, Per Device or a Fixed Fee",
        "items": [
            {"name": "Per user", "body": "Covers every device a person uses. The easiest model to budget as you hire."},
            {"name": "Per device", "body": "Suits offices with shared computers or a lot of equipment per person."},
            {"name": "Fixed monthly fee", "body": "Suits organizations whose headcount rarely changes."},
        ],
        "note": "Whatever the model, ask what counts as a project and is billed separately.",
    },
    "example": {
        "title": "A Worked Example",
        "body": [
            "A 25-person firm at $150 per user pays $3,750 a month, or $45,000 a year.",
            "The real comparison is with hiring. The median network and systems administrator in the New York City region earns $121,375 a year according to the New York State Department of Labor, before benefits, holidays and tools, and one person cannot cover every hour or every skill.",
        ],
        "source": {"label": "New York State Department of Labor", "to": "https://ny-labor.onconcourse.com/careers/15-1244"},
    },
    "faqs": [
        {"q": "What is the average cost of managed IT per user in NYC?", "a": "Most New York City businesses pay $100 to $200 per user a month for core managed IT, and $200 to $400 with advanced security and compliance."},
        {"q": "Why does managed IT cost more in New York?", "a": "Mainly labor. Computer and mathematical jobs in the New York metro area paid $64.31 an hour on average in May 2024, against $56.16 nationally, according to the US Bureau of Labor Statistics."},
        {"q": "Is there an onboarding fee?", "a": "Many providers charge for the work of documenting and securing your systems at the start. Ask for it to be quoted separately so you can compare offers."},
        {"q": "Is cybersecurity included in managed IT?", "a": "Basic protection is included at every level. Detection and response, training and compliance work come with the higher levels."},
        {"q": "Can we pay only for help desk support?", "a": "Yes. If you have your own IT person, co-managed IT lets you pay for the parts you need, such as the help desk, monitoring or security."},
        {"q": "How does Intrinsic Technology Group price managed IT?", "a": "We review your users, devices, locations, applications, security requirements and internal IT capabilities, agree the services and responsibilities, and give you a fixed monthly price for that scope."},
    ],
    "cta": {"title": "Get a Fixed Price for Your Organization", "body": "Tell us about your team and systems. After a short review we will send you a clear scope and a fixed monthly price."},
}

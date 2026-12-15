"""City pages for managed IT services: Boston and Washington, DC.

The text is the client's approved copy (PDFs received 8 Dec 2026), used as written. The same text
is shown by the React pages in `frontend/src/pages/LocationPage.jsx`; this copy lets the server
send the full page text in the page source, so search engines and AI assistants can read it
without running scripts. `tests/test_city_pages.py` checks that the two copies stay identical.

The SEO title and meta description come from the client's files. No office address is shown
because the copy does not give one.
"""

LOCATION_PAGES = {
    "/service-areas/boston": {
        "path": "/service-areas/boston",
        "city": "Boston",
        "label": "Boston IT Services",
        "title": "Managed IT Services for Boston Businesses",
        "seo_title": "Managed IT Services in Boston, MA | Intrinsic Technology Group",
        "description": "Managed IT services for Boston businesses. Intrinsic Technology Group offers 24/7 remote support, onsite service, cybersecurity, Microsoft 365 and cloud expertise.",
        "tagline": "Secure systems. Consistent support. Clear responsibility.",
        "intro": [
            "Intrinsic Technology Group provides managed and co-managed IT services for small and medium-sized businesses in Boston. We manage the technology your employees depend on, bringing together IT support, infrastructure, cybersecurity, Microsoft 365 and cloud services.",
            "Whether you need a complete outsourced IT function or additional capability for your internal team, we establish clear responsibilities, ongoing oversight, and a practical plan for your environment."
        ],
        "coverage": {
            "title": "Remote Support and Onsite Service",
            "body": [
                "Your employees need dependable support wherever they work. Intrinsic Technology Group provides 24/7 remote IT support and monitoring for office-based, remote and distributed teams, with onsite support available in Boston when hands-on assistance is needed.",
                "We coordinate support, system administration, maintenance and security through a shared understanding of your environment. Coverage, onsite scheduling, response arrangements and escalation responsibilities are defined in the service agreement."
            ]
        },
        "services": {
            "title": "Services Across Your Technology Environment",
            "intro": [
                "We support businesses across professional services, financial services, healthcare, legal, nonprofit, and construction. Our services can cover your full IT environment or specific areas where your internal team needs support."
            ],
            "items": [
                {
                    "title": "Managed and Co-Managed IT",
                    "body": "Ongoing support, monitoring, maintenance, and administration for your users and systems. We can take responsibility for day-to-day IT management or work alongside your internal team with an agreed division of responsibilities.",
                    "to": "/services/managed-it"
                },
                {
                    "title": "Cybersecurity",
                    "body": "Protection across identities, devices, email, networks, and cloud environments. We help identify security gaps, implement appropriate controls and maintain ongoing monitoring and response capabilities.",
                    "to": "/services/cybersecurity"
                },
                {
                    "title": "Microsoft 365 and Cloud",
                    "body": "Management of Microsoft 365 and cloud environments, including access, configuration, migration, and ongoing administration. We help keep these systems secure, organized, and aligned with how your business operates.",
                    "to": "/services/microsoft-365"
                },
                {
                    "title": "Backup and Disaster Recovery",
                    "body": "Backup management and recovery planning for critical systems and information. We establish recovery requirements, monitor backup health, and test recovery procedures to support business continuity.",
                    "to": "/services/backup-disaster-recovery"
                },
                {
                    "title": "Technology Planning and vCIO",
                    "body": "Technology reviews, budgeting, and planning informed by your business priorities. We help identify what needs attention, sequence improvements, and make informed decisions about future investment.",
                    "to": "/services/vcio-vciso"
                }
            ]
        },
        "case_study": {
            "title": "Microsoft 365 Consolidation",
            "body": [
                "During a communications firm’s rebrand, Intrinsic Technology Group consolidated four email domains under one primary Microsoft 365 identity and migrated more than 50 SharePoint sites.",
                "The work preserved content, access permissions and version history, with no reported downtime. The project also addressed unnecessary access permissions and simplified administration."
            ],
            "to": "/case-studies/consolidating-microsoft-365-domains-and-sharepoint-without-downtime"
        },
        "visibility": {
            "title": "Visibility Into What Needs Attention",
            "body": [
                "Effective IT management requires a clear view of service performance, system health, and changing business requirements.",
                "We review support activity, recurring issues, infrastructure needs, and security concerns to identify priorities. Documentation and reporting support continuity, while regular reviews guide maintenance, corrective work and longer-term improvements."
            ],
            "points": [
                "Support activity",
                "Recurring issues",
                "Infrastructure needs",
                "Security concerns"
            ]
        },
        "faqs": [
            {
                "q": "Do you provide onsite IT support in Boston?",
                "a": "Yes. Onsite support is available when an issue or project requires hands-on assistance. Coverage, scheduling, and response arrangements are agreed as part of your service scope."
            },
            {
                "q": "Can you support employees working across different locations?",
                "a": "Yes. Our 24/7 remote support, monitoring and administration can support employees working in offices, from home or across multiple locations. We define coverage around your users, systems, and operating requirements."
            },
            {
                "q": "How do you transition from an existing IT provider?",
                "a": "We begin with discovery, access planning, and a review of available documentation. We identify critical systems, dependencies, and responsibilities, then coordinate the transfer of services and information to support continuity."
            },
            {
                "q": "How are the service scope and pricing determined?",
                "a": "We review your users, devices, applications, locations, security requirements, and existing internal capabilities. We then agree on the services, coverage, and responsibilities needed for your business and provide pricing based on that scope."
            }
        ],
        "cta": {
            "title": "Let’s Talk About Your IT Environment",
            "body": "Tell us how your IT is managed today, where you need support and what you are planning next. We can help define the services and responsibilities that fit your business."
        }
    },
    "/service-areas/washington-dc": {
        "path": "/service-areas/washington-dc",
        "city": "Washington, DC",
        "label": "Washington, DC IT Services",
        "title": "Managed IT Services for Washington, DC Businesses",
        "seo_title": "Managed IT Services in Washington, DC | Intrinsic Technology Group",
        "description": "Managed IT services for Washington, DC businesses. Intrinsic Technology Group offers 24/7 remote support, onsite service, cybersecurity, Microsoft 365 and cloud expertise.",
        "tagline": "Managed IT, cybersecurity and cloud services with clear responsibility and ongoing oversight.",
        "intro": [
            "Intrinsic Technology Group provides managed and co-managed IT services for small and medium-sized businesses in Washington, DC. We bring together user support, infrastructure management, Microsoft 365, cybersecurity and technology planning within a coordinated service model.",
            "Our delivery combines 24/7 remote help desk support and monitoring with onsite service. Whether you need a complete IT function or additional expertise alongside your internal team, we define responsibilities around your environment, existing capabilities and business priorities."
        ],
        "coverage": {
            "title": "Remote Support and Onsite Service",
            "lead": "Technology support needs to reflect where and how your organization operates.",
            "body": [
                "Intrinsic Technology Group supports office-based, remote and distributed teams through a combination of remote assistance and onsite service in Washington, DC. Our help desk addresses user, application and system issues, while onsite support provides hands-on assistance with devices, networks, equipment and infrastructure projects.",
                "Service coverage, onsite arrangements, response expectations and escalation procedures are established as part of your agreement."
            ]
        },
        "services": {
            "title": "Coordinated Management Across Your IT Environment",
            "intro": [
                "We support professional services firms, financial services businesses, healthcare organizations, legal practices, nonprofits and construction companies."
            ],
            "items": [
                {
                    "title": "Managed and Co-Managed IT",
                    "body": "Day-to-day technology management structured around the responsibilities you need us to own. We provide a complete outsourced IT function or work alongside your internal team with additional expertise, service capacity and operational support.",
                    "to": "/services/managed-it"
                },
                {
                    "title": "Cybersecurity",
                    "body": "Security management across users, identities, devices, networks, email and cloud platforms. Services include access controls, endpoint protection, vulnerability management, and managed detection and response, coordinated with the ongoing management of your environment.",
                    "to": "/services/cybersecurity"
                },
                {
                    "title": "Microsoft 365 and Cloud",
                    "body": "Administration and support across Microsoft 365, cloud infrastructure, collaboration tools and access controls. We also plan and manage migrations and consolidations, with attention to information access, security and continuity.",
                    "to": "/services/microsoft-365"
                },
                {
                    "title": "Backup and Disaster Recovery",
                    "body": "Backup and recovery management based on the systems and information your business depends on. We help establish recovery priorities, maintain backup arrangements and test restoration procedures.",
                    "to": "/services/backup-disaster-recovery"
                },
                {
                    "title": "Technology Planning and vCIO",
                    "body": "Technology direction informed by your operating environment and business priorities. We support budgeting, lifecycle planning, infrastructure improvements and investment decisions, connecting current requirements with longer-term plans.",
                    "to": "/services/vcio-vciso"
                }
            ]
        },
        "case_study": {
            "title": "Microsoft 365 Consolidation",
            "body": [
                "For a communications firm undergoing a rebrand, Intrinsic Technology Group consolidated four email domains into a single Microsoft 365 identity and migrated more than 50 SharePoint sites. The project preserved content, permissions and version history, with no reported downtime."
            ],
            "to": "/case-studies/consolidating-microsoft-365-domains-and-sharepoint-without-downtime"
        },
        "steps": {
            "title": "Defined Responsibilities. Ongoing Management.",
            "items": [
                {
                    "title": "Understand the environment",
                    "body": "We review your systems, existing support arrangements, documentation, security requirements and operational priorities."
                },
                {
                    "title": "Establish the service model",
                    "body": "We agree on responsibilities, coverage, communication and transition requirements, including how our team will coordinate with your employees and existing providers."
                },
                {
                    "title": "Review performance and priorities",
                    "body": "Service activity, recurring issues, infrastructure health and security requirements inform ongoing reviews and recommendations for improvement."
                }
            ]
        },
        "faqs": [
            {
                "q": "Can you help us transition from our current IT provider?",
                "a": "Yes. We plan the transfer of access, documentation and service responsibilities around your existing environment and provider arrangements. The transition establishes who is responsible for each activity and when that responsibility changes hands."
            },
            {
                "q": "How do you determine the right service plan?",
                "a": "We assess your users, devices, locations, applications, security requirements and internal IT capabilities. From there, we define the service scope, responsibilities and associated pricing."
            }
        ],
        "cta": {
            "title": "Let’s Talk About Your IT Environment",
            "body": "Tell us how your technology is managed today, where your team needs support and what you would like to improve. We’ll discuss the service model and capabilities that fit your organization."
        }
    }
}

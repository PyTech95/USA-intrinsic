import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, MapPin, ArrowRight } from "lucide-react";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { ScrollProgress, Reveal } from "../components/common";
import { AiEyebrow, GoldBtn, ExploreLink, MiniArt, C } from "../components/ai/AiGraphics";
import { CitySkyline, CoverageArt, BlockTile } from "../components/location/LocationGraphics";
import { usePageSeo } from "../lib/SeoContext";

// City pages for managed IT services (Boston, Washington DC, New York, New Jersey, Paterson) and the
// law firms page. The layout follows the Managed IT page: navy hero with block artwork, numbered
// service cards, and the same type and colours. Boston and Washington DC use the client's approved
// text as written. Optional parts used by the newer pages: office (hero), coverage.eyebrow, areas,
// a service link per card, and a case study of the page's own choosing.

const CASE_STUDY = "/case-studies/consolidating-microsoft-365-domains-and-sharepoint-without-downtime";
const SERVICE_LINKS = [
  { art: "grid", to: "/services/managed-it" },
  { art: "circle", to: "/services/cybersecurity" },
  { art: "squares", to: "/services/microsoft-365" },
  { art: "docs", to: "/services/backup-disaster-recovery" },
  { art: "bars", to: "/services/vcio-vciso" },
];

export const LOCATIONS = {
  boston: {
    slug: "boston",
    city: "Boston",
    eyebrow: "Managed IT Services · Boston, MA",
    title: "Managed IT Services for Boston Businesses",
    seoTitle: "Managed IT Services in Boston, MA | Intrinsic Technology Group",
    description: "Managed IT services for Boston businesses. Intrinsic Technology Group offers 24/7 remote support, onsite service, cybersecurity, Microsoft 365 and cloud expertise.",
    tagline: "Secure systems. Consistent support. Clear responsibility.",
    intro: [
      "Intrinsic Technology Group provides managed and co-managed IT services for small and medium-sized businesses in Boston. We manage the technology your employees depend on, bringing together IT support, infrastructure, cybersecurity, Microsoft 365 and cloud services.",
      "Whether you need a complete outsourced IT function or additional capability for your internal team, we establish clear responsibilities, ongoing oversight, and a practical plan for your environment.",
    ],
    coverage: {
      title: "Remote Support and Onsite Service",
      body: [
        "Your employees need dependable support wherever they work. Intrinsic Technology Group provides 24/7 remote IT support and monitoring for office-based, remote and distributed teams, with onsite support available in Boston when hands-on assistance is needed.",
        "We coordinate support, system administration, maintenance and security through a shared understanding of your environment. Coverage, onsite scheduling, response arrangements and escalation responsibilities are defined in the service agreement.",
      ],
      remote: "Remote IT support and monitoring",
      onsite: "Support in Boston when hands-on assistance is needed",
    },
    services: {
      title: "Services Across Your Technology Environment",
      intro: ["We support businesses across professional services, financial services, healthcare, legal, nonprofit, and construction. Our services can cover your full IT environment or specific areas where your internal team needs support."],
      items: [
        { title: "Managed and Co-Managed IT", body: "Ongoing support, monitoring, maintenance, and administration for your users and systems. We can take responsibility for day-to-day IT management or work alongside your internal team with an agreed division of responsibilities." },
        { title: "Cybersecurity", body: "Protection across identities, devices, email, networks, and cloud environments. We help identify security gaps, implement appropriate controls and maintain ongoing monitoring and response capabilities." },
        { title: "Microsoft 365 and Cloud", body: "Management of Microsoft 365 and cloud environments, including access, configuration, migration, and ongoing administration. We help keep these systems secure, organized, and aligned with how your business operates." },
        { title: "Backup and Disaster Recovery", body: "Backup management and recovery planning for critical systems and information. We establish recovery requirements, monitor backup health, and test recovery procedures to support business continuity." },
        { title: "Technology Planning and vCIO", body: "Technology reviews, budgeting, and planning informed by your business priorities. We help identify what needs attention, sequence improvements, and make informed decisions about future investment." },
      ],
    },
    caseStudy: {
      eyebrow: "Experience in Practice",
      title: "Microsoft 365 Consolidation",
      body: [
        "During a communications firm’s rebrand, Intrinsic Technology Group consolidated four email domains under one primary Microsoft 365 identity and migrated more than 50 SharePoint sites.",
        "The work preserved content, access permissions and version history, with no reported downtime. The project also addressed unnecessary access permissions and simplified administration.",
      ],
    },
    visibility: {
      eyebrow: "Ongoing Oversight",
      title: "Visibility Into What Needs Attention",
      body: [
        "Effective IT management requires a clear view of service performance, system health, and changing business requirements.",
        "We review support activity, recurring issues, infrastructure needs, and security concerns to identify priorities. Documentation and reporting support continuity, while regular reviews guide maintenance, corrective work and longer-term improvements.",
      ],
      chips: ["Support activity", "Recurring issues", "Infrastructure needs", "Security concerns"],
    },
    faqs: [
      { q: "Do you provide onsite IT support in Boston?", a: "Yes. Onsite support is available when an issue or project requires hands-on assistance. Coverage, scheduling, and response arrangements are agreed as part of your service scope." },
      { q: "Can you support employees working across different locations?", a: "Yes. Our 24/7 remote support, monitoring and administration can support employees working in offices, from home or across multiple locations. We define coverage around your users, systems, and operating requirements." },
      { q: "How do you transition from an existing IT provider?", a: "We begin with discovery, access planning, and a review of available documentation. We identify critical systems, dependencies, and responsibilities, then coordinate the transfer of services and information to support continuity." },
      { q: "How are the service scope and pricing determined?", a: "We review your users, devices, applications, locations, security requirements, and existing internal capabilities. We then agree on the services, coverage, and responsibilities needed for your business and provide pricing based on that scope." },
    ],
    cta: {
      title: "Let’s Talk About Your IT Environment",
      body: "Tell us how your IT is managed today, where you need support and what you are planning next. We can help define the services and responsibilities that fit your business.",
    },
  },
  "washington-dc": {
    slug: "washington-dc",
    city: "Washington, DC",
    eyebrow: "Managed IT Services · Washington, DC",
    title: "Managed IT Services for Washington, DC Businesses",
    seoTitle: "Managed IT Services in Washington, DC | Intrinsic Technology Group",
    description: "Managed IT services for Washington, DC businesses. Intrinsic Technology Group offers 24/7 remote support, onsite service, cybersecurity, Microsoft 365 and cloud expertise.",
    tagline: "Managed IT, cybersecurity and cloud services with clear responsibility and ongoing oversight.",
    intro: [
      "Intrinsic Technology Group provides managed and co-managed IT services for small and medium-sized businesses in Washington, DC. We bring together user support, infrastructure management, Microsoft 365, cybersecurity and technology planning within a coordinated service model.",
      "Our delivery combines 24/7 remote help desk support and monitoring with onsite service. Whether you need a complete IT function or additional expertise alongside your internal team, we define responsibilities around your environment, existing capabilities and business priorities.",
    ],
    coverage: {
      title: "Remote Support and Onsite Service",
      lead: "Technology support needs to reflect where and how your organization operates.",
      body: [
        "Intrinsic Technology Group supports office-based, remote and distributed teams through a combination of remote assistance and onsite service in Washington, DC. Our help desk addresses user, application and system issues, while onsite support provides hands-on assistance with devices, networks, equipment and infrastructure projects.",
        "Service coverage, onsite arrangements, response expectations and escalation procedures are established as part of your agreement.",
      ],
      remote: "Remote help desk support and monitoring",
      onsite: "Service in Washington, DC",
    },
    services: {
      title: "Coordinated Management Across Your IT Environment",
      intro: ["We support professional services firms, financial services businesses, healthcare organizations, legal practices, nonprofits and construction companies."],
      items: [
        { title: "Managed and Co-Managed IT", body: "Day-to-day technology management structured around the responsibilities you need us to own. We provide a complete outsourced IT function or work alongside your internal team with additional expertise, service capacity and operational support." },
        { title: "Cybersecurity", body: "Security management across users, identities, devices, networks, email and cloud platforms. Services include access controls, endpoint protection, vulnerability management, and managed detection and response, coordinated with the ongoing management of your environment." },
        { title: "Microsoft 365 and Cloud", body: "Administration and support across Microsoft 365, cloud infrastructure, collaboration tools and access controls. We also plan and manage migrations and consolidations, with attention to information access, security and continuity." },
        { title: "Backup and Disaster Recovery", body: "Backup and recovery management based on the systems and information your business depends on. We help establish recovery priorities, maintain backup arrangements and test restoration procedures." },
        { title: "Technology Planning and vCIO", body: "Technology direction informed by your operating environment and business priorities. We support budgeting, lifecycle planning, infrastructure improvements and investment decisions, connecting current requirements with longer-term plans." },
      ],
    },
    caseStudy: {
      eyebrow: "Our Work in Practice",
      title: "Microsoft 365 Consolidation",
      body: ["For a communications firm undergoing a rebrand, Intrinsic Technology Group consolidated four email domains into a single Microsoft 365 identity and migrated more than 50 SharePoint sites. The project preserved content, permissions and version history, with no reported downtime."],
    },
    steps: {
      eyebrow: "How We Operate",
      title: "Defined Responsibilities. Ongoing Management.",
      items: [
        { title: "Understand the environment", body: "We review your systems, existing support arrangements, documentation, security requirements and operational priorities." },
        { title: "Establish the service model", body: "We agree on responsibilities, coverage, communication and transition requirements, including how our team will coordinate with your employees and existing providers." },
        { title: "Review performance and priorities", body: "Service activity, recurring issues, infrastructure health and security requirements inform ongoing reviews and recommendations for improvement." },
      ],
    },
    faqs: [
      { q: "Can you help us transition from our current IT provider?", a: "Yes. We plan the transfer of access, documentation and service responsibilities around your existing environment and provider arrangements. The transition establishes who is responsible for each activity and when that responsibility changes hands." },
      { q: "How do you determine the right service plan?", a: "We assess your users, devices, locations, applications, security requirements and internal IT capabilities. From there, we define the service scope, responsibilities and associated pricing." },
    ],
    cta: {
      title: "Let’s Talk About Your IT Environment",
      body: "Tell us how your technology is managed today, where your team needs support and what you would like to improve. We’ll discuss the service model and capabilities that fit your organization.",
    },
  },
  // ---- Pages added for search (generated from one copy; see backend/location_pages.py) ----
  "new-york": {
    slug: "new-york",
    city: "New York City",
    art: "new-york",
    path: "/service-areas/new-york",
    eyebrow: "Managed IT Services · New York, NY",
    title: "Managed IT Services in New York City",
    seoTitle: "Managed IT Services NYC | On-site IT Support | Intrinsic Technology Group",
    description: "Managed IT, cybersecurity and cloud support for New York City organizations, from our 14 Wall Street office. On-site and remote. Talk to our team.",
    office: "14 Wall Street, Suite 5C, New York, NY 10005",
    tagline: "Local IT support from Wall Street, with one accountable team for your technology.",
    intro: [
      "Intrinsic Technology Group provides managed IT, cybersecurity and cloud services for small and medium-sized organizations in New York City. From our headquarters at 14 Wall Street in Lower Manhattan, we combine 24/7 remote support and monitoring with onsite service across the five boroughs.",
      "We can run your complete IT function or work alongside your internal team through co-managed IT, with clear responsibilities, documented systems and a practical plan for what comes next.",
    ],
    coverage: {
      title: "Remote Support and Onsite Service in New York City",
      lead: "New York teams work from offices, client sites, home and the road. Their support has to follow them.",
      body: [
        "Our help desk and monitoring run 24/7, so problems with users, devices, applications and systems are picked up and handled remotely, wherever your employees are working.",
        "When hands-on work is needed, such as devices, network equipment, office moves or infrastructure projects, our engineers come onsite from 14 Wall Street. Coverage, onsite scheduling, response arrangements and escalation are set out in your service agreement.",
      ],
      remote: "Remote help desk support and monitoring",
      onsite: "Onsite service across New York City from 14 Wall Street",
    },
    areas: {
      eyebrow: "Where We Work",
      title: "Serving the Five Boroughs and the NYC Metro",
      intro: "We support organizations across New York City and the surrounding metro area, from single offices to firms with several locations.",
      items: [
        { name: "Manhattan", body: "From the Financial District to Midtown and beyond, close to our Wall Street office." },
        { name: "Brooklyn", body: "Offices, studios and nonprofits across the borough." },
        { name: "Queens", body: "Businesses and organizations from Long Island City outward." },
        { name: "The Bronx", body: "Healthcare, nonprofit and community organizations." },
        { name: "Staten Island", body: "Local businesses and professional offices." },
        { name: "Westchester and the NYC metro", body: "Organizations with offices outside the five boroughs." },
      ],
      note: {
        text: "Offices in New Jersey are supported from our Paterson office.",
        label: "Managed IT services in New Jersey",
        to: "/service-areas/new-jersey",
      },
    },
    services: {
      title: "Services for New York Organizations",
      intro: [
        "We support professional services and legal firms, financial services businesses, healthcare organizations, nonprofits and construction companies across New York City. Our services can cover your whole IT environment or the specific areas where your team needs help.",
      ],
      items: [
        {
          title: "Managed and Co-Managed IT",
          body: "Day-to-day support, monitoring, maintenance and administration for your users and systems. We take full responsibility for IT, or work alongside your internal team with an agreed division of responsibilities.",
          to: "/services/managed-it",
        },
        {
          title: "Cybersecurity",
          body: "Protection across identities, devices, email, networks and cloud services, with monitoring and response. We help New York organizations align controls and documentation with frameworks such as NYDFS, HIPAA and SOC 2.",
          to: "/services/cybersecurity",
        },
        {
          title: "Microsoft 365 and Cloud",
          body: "Administration, security and migration for Microsoft 365 and Microsoft Azure, including consolidations, access reviews and ongoing management.",
          to: "/services/microsoft-365",
        },
        {
          title: "Backup and Disaster Recovery",
          body: "Backup management and recovery planning for the systems and information your organization depends on, with recovery procedures that are tested rather than assumed.",
          to: "/services/backup-disaster-recovery",
        },
        {
          title: "Technology Planning and vCIO",
          body: "Technology reviews, budgets and roadmaps tied to your business priorities, so investment decisions are planned rather than made in a hurry.",
          to: "/services/vcio-vciso",
        },
      ],
    },
    caseStudy: {
      eyebrow: "Experience in Practice",
      title: "Endpoint Security and Patch Compliance for a Law Firm",
      body: [
        "A law firm needed to show clients and its insurer that every laptop and desktop was patched and protected.",
        "Intrinsic Technology Group raised endpoint patch compliance from 62% to 98% in 30 days, remediated 47 critical vulnerabilities and set up compliance reporting the firm can produce on demand.",
      ],
      to: "/case-studies/strengthening-endpoint-security-and-patch-compliance",
      image: "/images/cases/case-legal-endpoint.png",
      imageAlt: "Endpoint patch compliance at a law firm rising from 62% to 98% in 30 days",
      w: 1400,
      h: 583,
    },
    steps: {
      eyebrow: "How We Start",
      title: "From First Conversation to Steady Service",
      items: [
        {
          title: "Discovery and documentation",
          body: "We review your users, devices, systems, vendors, security controls and existing support arrangements, and document what we find.",
        },
        {
          title: "Stabilize and secure",
          body: "We put monitoring, patching, backup checks and core security controls in place, and agree how your team reaches us.",
        },
        {
          title: "Plan and review",
          body: "Regular reviews of support activity, system health and security turn into a technology plan and budget for the year ahead.",
        },
      ],
    },
    faqs: [
      {
        q: "Do you provide onsite IT support in New York City?",
        a: "Yes. Our engineers work onsite across New York City from our 14 Wall Street office, alongside 24/7 remote support and monitoring. Onsite scheduling and response arrangements are agreed in your service agreement.",
      },
      {
        q: "Which parts of New York do you cover?",
        a: "Manhattan, Brooklyn, Queens, the Bronx and Staten Island, plus Westchester and the wider New York metro area. Organizations with offices in New Jersey are supported from our Paterson office.",
      },
      {
        q: "Which industries do you work with in New York?",
        a: "Professional services and legal firms, financial services businesses, healthcare organizations, nonprofits and construction companies.",
      },
      {
        q: "Can you work alongside our internal IT team?",
        a: "Yes. With co-managed IT your team keeps the areas it owns, and we add help desk capacity, monitoring, security and specialist engineering.",
      },
      {
        q: "Can you help us meet NYDFS, HIPAA or SOC 2 requirements?",
        a: "We align security controls and documentation with these frameworks and support your audits. Your organization keeps ownership of its policies and regulatory obligations.",
      },
      {
        q: "How is pricing for managed IT in New York determined?",
        a: "We review your users, devices, locations, applications, security requirements and internal IT capabilities, agree the services and responsibilities, and price that scope. Our managed IT pricing page explains typical ranges in New York City.",
      },
    ],
    cta: {
      title: "Talk to Our New York Team",
      body: "Tell us how your IT is managed today and where you need support. We will recommend a service model and next steps for your organization.",
    },
  },
  "new-jersey": {
    slug: "new-jersey",
    city: "New Jersey",
    art: "new-jersey",
    path: "/service-areas/new-jersey",
    eyebrow: "Managed IT Services · New Jersey",
    title: "Managed IT Services in New Jersey",
    seoTitle: "Managed IT Services in New Jersey | Intrinsic Technology Group",
    description: "Managed IT, cybersecurity and cloud support for northern New Jersey organizations, on site and remote, with 24/7 monitoring and a help desk.",
    office: "46–48 Camden Avenue, Paterson, NJ 07501",
    tagline: "A New Jersey office, a 24/7 help desk and one team accountable for your IT.",
    intro: [
      "Intrinsic Technology Group provides managed IT, cybersecurity and cloud services for organizations across northern New Jersey from our office at 46–48 Camden Avenue in Paterson. Day-to-day support is delivered remotely around the clock, with engineers onsite when the work needs hands on equipment.",
      "Whether you need an outsourced IT department or extra capacity for your own IT staff, we agree who is responsible for what and keep your systems documented, secure and supported.",
    ],
    coverage: {
      title: "Support Close to Home",
      lead: "A local office matters when a server, switch or firewall needs attention in person.",
      body: [
        "Our help desk and monitoring operate 24/7, so most issues are resolved remotely without waiting for a visit. Our New Jersey office lets us schedule onsite work for installations, office moves, hardware problems and infrastructure projects.",
        "Organizations with offices on both sides of the Hudson get one help desk, one set of tools and one report, covering New Jersey and New York together. Coverage and response arrangements are defined in your service agreement.",
      ],
      remote: "Remote help desk support and monitoring",
      onsite: "Onsite service across northern New Jersey from Paterson",
    },
    areas: {
      eyebrow: "Where We Work",
      title: "Serving Northern New Jersey",
      intro: "We support businesses, nonprofits and professional offices across the north of the state.",
      items: [
        { name: "Paterson", body: "Home to our New Jersey office on Camden Avenue." },
        { name: "Passaic County", body: "Organizations across the county, from Paterson outward." },
        { name: "Bergen County", body: "Professional offices and growing businesses." },
        { name: "Newark", body: "Organizations in and around the city." },
        { name: "Jersey City", body: "Offices on the Hudson waterfront, close to Manhattan." },
        { name: "Northern New Jersey", body: "Other locations in the region, agreed as part of your service." },
      ],
      note: { text: "Based in or near Paterson?", label: "Managed IT services in Paterson, NJ", to: "/service-areas/paterson-nj" },
    },
    services: {
      title: "Services for New Jersey Organizations",
      intro: [
        "We work with professional services firms, healthcare organizations, financial services businesses, nonprofits and construction companies. You can hand us your whole IT environment or the parts your team needs help with.",
      ],
      items: [
        {
          title: "Managed and Co-Managed IT",
          body: "Help desk, monitoring, patching and administration for a fixed scope, delivered as your IT department or alongside your own IT staff.",
          to: "/services/managed-it",
        },
        {
          title: "Cybersecurity",
          body: "Multi-factor sign-in, endpoint detection and response, email security, vulnerability management and security awareness training, coordinated with the rest of your IT.",
          to: "/services/cybersecurity",
        },
        {
          title: "Microsoft 365 and Cloud",
          body: "Setup, security, migration and day-to-day administration of Microsoft 365 and Microsoft Azure.",
          to: "/services/microsoft-365",
        },
        {
          title: "Backup and Disaster Recovery",
          body: "Backups that are monitored and tested, and a written plan for getting your people working again after an outage or ransomware attack.",
          to: "/services/backup-disaster-recovery",
        },
        {
          title: "Technology Planning and vCIO",
          body: "A technology roadmap and budget, reviewed with you regularly, so equipment, licences and projects are planned ahead.",
          to: "/services/vcio-vciso",
        },
      ],
    },
    caseStudy: {
      eyebrow: "Experience in Practice",
      title: "A Production System Modernized on Microsoft Azure",
      body: [
        "A precast concrete manufacturer needed its production management system to be available to its teams without replacing the Microsoft Access tools they relied on.",
        "Intrinsic Technology Group moved the system to Microsoft Azure, achieving 99.9% availability with monthly costs about 30% below projection.",
      ],
      to: "/case-studies/modernizing-a-production-management-system-on-microsoft-azure",
      image: "/images/cases/case-azure-mfg.jpeg",
      imageAlt: "A precast concrete manufacturer's production management system running on Microsoft Azure",
      w: 1120,
      h: 630,
    },
    steps: {
      eyebrow: "How We Work",
      title: "Clear Responsibilities from Day One",
      items: [
        {
          title: "Review your environment",
          body: "We document your systems, accounts, vendors and security controls, and identify the risks that need attention first.",
        },
        {
          title: "Agree the service model",
          body: "We set out which responsibilities we own, how your staff reach us and how we work with your existing providers.",
        },
        { title: "Report and improve", body: "Regular reports and reviews show what was resolved, what keeps recurring and what to improve next." },
      ],
    },
    faqs: [
      {
        q: "Where is your New Jersey office?",
        a: "Our New Jersey office is at 46–48 Camden Avenue, Paterson, NJ 07501. Our headquarters is at 14 Wall Street, Suite 5C, in New York City.",
      },
      {
        q: "Which parts of New Jersey do you serve?",
        a: "We serve northern New Jersey, including Paterson, Passaic County, Bergen County, Newark and Jersey City. Other locations can be covered by agreement.",
      },
      {
        q: "Do you provide onsite IT support in New Jersey?",
        a: "Yes. Onsite visits are available across northern New Jersey, alongside 24/7 remote support and monitoring. Scheduling and response arrangements are agreed in your service agreement.",
      },
      {
        q: "Can you support our offices in New Jersey and New York together?",
        a: "Yes. One help desk, one set of security tools and one regular report can cover every office in both states.",
      },
      {
        q: "Do you work with companies that have their own IT staff?",
        a: "Yes. Co-managed IT adds our help desk, monitoring, security tools and engineers to your team, with an agreed split of responsibilities.",
      },
      {
        q: "How is the cost of managed IT in New Jersey worked out?",
        a: "We look at your users, devices, locations, applications and security needs, agree the scope and responsibilities, and price that scope. Our managed IT pricing page explains the typical ranges.",
      },
    ],
    cta: {
      title: "Talk to Our New Jersey Team",
      body: "Tell us about your offices, your systems and where IT is getting in the way. We will suggest the right level of support and the first steps.",
    },
  },
  "paterson-nj": {
    slug: "paterson-nj",
    city: "Paterson, NJ",
    art: "paterson-nj",
    path: "/service-areas/paterson-nj",
    eyebrow: "Managed IT Services · Paterson, NJ",
    title: "Managed IT Services in Paterson, NJ",
    seoTitle: "Managed IT Services Paterson NJ | Intrinsic Technology Group",
    description: "Managed IT, cybersecurity and help desk support for businesses in Paterson and Passaic County, from Intrinsic Technology Group's office on Camden Avenue.",
    office: "46–48 Camden Avenue, Paterson, NJ 07501",
    tagline: "Your IT team on Camden Avenue.",
    intro: [
      "Intrinsic Technology Group provides managed IT, cybersecurity and help desk support to businesses and organizations in Paterson from our office at 46–48 Camden Avenue. Your team gets one local partner for daily support, security and planning, with engineers nearby when a problem cannot be fixed remotely.",
      "We work with small and mid-sized organizations, including offices with no full-time IT person and internal IT teams that need more capacity.",
    ],
    coverage: {
      title: "Local Engineers, Round-the-Clock Help Desk",
      body: [
        "We are based in Paterson, not supporting it from another state. Our help desk and monitoring work 24/7, and when something needs a visit, such as new equipment, a network fault or an office move, our engineers are close by.",
        "How quickly we come onsite, what is included in the monthly service and how issues are escalated are written into your service agreement, so there are no surprises.",
      ],
      remote: "Help desk support and monitoring",
      onsite: "Onsite visits from our Paterson office",
    },
    areas: {
      eyebrow: "Where We Work",
      title: "Paterson and the Surrounding Area",
      intro: "From our Camden Avenue office we support organizations in Paterson and the neighbouring communities of Passaic and Bergen counties.",
      items: [
        { name: "Paterson", body: "Businesses, healthcare practices and nonprofits across the city." },
        { name: "Passaic County", body: "Organizations in the communities around Paterson." },
        { name: "Bergen County", body: "Professional offices and growing businesses to the east." },
      ],
      note: { text: "Elsewhere in the state?", label: "Managed IT services in New Jersey", to: "/service-areas/new-jersey" },
    },
    services: {
      title: "What We Do for Paterson Organizations",
      intro: ["Choose full managed IT, support for your own IT person, or help with a specific area such as security or Microsoft 365."],
      items: [
        {
          title: "Managed and Co-Managed IT",
          body: "Help desk, monitoring, patching, user setup and vendor coordination for a fixed monthly scope, or extra hands and tools for your in-house IT person.",
          to: "/services/managed-it",
        },
        {
          title: "Cybersecurity",
          body: "Multi-factor sign-in, endpoint protection, email filtering and staff training, so a single click or stolen password does not stop your business.",
          to: "/services/cybersecurity",
        },
        {
          title: "Microsoft 365 and Cloud",
          body: "Email, Teams, SharePoint and OneDrive set up properly, kept secure and managed as people join and leave.",
          to: "/services/microsoft-365",
        },
        {
          title: "Backup and Disaster Recovery",
          body: "Backups that are checked and tested, and a plan for getting back to work quickly after a failure or attack.",
          to: "/services/backup-disaster-recovery",
        },
        {
          title: "Technology Planning and vCIO",
          body: "A simple plan and budget for equipment, licences and projects, reviewed with you regularly.",
          to: "/services/vcio-vciso",
        },
      ],
    },
    caseStudy: {
      eyebrow: "Experience in Practice",
      title: "Microsoft 365 Consolidation Without Downtime",
      body: [
        "During a communications firm's rebrand, Intrinsic Technology Group brought four email domains together under one Microsoft 365 identity and moved more than 50 SharePoint sites.",
        "Content, permissions and version history were preserved, with no reported downtime.",
      ],
      to: "/case-studies/consolidating-microsoft-365-domains-and-sharepoint-without-downtime",
      image: "/images/cases/case-m365-comms.jpeg",
      imageAlt: "Four legacy email domains consolidated into one Microsoft 365 identity, with more than 50 SharePoint sites migrated",
      w: 1400,
      h: 788,
    },
    steps: {
      eyebrow: "How We Start",
      title: "Three Steps to Dependable IT",
      items: [
        {
          title: "A review at your office",
          body: "We look at your computers, network, accounts, backups and security, and tell you plainly what needs attention.",
        },
        { title: "A written plan and price", body: "You receive a list of priorities and a fixed monthly price for the scope we agree." },
        { title: "A smooth handover", body: "We take over support and monitoring in a planned way, without disrupting your staff." },
      ],
    },
    faqs: [
      {
        q: "Do you have an office in Paterson?",
        a: "Yes. Our New Jersey office is at 46–48 Camden Avenue, Paterson, NJ 07501. Our headquarters is at 14 Wall Street in New York City.",
      },
      {
        q: "Do you come onsite in Paterson?",
        a: "Yes. Our engineers make onsite visits from our Paterson office, and our help desk and monitoring work 24/7. Onsite arrangements are set out in your service agreement.",
      },
      {
        q: "Do you support small businesses in Paterson?",
        a: "Yes. Small offices often have no full-time IT person, and one problem can stop the whole team. Managed IT gives them a help desk to call and engineers nearby.",
      },
      {
        q: "Can you work with our in-house IT person?",
        a: "Yes. Co-managed IT gives your IT person a help desk to share the workload, security tools and engineers to call on, while they stay in charge.",
      },
      {
        q: "What does managed IT cost for a business in Paterson?",
        a: "It depends on the number of users, the level of security and how much onsite work you need. Our managed IT pricing page shows typical ranges, and you receive a fixed price for your scope after a review.",
      },
    ],
    cta: {
      title: "Book an IT Review for Your Paterson Office",
      body: "We will look at your systems, security and backups and give you a clear list of priorities, whether or not you go on to work with us.",
    },
  },
  "law-firms": {
    slug: "law-firms",
    city: "New York City",
    art: "law-firms",
    path: "/industries/law-firms",
    eyebrow: "IT for Law Firms · New York",
    title: "IT Support and Cybersecurity for Law Firms in New York City",
    seoTitle: "IT Support for Law Firms in NYC | Intrinsic Technology Group",
    description: "Managed IT and cybersecurity for New York law firms: client confidentiality, secure document access, help desk and onsite support from 14 Wall Street.",
    office: "14 Wall Street, Suite 5C, New York, NY 10005",
    tagline: "Keep lawyers working to deadline and client information confidential.",
    intro: [
      "Intrinsic Technology Group provides managed IT support and cybersecurity for law firms in New York City from our office at 14 Wall Street. We run your help desk, protect client files and email, keep document and practice systems available, and keep the security records that clients, insurers and auditors ask for.",
      "We work with small and mid-sized firms, either as their IT department or alongside an in-house IT person through co-managed IT.",
    ],
    coverage: {
      eyebrow: "Why It Matters",
      title: "Confidentiality Is a Professional Duty",
      lead: "For a law firm, a security incident is not only an IT problem.",
      body: [
        "Rule 1.6(c) of the New York Rules of Professional Conduct requires lawyers to make reasonable efforts to prevent unauthorized disclosure of, or access to, confidential client information. Since July 2023, New York attorneys also complete one CLE credit in cybersecurity, privacy and data protection in each reporting cycle.",
        "Your IT therefore has to do three things at once: keep lawyers productive, keep client information confidential and show that reasonable care was taken. Our help desk and monitoring run 24/7, and our engineers come onsite from Wall Street when needed.",
      ],
      remote: "Help desk support and security monitoring",
      onsite: "Onsite support for Manhattan firms from 14 Wall Street",
    },
    areas: {
      eyebrow: "Protecting Client Information",
      title: "The Controls Clients and Insurers Ask About",
      intro: "Client security questionnaires and cyber insurance renewals ask the same questions. We put these controls in place and keep the evidence ready.",
      items: [
        { name: "Multi-factor sign-in", body: "On email, documents and remote access, for every lawyer and member of staff." },
        { name: "Endpoint detection and response", body: "On every laptop and desktop, watched by our monitoring team." },
        { name: "Patching with proof", body: "Systems kept up to date, with compliance reports you can share on request." },
        { name: "Email security", body: "Filtering and checks against business email compromise, including fake payment instructions." },
        { name: "Access by role and matter", body: "Permissions reviewed whenever people join, change roles or leave the firm." },
        { name: "Encrypted devices and tested backups", body: "Lost laptops can be wiped, and files can be restored when it counts." },
      ],
    },
    services: {
      title: "What We Look After for Your Firm",
      intro: ["One team for the technology your firm depends on, from the help desk to security and planning."],
      items: [
        {
          title: "Managed and Co-Managed IT",
          body: "A help desk for lawyers and staff, device and account management, vendor coordination, and onsite support in Manhattan. Co-managed IT keeps your IT person in charge with our team behind them.",
          to: "/services/managed-it",
        },
        {
          title: "Cybersecurity",
          body: "Layered protection for identities, devices, email and networks, with monitoring and response, and the documentation clients and insurers request.",
          to: "/services/cybersecurity",
        },
        {
          title: "Microsoft 365 and Cloud",
          body: "Email, Teams and SharePoint configured for confidential work, secure file sharing with clients, and support for your document and practice management systems.",
          to: "/services/microsoft-365",
        },
        {
          title: "Backup and Disaster Recovery",
          body: "Backups that are tested, so a deleted folder, a failed server or a ransomware attack does not cost a filing deadline.",
          to: "/services/backup-disaster-recovery",
        },
        {
          title: "Technology Planning and vCIO",
          body: "A technology roadmap and budget for the firm, reviewed with partners regularly, including security priorities and renewals.",
          to: "/services/vcio-vciso",
        },
      ],
    },
    caseStudy: {
      eyebrow: "Experience in Practice",
      title: "From 62% to 98% Patch Compliance in 30 Days",
      body: [
        "A law firm needed to prove to clients and its insurer that its laptops and desktops were patched and protected.",
        "Intrinsic Technology Group raised endpoint patch compliance from 62% to 98% in 30 days, remediated 47 critical vulnerabilities and set up compliance reporting the firm can produce on demand.",
      ],
      to: "/case-studies/strengthening-endpoint-security-and-patch-compliance",
      image: "/images/cases/case-legal-endpoint.png",
      imageAlt: "Endpoint patch compliance at a law firm rising from 62% to 98% in 30 days",
      w: 1400,
      h: 583,
    },
    steps: {
      eyebrow: "How We Start",
      title: "A Plan Built Around Your Court Calendar",
      items: [
        { title: "Security risk review", body: "We review email, devices, backups and access, and show you where the firm is exposed." },
        { title: "Written plan and fixed price", body: "You receive priorities, responsibilities and a monthly price for the agreed scope." },
        {
          title: "Onboarding around deadlines",
          body: "Changes are scheduled around trials, closings and filing dates, so lawyers are not interrupted when it matters.",
        },
      ],
    },
    faqs: [
      {
        q: "Do you work with law firms that already have an IT person?",
        a: "Yes. With co-managed IT your IT person stays in charge, and our help desk, monitoring and security team work behind them.",
      },
      {
        q: "Can you support our document and practice management systems?",
        a: "Yes. We manage user access, backups and updates for the systems your firm uses, and deal with the software vendors on your behalf.",
      },
      {
        q: "Can you help us answer client security questionnaires and cyber insurance forms?",
        a: "Yes. We keep records of multi-factor sign-in, patching, backups and training, which is what these forms ask about, and help you complete them.",
      },
      {
        q: "What happens if our firm has a security incident?",
        a: "We contain the incident, restore from tested backups and keep a timeline of what happened. That record helps your partners decide what to tell clients and insurers. Those decisions stay with your firm and its counsel.",
      },
      {
        q: "Do you provide onsite support for law firms in Manhattan?",
        a: "Yes. Our engineers come onsite from our 14 Wall Street office, alongside 24/7 remote support and monitoring. Onsite arrangements are set out in your service agreement.",
      },
      {
        q: "What does IT support for a law firm cost in New York?",
        a: "It depends on the number of users, the security level and how much onsite work you need. Our managed IT pricing page shows typical ranges, and you receive a fixed price for your scope after a review.",
      },
    ],
    cta: {
      title: "Book a Security Risk Review for Your Firm",
      body: "We will review your email, devices, backups and access and give you a clear list of priorities for protecting client information.",
    },
  },
  // ---- end of added pages ----
};

const Hero = ({ d }) => (
  <section className="relative overflow-hidden pt-[var(--nav-h)] text-white" style={{ background: C.navy }} data-type-context="dark" data-testid="location-hero">
    <div className="grid lg:grid-cols-2">
      <div className="px-5 sm:px-8 lg:pl-[max(2rem,calc((var(--vw)-1240px)/2+2rem))] lg:pr-14 py-12 lg:py-16 flex flex-col justify-center">
        <AiEyebrow light className="animate-fade-up">{d.eyebrow}</AiEyebrow>
        <h1 className="ai-h1 text-white mt-6 animate-fade-up" style={{ animationDelay: "80ms" }} data-testid="location-hero-title">{d.title}</h1>
        <p data-type-role="none" className="font-sans font-semibold text-[17px] sm:text-[19px] leading-[1.45] mt-6 max-w-[560px] animate-fade-up" style={{ color: "#fbc661", animationDelay: "140ms" }} data-testid="location-hero-tagline">{d.tagline}</p>
        {d.intro.map((p, i) => <p key={i} className={`ai-p text-white/90 max-w-[540px] animate-fade-up ${i ? "mt-4" : "mt-6"}`} style={{ animationDelay: `${200 + i * 60}ms` }}>{p}</p>)}
        {d.office && <p data-type-role="none" className="inline-flex items-center gap-2 mt-6 text-white/85 text-[15px] animate-fade-up" style={{ animationDelay: "300ms" }} data-testid="location-hero-office"><MapPin size={16} aria-hidden="true" /> {d.office}</p>}
        <div className="mt-9 animate-fade-up" style={{ animationDelay: "320ms" }}><GoldBtn testId="location-hero-cta">Talk to Our Team</GoldBtn></div>
      </div>
      <div className="relative min-h-[320px] lg:min-h-full" style={{ background: C.navy }} data-testid="location-hero-visual">
        <CitySkyline city={d.art || d.slug} className="absolute inset-0 w-full h-full" />
      </div>
    </div>
  </section>
);

const Coverage = ({ d }) => (
  <section className="bg-white py-12 lg:py-16" data-testid="location-coverage">
    <div className="container-x grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
      <Reveal className="lg:col-span-6">
        <AiEyebrow>{d.coverage.eyebrow || "Remote and Onsite"}</AiEyebrow>
        <h2 className="ai-h2 mt-6">{d.coverage.title}</h2>
        {d.coverage.lead && <p data-type-role="none" className="font-sans font-semibold text-[18px] leading-[1.5] text-[#1f3f8f] mt-6">{d.coverage.lead}</p>}
        {d.coverage.body.map((p, i) => <p key={i} className={`ai-p ${i || d.coverage.lead ? "mt-4" : "mt-6"}`}>{p}</p>)}
      </Reveal>
      <Reveal delay={120} className="lg:col-span-6"><CoverageArt remote={d.coverage.remote} onsite={d.coverage.onsite} className="min-h-[360px] lg:min-h-[410px]" /></Reveal>
    </div>
  </section>
);

// Where we work (city pages) or the controls a page lists (law firms): a short intro and a grid of
// named items, with an optional link to a related page.
const Areas = ({ d }) => (
  <section className="bg-white py-12 lg:py-16 border-t border-powder/60" data-testid="location-areas">
    <div className="container-x">
      <div className="grid lg:grid-cols-12 gap-8 lg:gap-14 items-end">
        <Reveal className="lg:col-span-6"><AiEyebrow>{d.areas.eyebrow}</AiEyebrow><h2 className="ai-h2 mt-6">{d.areas.title}</h2></Reveal>
        <Reveal delay={100} className="lg:col-span-6 lg:pb-2"><p className="ai-p">{d.areas.intro}</p></Reveal>
      </div>
      <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-8 mt-12" data-testid="location-areas-list">
        {d.areas.items.map((it, i) => (
          <Reveal as="li" key={it.name} delay={i * 60} className="border-l-[3px] pl-5" style={{ borderColor: i % 3 === 0 ? C.gold : C.pale }}>
            <h3 className="ai-h3">{it.name}</h3>
            <p className="ai-p-sm mt-2">{it.body}</p>
          </Reveal>
        ))}
      </ul>
      {d.areas.note && (
        <p className="ai-p mt-10" data-testid="location-areas-note">{d.areas.note.text}{" "}
          <Link to={d.areas.note.to} className="inline-flex items-center gap-1.5 font-semibold underline underline-offset-4" style={{ color: C.navy }}>{d.areas.note.label}<ArrowRight size={14} aria-hidden="true" /></Link>
        </p>
      )}
    </div>
  </section>
);

const Services = ({ d }) => (
  <section className="ai-cream py-12 lg:py-16" data-testid="location-services">
    <div className="container-x">
      <div className="grid lg:grid-cols-12 gap-8 lg:gap-14 items-end">
        <Reveal className="lg:col-span-6"><AiEyebrow>Our Services</AiEyebrow><h2 className="ai-h2 mt-6">{d.services.title}</h2></Reveal>
        <Reveal delay={100} className="lg:col-span-6 lg:pb-2">{d.services.intro.map((p, i) => <p key={i} className={`ai-p ${i ? "mt-4" : ""}`}>{p}</p>)}</Reveal>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 mt-12 ai-divided">
        {d.services.items.map((s, i) => (
          <Reveal key={s.title} delay={i * 70} className="ai-divided-cell flex flex-col" data-testid={`location-service-${i}`}>
            <div className="flex items-start justify-between gap-4"><span className="ai-num">0{i + 1}</span><MiniArt kind={SERVICE_LINKS[i].art} className="w-[92px] h-auto" /></div>
            <h3 className="ai-h3 mt-4">{s.title}</h3>
            <p className="ai-p-sm mt-3 flex-1">{s.body}</p>
            <div className="mt-5"><ExploreLink to={s.to || SERVICE_LINKS[i].to} testId={`location-service-link-${i}`}>Explore</ExploreLink></div>
          </Reveal>
        ))}
        <Reveal delay={350} className="ai-divided-cell hidden lg:flex" data-testid="location-service-art"><BlockTile className="w-full h-full min-h-[220px]" /></Reveal>
      </div>
    </div>
  </section>
);

const CaseStudy = ({ d }) => (
  <section className="ai-sage text-white py-12 lg:py-16" data-testid="location-case-study">
    <div className="container-x grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
      <Reveal className="lg:col-span-5">
        <AiEyebrow light>{d.caseStudy.eyebrow}</AiEyebrow>
        <h2 className="ai-h2 text-white mt-6">{d.caseStudy.title}</h2>
        {d.caseStudy.body.map((p, i) => <p key={i} className={`ai-p ${i ? "mt-4" : "mt-6"}`}>{p}</p>)}
        <div className="mt-8"><ExploreLink to={d.caseStudy.to || CASE_STUDY} light testId="location-case-study-link">Read the Case Study</ExploreLink></div>
      </Reveal>
      <Reveal delay={120} className="lg:col-span-7">
        <div className="relative lg:ml-6">
          <span className="absolute -top-4 -right-4 w-[38%] h-[46%]" style={{ background: C.navy }} />
          <span className="absolute -bottom-4 -left-4 w-[30%] h-[36%]" style={{ background: C.cream, opacity: 0.85 }} />
          <span className="absolute -bottom-4 left-[30%] w-[5px] h-[22%]" style={{ background: C.gold }} />
          <img src={d.caseStudy.image || "/images/cases/case-m365-comms.jpeg"} alt={d.caseStudy.imageAlt || "Four legacy email domains consolidated into one Microsoft 365 identity, with more than 50 SharePoint sites migrated"} width={d.caseStudy.w || 1400} height={d.caseStudy.h || 788} loading="lazy" className="relative block w-full h-auto shadow-[0_40px_80px_-40px_rgba(0,20,40,0.7)]" data-testid="location-case-study-image" />
        </div>
      </Reveal>
    </div>
  </section>
);

const Visibility = ({ d }) => (
  <section className="bg-[#dbe7f5] py-12 lg:py-16" data-testid="location-visibility">
    <div className="container-x">
      <div className="grid lg:grid-cols-12 gap-8 lg:gap-14">
        <Reveal className="lg:col-span-6"><AiEyebrow>{d.visibility.eyebrow}</AiEyebrow><h2 className="ai-h2 mt-6">{d.visibility.title}</h2></Reveal>
        <Reveal delay={100} className="lg:col-span-6">{d.visibility.body.map((p, i) => <p key={i} className={`ai-p ${i ? "mt-4" : ""}`}>{p}</p>)}</Reveal>
      </div>
      <Reveal className="mt-12"><div className="ai-chips ai-chips--dark md:!grid-cols-4" data-testid="location-visibility-chips">{d.visibility.chips.map((chip, i) => <span key={chip} className="ai-chip" style={{ "--i": i }}>{chip}</span>)}</div></Reveal>
    </div>
  </section>
);

const Steps = ({ d }) => (
  <section className="text-white py-12 lg:py-16" style={{ background: C.navy }} data-testid="location-steps">
    <div className="container-x grid lg:grid-cols-12 gap-10 lg:gap-16 items-center">
      <Reveal className="lg:col-span-5"><AiEyebrow light>{d.steps.eyebrow}</AiEyebrow><h2 className="ai-h2 text-white mt-6">{d.steps.title}</h2></Reveal>
      <Reveal delay={120} className="lg:col-span-7">
        <ol className="cm-olist" data-testid="location-steps-list">
          {d.steps.items.map((step, i) => (
            <li key={step.title} className="ai-olist-row cm-olist-row" style={{ "--i": i }} data-testid={`location-step-${i}`}>
              <span className="ai-num text-[30px]">0{i + 1}</span>
              <div><p className="font-sans font-bold text-[16px] text-white">{step.title}</p><p className="text-white/80 text-[14.5px] leading-[1.55] mt-1">{step.body}</p></div>
            </li>
          ))}
        </ol>
      </Reveal>
    </div>
  </section>
);

const Faqs = ({ d }) => {
  const [open, setOpen] = useState(() => new Set([0]));
  const toggle = (i) => setOpen((current) => { const next = new Set(current); if (next.has(i)) next.delete(i); else next.add(i); return next; });
  return (
    <section className="py-16 lg:py-20 bg-ice" data-testid="location-faqs">
      <div className="container-x max-w-[880px]">
        <p className="eyebrow text-[#c07f11] mb-3">FAQs</p>
        <h2 className="font-serif font-semibold text-[28px] sm:text-[36px] leading-tight text-royal">Frequently Asked Questions</h2>
        <div className="mt-8 divide-y divide-powder/70 border-t border-powder/70">
          {d.faqs.map((f, i) => (
            <div key={f.q} className="py-5" data-testid={`location-faq-${i}`}>
              <button className="w-full flex items-start justify-between gap-6 text-left" onClick={() => toggle(i)} aria-expanded={open.has(i)} data-testid={`location-faq-q-${i}`}>
                <span className="font-serif text-[18px] sm:text-[20px] text-midnight font-medium">{f.q}</span>
                <ChevronDown size={20} className={`shrink-0 mt-1 text-navy transition-transform duration-300 ${open.has(i) ? "rotate-180" : ""}`} />
              </button>
              <p hidden={!open.has(i)} className="text-slatesage text-[15.5px] leading-[1.75] mt-4 pr-10" data-testid={`location-faq-a-${i}`}>{f.a}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

const CTA = ({ d }) => (
  <section className="ai-cream py-12 lg:py-16" data-testid="location-cta">
    <div className="container-x grid lg:grid-cols-12 gap-10 items-center">
      <Reveal className="lg:col-span-6"><AiEyebrow>Get Started</AiEyebrow><h2 className="ai-h2 mt-6">{d.cta.title}</h2></Reveal>
      <Reveal delay={100} className="lg:col-span-6">
        <p className="ai-p">{d.cta.body}</p>
        <div className="mt-8"><GoldBtn testId="location-cta-btn">Talk to Our Team</GoldBtn></div>
      </Reveal>
    </div>
  </section>
);

export default function LocationPage({ location: d }) {
  return (
    <div className="bg-white page-in" data-testid={`location-page-${d.slug}`}>
      <ScrollProgress />
      <Navbar />
      <main>
        <Hero d={d} /><Coverage d={d} />{d.areas && <Areas d={d} />}<Services d={d} /><CaseStudy d={d} />
        {d.visibility && <Visibility d={d} />}
        {d.steps && <Steps d={d} />}
        <Faqs d={d} /><CTA d={d} />
      </main>
      <Footer />
    </div>
  );
}

// Sets the title, description and structured data (Service + FAQPage, matching the visible page),
// then renders the page. Used by /service-areas/:slug and /industries/law-firms.
export function LocationRoute({ d }) {
  const label = d.label || `${d.city} IT Services`;
  usePageSeo({
    title: d.seoTitle || d.title,
    titleExact: Boolean(d.seoTitle),
    description: d.description,
    jsonLd: [{
      "@context": "https://schema.org", "@type": "Service", name: d.title, description: d.description,
      serviceType: "Managed IT Services", areaServed: d.city || label.replace(" IT Services", ""),
      provider: { "@type": "Organization", name: "Intrinsic Technology Group" },
    }, {
      "@context": "https://schema.org", "@type": "FAQPage",
      mainEntity: d.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    }],
  });
  return <LocationPage location={d} />;
}

// Buyer FAQs shown on core service / industry / location pages.
// Mirrors backend/ssr.py FAQS so visitors and crawlers see the same content.
export const PAGE_FAQS = {
  "/services/managed-it": [
    { q: "What's included in your managed IT services?", a: "Our managed IT includes 24/7 monitoring, a responsive help desk, patch and update management, endpoint security, asset and vendor coordination, and ongoing technology planning through a vCIO." },
    { q: "How quickly do you respond to issues?", a: "Response targets are defined in your service agreement and depend on severity; critical issues are prioritized. We report on performance against those targets—contact us for current SLA details." },
    { q: "Do you support our existing tools and vendors?", a: "Yes. We coordinate with your existing software and vendors and can act as the single point of contact for technology issues." },
    { q: "How does onboarding work?", a: "We start with a discovery and documentation phase to understand your environment, then stabilize monitoring, security, and support before planning improvements." },
  ],
  "/services/cybersecurity": [
    { q: "What does your cybersecurity service cover?", a: "We coordinate security across users, devices, networks, cloud, applications, and data—combining monitoring, technical controls, identity protection, and governance." },
    { q: "Can you help us meet HIPAA, SOC 2, or NYDFS requirements?", a: "We align security controls and documentation to frameworks including HIPAA, SOC 2, NIST CSF, and NYDFS. We support your compliance program; certification itself is issued by auditors, not by us." },
    { q: "Do you provide 24/7 monitoring and response?", a: "Yes. We provide continuous monitoring with detection and response; the exact scope and response targets are defined in your agreement." },
    { q: "Who is responsible for compliance—us or you?", a: "Compliance is a shared responsibility. We implement and document controls and advise on gaps; your organization owns policies, decisions, and regulatory obligations." },
  ],
  "/services/cloud": [
    { q: "Which cloud platforms do you support?", a: "We focus on Microsoft Azure and Microsoft 365, covering infrastructure, migration, security, and ongoing management." },
    { q: "Can you migrate us without downtime?", a: "We plan migrations to minimize disruption and, where feasible, achieve cutovers with little or no downtime; actual impact depends on your environment." },
    { q: "Do you manage cloud security and cost?", a: "Yes. We apply security baselines and monitor usage to help control cost, and we review configuration against best practices." },
  ],
  "/services/ai": [
    { q: "How do we adopt AI safely?", a: "We start with a readiness assessment covering business goals, data, security, and governance, then implement managed AI with appropriate controls." },
    { q: "Will our data be protected?", a: "We design AI adoption with data protection and access controls in mind and align usage to your security and compliance requirements." },
    { q: "Do we need AI governance?", a: "For most organizations, yes—clear policy and oversight reduce risk. We help establish practical governance proportional to your use of AI." },
  ],
  "/services/vcio-vciso": [
    { q: "What does a vCIO or vCISO do?", a: "A vCIO guides technology strategy, budgeting, and roadmap; a vCISO guides security strategy, risk, and compliance—both on a fractional, as-needed basis." },
    { q: "Is this a full-time commitment?", a: "No. Our vCIO/vCISO services are fractional and scaled to your needs, giving executive-level direction without a full-time hire." },
  ],
  "/services/cloud-infrastructure-migration": [
    { q: "Do you provide cloud migration services in New York City?", a: "Yes. Intrinsic Technology Group plans and carries out migrations to Microsoft Azure and Microsoft 365 for New York City organizations from our 14 Wall Street office, with remote and onsite support." },
    { q: "Which platforms do you migrate to?", a: "Our focus is Microsoft Azure and Microsoft 365, including email, SharePoint, Teams and server workloads." },
    { q: "How long does a cloud migration take?", a: "It depends on the number of users, servers and applications. We start with an assessment, then agree a plan and schedule with you before any data moves." },
    { q: "Can you migrate without disrupting our staff?", a: "We plan migrations to minimize disruption and, where feasible, cut over with little or no downtime. In one project we consolidated four email domains and more than 50 SharePoint sites with no reported downtime." },
    { q: "Do you manage the cloud after the migration?", a: "Yes. We look after security, access, backups, monitoring and cost after the move, as part of managed IT or as a service on its own." },
  ],
  "/services/backup-disaster-recovery": [
    { q: "What does backup and disaster recovery include?", a: "Backup of the systems and information your organization depends on, monitoring of backup health, a written recovery plan with agreed priorities, and regular recovery tests." },
    { q: "What is the difference between backup and disaster recovery?", a: "Backup keeps copies of your data. Disaster recovery is the plan and capability to get systems and people working again after an outage, a cyberattack or the loss of an office." },
    { q: "How do you know our backups will work?", a: "We monitor backup health and test restoration procedures on a schedule agreed with you, and report the results, so recovery is proven rather than assumed." },
    { q: "Can you help us recover from ransomware?", a: "Yes. Protected, tested backups are the foundation of ransomware recovery. We contain the incident and restore systems in the order your business needs them." },
    { q: "Do you provide backup and disaster recovery in New York City?", a: "Yes. We support organizations across New York City from our 14 Wall Street office and in New Jersey from our Paterson office, with 24/7 monitoring." },
  ],
  "/services/co-managed-it": [
    { q: "What is co-managed IT?", a: "Co-managed IT combines your internal IT team with the expertise, tools and resources of Intrinsic Technology Group. Your team stays in charge of the areas it owns, and we take on the responsibilities you agree with us." },
    { q: "Who is responsible for what in a co-managed model?", a: "Responsibilities are set out in writing across support, infrastructure, security, monitoring and projects, with clear processes for requests and escalation between our teams." },
    { q: "Can you cover after-hours and on-call support?", a: "Yes. We can provide monitoring and support beyond business hours, so critical systems stay protected when your internal team is unavailable." },
    { q: "Will our team get access to your tools?", a: "Yes. Your team can use our RMM, SIEM, endpoint management, automation and reporting platforms without taking on extra licensing." },
    { q: "Do you provide co-managed IT in New York City?", a: "Yes. We work with internal IT teams across New York City from our 14 Wall Street office, and in New Jersey from our Paterson office." },
  ],
};

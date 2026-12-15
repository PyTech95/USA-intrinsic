import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { ScrollProgress, Reveal } from "../components/common";
import { AiEyebrow, GoldBtn, ExploreLink, MiniArt, C } from "../components/ai/AiGraphics";
import { CitySkyline, CoverageArt, BlockTile } from "../components/location/LocationGraphics";

// City pages for managed IT services (Boston, Washington DC). The layout follows the Managed IT
// page: navy hero with block artwork, numbered service cards, and the same type and colours.
// The copy is the client's approved text, used as written.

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
};

const Hero = ({ d }) => (
  <section className="relative overflow-hidden pt-[var(--nav-h)] text-white" style={{ background: C.navy }} data-type-context="dark" data-testid="location-hero">
    <div className="grid lg:grid-cols-2">
      <div className="px-5 sm:px-8 lg:pl-[max(2rem,calc((var(--vw)-1240px)/2+2rem))] lg:pr-14 py-12 lg:py-16 flex flex-col justify-center">
        <AiEyebrow light className="animate-fade-up">{d.eyebrow}</AiEyebrow>
        <h1 className="ai-h1 text-white mt-6 animate-fade-up" style={{ animationDelay: "80ms" }} data-testid="location-hero-title">{d.title}</h1>
        <p data-type-role="none" className="font-sans font-semibold text-[17px] sm:text-[19px] leading-[1.45] mt-6 max-w-[560px] animate-fade-up" style={{ color: "#fbc661", animationDelay: "140ms" }} data-testid="location-hero-tagline">{d.tagline}</p>
        {d.intro.map((p, i) => <p key={i} className={`ai-p text-white/90 max-w-[540px] animate-fade-up ${i ? "mt-4" : "mt-6"}`} style={{ animationDelay: `${200 + i * 60}ms` }}>{p}</p>)}
        <div className="mt-9 animate-fade-up" style={{ animationDelay: "320ms" }}><GoldBtn testId="location-hero-cta">Talk to Our Team</GoldBtn></div>
      </div>
      <div className="relative min-h-[320px] lg:min-h-full" style={{ background: C.navy }} data-testid="location-hero-visual">
        <CitySkyline city={d.slug} className="absolute inset-0 w-full h-full" />
      </div>
    </div>
  </section>
);

const Coverage = ({ d }) => (
  <section className="bg-white py-12 lg:py-16" data-testid="location-coverage">
    <div className="container-x grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
      <Reveal className="lg:col-span-6">
        <AiEyebrow>Remote and Onsite</AiEyebrow>
        <h2 className="ai-h2 mt-6">{d.coverage.title}</h2>
        {d.coverage.lead && <p data-type-role="none" className="font-sans font-semibold text-[18px] leading-[1.5] text-[#1f3f8f] mt-6">{d.coverage.lead}</p>}
        {d.coverage.body.map((p, i) => <p key={i} className={`ai-p ${i || d.coverage.lead ? "mt-4" : "mt-6"}`}>{p}</p>)}
      </Reveal>
      <Reveal delay={120} className="lg:col-span-6"><CoverageArt remote={d.coverage.remote} onsite={d.coverage.onsite} className="min-h-[360px] lg:min-h-[410px]" /></Reveal>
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
            <div className="mt-5"><ExploreLink to={SERVICE_LINKS[i].to} testId={`location-service-link-${i}`}>Explore</ExploreLink></div>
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
        <div className="mt-8"><ExploreLink to={CASE_STUDY} light testId="location-case-study-link">Read the Case Study</ExploreLink></div>
      </Reveal>
      <Reveal delay={120} className="lg:col-span-7">
        <div className="relative lg:ml-6">
          <span className="absolute -top-4 -right-4 w-[38%] h-[46%]" style={{ background: C.navy }} />
          <span className="absolute -bottom-4 -left-4 w-[30%] h-[36%]" style={{ background: C.cream, opacity: 0.85 }} />
          <span className="absolute -bottom-4 left-[30%] w-[5px] h-[22%]" style={{ background: C.gold }} />
          <img src="/images/cases/case-m365-comms.jpeg" alt="Four legacy email domains consolidated into one Microsoft 365 identity, with more than 50 SharePoint sites migrated" width="1400" height="788" loading="lazy" className="relative block w-full h-auto shadow-[0_40px_80px_-40px_rgba(0,20,40,0.7)]" data-testid="location-case-study-image" />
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
        <Hero d={d} /><Coverage d={d} /><Services d={d} /><CaseStudy d={d} />
        {d.visibility && <Visibility d={d} />}
        {d.steps && <Steps d={d} />}
        <Faqs d={d} /><CTA d={d} />
      </main>
      <Footer />
    </div>
  );
}

import React, { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { ScrollProgress, Reveal } from "../components/common";
import { AiEyebrow, GoldBtn, C } from "../components/ai/AiGraphics";
import { CitySkyline } from "../components/location/LocationGraphics";
import { usePageSeo } from "../lib/SeoContext";
import { PRICING_PAGE as d } from "../data/pricingPage";

// /managed-it-pricing: typical New York City price ranges, what changes the price, and a quick
// estimator. Same look as the city pages. The ranges are market ranges, not a price list.

const money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;

const track = (name, params) => {
  try { if (typeof window !== "undefined" && typeof window.gtag === "function") window.gtag("event", name, params); } catch { /* analytics is optional */ }
};

const Hero = () => (
  <section className="relative overflow-hidden pt-[var(--nav-h)] text-white" style={{ background: C.navy }} data-type-context="dark" data-testid="pricing-hero">
    <div className="grid lg:grid-cols-2">
      <div className="px-5 sm:px-8 lg:pl-[max(2rem,calc((var(--vw)-1240px)/2+2rem))] lg:pr-14 py-12 lg:py-16 flex flex-col justify-center">
        <AiEyebrow light className="animate-fade-up">{d.eyebrow}</AiEyebrow>
        <h1 className="ai-h1 text-white mt-6 animate-fade-up" style={{ animationDelay: "80ms" }} data-testid="pricing-title">{d.title}</h1>
        <p data-type-role="none" className="font-sans font-semibold text-[17px] sm:text-[19px] leading-[1.45] mt-6 max-w-[560px] animate-fade-up" style={{ color: "#fbc661", animationDelay: "140ms" }}>{d.tagline}</p>
        {d.intro.map((p, i) => <p key={i} className={`ai-p text-white/90 max-w-[540px] animate-fade-up ${i ? "mt-4" : "mt-6"}`} style={{ animationDelay: `${200 + i * 60}ms` }}>{p}</p>)}
        <div className="mt-9 animate-fade-up" style={{ animationDelay: "320ms" }}><GoldBtn testId="pricing-hero-cta">Get a Fixed Price</GoldBtn></div>
      </div>
      <div className="relative min-h-[320px] lg:min-h-full" style={{ background: C.navy }}>
        <CitySkyline city="pricing" className="absolute inset-0 w-full h-full" />
      </div>
    </div>
  </section>
);

const Tiers = () => (
  <section className="ai-cream py-12 lg:py-16" data-testid="pricing-tiers">
    <div className="container-x">
      <Reveal><AiEyebrow>Price Ranges</AiEyebrow><h2 className="ai-h2 mt-6">{d.tiers.title}</h2><p className="ai-p mt-5 max-w-[760px]">{d.tiers.intro}</p></Reveal>
      <ul className="md:hidden mt-10 space-y-4" data-testid="pricing-cards">
        {d.tiers.rows.map((r) => (
          <li key={r.level} className="bg-white border-t-[3px] p-5" style={{ borderColor: C.navy }}>
            <h3 className="ai-h3">{r.level}</h3>
            <p className="font-serif text-[26px] mt-2" style={{ color: C.navy }}>{r.range} <span className="font-sans text-[13px] text-[#4b5766]">per user a month</span></p>
            <p className="ai-p-sm mt-3"><strong>Includes:</strong> {r.includes}</p>
            <p className="ai-p-sm mt-2"><strong>Usually fits:</strong> {r.fits}</p>
          </li>
        ))}
      </ul>
      <Reveal delay={100} className="mt-10 hidden md:block">
        <table className="w-full text-left bg-white border-collapse" data-testid="pricing-table">
          <thead>
            <tr style={{ background: C.navy }} className="text-white">
              {["Level", "Typical range, per user a month", "What it usually includes", "Usually fits"].map((h) => (
                <th key={h} scope="col" className="px-5 py-4 text-[13px] font-bold uppercase tracking-[0.08em]">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {d.tiers.rows.map((r, i) => (
              <tr key={r.level} className="border-b border-powder/70 align-top" data-testid={`pricing-row-${i}`}>
                <th scope="row" className="px-5 py-5 font-serif text-[18px] font-medium" style={{ color: C.navy }}>{r.level}</th>
                <td className="px-5 py-5 font-serif text-[22px] whitespace-nowrap" style={{ color: C.navy }}>{r.range}</td>
                <td className="px-5 py-5 text-[15px] leading-[1.6] text-[#2e3745]">{r.includes}</td>
                <td className="px-5 py-5 text-[15px] leading-[1.6] text-[#2e3745]">{r.fits}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Reveal>
      <p className="ai-p-sm mt-5">{d.tiers.note}</p>
    </div>
  </section>
);

const Estimator = () => {
  const [users, setUsers] = useState(25);
  const [level, setLevel] = useState(0);
  const row = d.tiers.rows[level];
  const result = useMemo(() => ({ lowM: users * row.low, highM: users * row.high }), [users, row]);
  const set = (u, l) => { setUsers(u); setLevel(l); track("estimate_calculated", { users: u, level: d.tiers.rows[l].level }); };
  return (
    <section className="bg-white py-12 lg:py-16" data-testid="pricing-estimator">
      <div className="container-x grid lg:grid-cols-12 gap-10 lg:gap-14 items-start">
        <Reveal className="lg:col-span-5"><AiEyebrow>Estimator</AiEyebrow><h2 className="ai-h2 mt-6">{d.estimator.title}</h2><p className="ai-p mt-5">{d.estimator.intro}</p></Reveal>
        <Reveal delay={100} className="lg:col-span-7">
          <div className="border border-powder/80 p-6 sm:p-8" style={{ background: C.ice }}>
            <label className="block font-sans font-bold text-[14px] tracking-[0.04em]" htmlFor="est-users" style={{ color: C.navy }}>Number of users: <span data-testid="est-users-value">{users}</span></label>
            <input id="est-users" type="range" min="1" max="250" value={users} onChange={(e) => set(Number(e.target.value), level)} className="w-full mt-3 accent-[#00388e]" data-testid="est-users" />
            <fieldset className="mt-7">
              <legend className="font-sans font-bold text-[14px] tracking-[0.04em]" style={{ color: C.navy }}>Level of service</legend>
              <div className="grid sm:grid-cols-3 gap-3 mt-3">
                {d.tiers.rows.map((r, i) => (
                  <button key={r.level} type="button" onClick={() => set(users, i)} aria-pressed={level === i}
                    className={`text-left px-4 py-3 border text-[14px] leading-[1.35] transition-colors ${level === i ? "text-white" : "bg-white text-[#2e3745]"}`}
                    style={level === i ? { background: C.navy, borderColor: C.navy } : { borderColor: "#c9d6ea" }} data-testid={`est-level-${i}`}>{r.level}</button>
                ))}
              </div>
            </fieldset>
            <div className="grid sm:grid-cols-2 gap-6 mt-8 pt-7 border-t border-powder/80" data-testid="est-result">
              <div><p data-type-role="none" className="text-[13px] font-bold uppercase tracking-[0.08em] text-[#4b5766]">Per month</p><p className="font-serif text-[30px] leading-tight mt-1" style={{ color: C.navy }}>{money(result.lowM)} to {money(result.highM)}</p></div>
              <div><p data-type-role="none" className="text-[13px] font-bold uppercase tracking-[0.08em] text-[#4b5766]">Per year</p><p className="font-serif text-[30px] leading-tight mt-1" style={{ color: C.navy }}>{money(result.lowM * 12)} to {money(result.highM * 12)}</p></div>
            </div>
            <p className="ai-p-sm mt-6">{d.estimator.disclaimer}</p>
            <div className="mt-6"><GoldBtn testId="est-cta">Get a Fixed Price</GoldBtn></div>
          </div>
        </Reveal>
      </div>
    </section>
  );
};

const ItemGrid = ({ items, cols = "lg:grid-cols-3" }) => (
  <ul className={`grid sm:grid-cols-2 ${cols} gap-x-10 gap-y-8 mt-12`}>
    {items.map((it, i) => (
      <Reveal as="li" key={it.name} delay={i * 60} className="border-l-[3px] pl-5" style={{ borderColor: i % 3 === 0 ? C.gold : C.pale }}>
        <h3 className="ai-h3">{it.name}</h3>
        <p className="ai-p-sm mt-2">{it.body}</p>
      </Reveal>
    ))}
  </ul>
);

const Factors = () => (
  <section className="bg-[#dbe7f5] py-12 lg:py-16" data-testid="pricing-factors">
    <div className="container-x"><Reveal><AiEyebrow>Cost Drivers</AiEyebrow><h2 className="ai-h2 mt-6">{d.factors.title}</h2></Reveal><ItemGrid items={d.factors.items} /></div>
  </section>
);

const Models = () => (
  <section className="bg-white py-12 lg:py-16" data-testid="pricing-models">
    <div className="container-x">
      <Reveal><AiEyebrow>Pricing Models</AiEyebrow><h2 className="ai-h2 mt-6">{d.models.title}</h2></Reveal>
      <ItemGrid items={d.models.items} />
      <p className="ai-p mt-10">{d.models.note}</p>
    </div>
  </section>
);

const Example = () => (
  <section className="ai-sage text-white py-12 lg:py-16" data-testid="pricing-example">
    <div className="container-x grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
      <Reveal className="lg:col-span-5"><AiEyebrow light>In Practice</AiEyebrow><h2 className="ai-h2 text-white mt-6">{d.example.title}</h2></Reveal>
      <Reveal delay={100} className="lg:col-span-7">
        {d.example.body.map((p, i) => <p key={i} className={`ai-p ${i ? "mt-4" : ""}`}>{p}</p>)}
        <p className="ai-p-sm mt-5">Source: <a href={d.example.source.to} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{d.example.source.label}</a></p>
      </Reveal>
    </div>
  </section>
);

const Faqs = () => {
  const [open, setOpen] = useState(() => new Set([0]));
  const toggle = (i) => setOpen((cur) => { const next = new Set(cur); if (next.has(i)) next.delete(i); else next.add(i); return next; });
  return (
    <section className="py-16 lg:py-20 bg-ice" data-testid="pricing-faqs">
      <div className="container-x max-w-[880px]">
        <p className="eyebrow text-[#c07f11] mb-3">FAQs</p>
        <h2 className="font-serif font-semibold text-[28px] sm:text-[36px] leading-tight text-royal">Frequently Asked Questions</h2>
        <div className="mt-8 divide-y divide-powder/70 border-t border-powder/70">
          {d.faqs.map((f, i) => (
            <div key={f.q} className="py-5">
              <button className="w-full flex items-start justify-between gap-6 text-left" onClick={() => toggle(i)} aria-expanded={open.has(i)} data-testid={`pricing-faq-q-${i}`}>
                <span className="font-serif text-[18px] sm:text-[20px] text-midnight font-medium">{f.q}</span>
                <ChevronDown size={20} className={`shrink-0 mt-1 text-navy transition-transform duration-300 ${open.has(i) ? "rotate-180" : ""}`} />
              </button>
              <p hidden={!open.has(i)} className="text-slatesage text-[15.5px] leading-[1.75] mt-4 pr-10">{f.a}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

const CTA = () => (
  <section className="ai-cream py-12 lg:py-16" data-testid="pricing-cta">
    <div className="container-x grid lg:grid-cols-12 gap-10 items-center">
      <Reveal className="lg:col-span-6"><AiEyebrow>Get Started</AiEyebrow><h2 className="ai-h2 mt-6">{d.cta.title}</h2></Reveal>
      <Reveal delay={100} className="lg:col-span-6"><p className="ai-p">{d.cta.body}</p><div className="mt-8"><GoldBtn testId="pricing-cta-btn">Talk to Our Team</GoldBtn></div></Reveal>
    </div>
  </section>
);

export default function PricingPage() {
  usePageSeo({
    title: d.seo_title,
    titleExact: true,
    description: d.description,
    jsonLd: [{
      "@context": "https://schema.org", "@type": "FAQPage",
      mainEntity: d.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    }],
  });
  return (
    <div className="bg-white page-in" data-testid="pricing-page">
      <ScrollProgress />
      <Navbar />
      <main><Hero /><Tiers /><Estimator /><Factors /><Models /><Example /><Faqs /><CTA /></main>
      <Footer />
    </div>
  );
}

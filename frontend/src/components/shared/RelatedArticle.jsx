import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { api } from "../../lib/api";
import { blogSlug, blogPath } from "../../lib/slug";

// The articles service pages link to (slug = the article's URL slug, label = the link text).
export const ARTICLES = {
  partner: { slug: "choosing-it-services-partner", label: "Choosing an IT services partner" },
  cybersecurity: { slug: "cybersecurity-managed-it", label: "Cybersecurity as part of effective IT management" },
  changeProvider: { slug: "when-to-change-it-service-provider", label: "When to change your IT service provider" },
  serviceModels: { slug: "managed-it-vs-co-managed-it", label: "Managed IT vs. co-managed IT" },
  wealthManagement: { slug: "cybersecurity-wealth-management-firms", label: "Cybersecurity for wealth management firms" },
  // Month 2 articles (Jan 2027). They are scheduled: each link appears on the day its article goes public.
  itSupportImpact: { slug: "operational-impact-of-ineffective-it-support", label: "The operational impact of ineffective IT support" },
  managedItIncludes: { slug: "what-should-managed-it-services-include", label: "What managed IT services should include" },
  hipaa: { slug: "hipaa-compliance-healthcare-it-cybersecurity", label: "HIPAA compliance: IT and cybersecurity responsibilities" },
  soc: { slug: "how-24-7-security-operations-center-works", label: "How a 24/7 security operations center works" },
  ransomwareRecovery: { slug: "ransomware-recovery-business-preparedness", label: "Ransomware recovery: is your business prepared?" },
  technologyRoadmap: { slug: "building-a-technology-roadmap", label: "Building a technology roadmap" },
};

// Articles that point to other articles, as their publishing briefs ask (keys are article slugs).
// Shown under the article as "Related reading"; nothing is added to the client's copy.
// The same links are written to the page source by backend/ssr_render.py (RELATED_ARTICLES).
export const ARTICLE_RELATED_READING = {
  "operational-impact-of-ineffective-it-support": [ARTICLES.partner, ARTICLES.changeProvider, ARTICLES.serviceModels],
  "what-should-managed-it-services-include": [ARTICLES.partner, ARTICLES.serviceModels, ARTICLES.itSupportImpact, ARTICLES.technologyRoadmap],
  "hipaa-compliance-healthcare-it-cybersecurity": [ARTICLES.managedItIncludes],
  "ransomware-recovery-business-preparedness": [ARTICLES.soc],
};

// "Related reading" links from a service page to published articles.
// Each link renders only while its article is published, so a page never links to a missing post.
// tone="dark" is for sections with a dark background.
export default function RelatedArticle({ items, slug, label, lead = "Related reading:", testId = "related-article", tone = "light", className = "mt-7" }) {
  const wanted = items || (slug ? [{ slug, label }] : []);
  const key = wanted.map((w) => w.slug).join(",");
  const [posts, setPosts] = useState([]);

  useEffect(() => {
    let active = true;
    api.get("/content/blogs")
      .then(({ data }) => {
        if (!active) return;
        setPosts(wanted.map((w) => ({ ...w, post: (data || []).find((p) => blogSlug(p) === w.slug) })).filter((w) => w.post));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!posts.length) return null;
  const dark = tone === "dark";
  return (
    <p className={`${className} text-[14.5px] leading-[1.7] ${dark ? "text-white/80" : "text-[#4a5568]"}`} data-testid={testId}>
      {lead}{" "}
      {posts.map((w, i) => (
        <React.Fragment key={w.slug}>
          {i > 0 && <span className="mx-2 opacity-60" aria-hidden="true">·</span>}
          <Link to={blogPath(w.post)} data-testid={`${testId}-link${i ? `-${i + 1}` : ""}`}
            className={`group inline-flex items-center gap-1 font-semibold underline underline-offset-4 transition-colors ${dark ? "text-white hover:text-[#f2a91c]" : "text-navy hover:text-royal"}`}>
            {w.label || w.post.title}
            <ArrowUpRight size={14} className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </React.Fragment>
      ))}
    </p>
  );
}

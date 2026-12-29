import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { api } from "../../lib/api";
import { caseSlug, casePath } from "../../lib/slug";

// The case studies other pages link to (slug = the case study's URL slug).
export const CASE_STUDIES = {
  managedItTransition: "transitioning-to-managed-it-services",
};

// Articles that link to a case study, as that case study's publishing brief asks (keys are article slugs).
export const ARTICLE_CASE_STUDIES = {
  "when-to-change-it-service-provider": [CASE_STUDIES.managedItTransition],
  "choosing-it-services-partner": [CASE_STUDIES.managedItTransition],
  "managed-it-vs-co-managed-it": [CASE_STUDIES.managedItTransition],
};

// "Related case study" links from a service page or an article.
// Each link renders only while its case study exists, so a page never links to a missing one.
// The same links are written to the page source by backend/ssr_render.py (RELATED_CASE_STUDIES).
export default function RelatedCaseStudy({ slugs, lead = "Related case study:", testId = "related-case-study", className = "mt-7" }) {
  const key = (slugs || []).join(",");
  const [cases, setCases] = useState([]);

  useEffect(() => {
    let active = true;
    if (!key) { setCases([]); return undefined; }
    api.get("/content/case-studies")
      .then(({ data }) => {
        if (!active) return;
        setCases(key.split(",").map((slug) => (data || []).find((c) => caseSlug(c) === slug)).filter(Boolean));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [key]);

  if (!cases.length) return null;
  return (
    <p className={`${className} text-[14.5px] leading-[1.7] text-[#4a5568]`} data-type-role="small" data-testid={testId}>
      {lead}{" "}
      {cases.map((c, i) => (
        <React.Fragment key={c.id || c.title}>
          {i > 0 && <span className="mx-2 opacity-60" aria-hidden="true">·</span>}
          <Link to={casePath(c)} data-testid={`${testId}-link${i ? `-${i + 1}` : ""}`}
            className="group inline-flex items-center gap-1 font-semibold text-navy underline underline-offset-4 transition-colors hover:text-royal">
            {c.title}
            <ArrowUpRight size={14} className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </React.Fragment>
      ))}
    </p>
  );
}

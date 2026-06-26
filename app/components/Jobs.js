"use client";
import { useState, useMemo, useEffect, useCallback, useRef } from "react";

/* ============================================================
   Seekers — Find Jobs (aggregated UAE board)
   Browse, filter, view detail, and apply by email.
   ============================================================ */

export const SOURCES = {
  bayt: { name: "Bayt.com", color: "#1A7A4C" },
  naukri: { name: "Naukri Gulf", color: "#4A55A2" },
  indeed: { name: "Indeed", color: "#2557A7" },
  linkedin: { name: "LinkedIn", color: "#0A66C2" },
  monster: { name: "Monster Gulf", color: "#6D28D9" },
  gulftalent: { name: "GulfTalent", color: "#C2410C" },
};

// Mock UAE jobs. Swap this array for a live JSearch/Adzuna fetch later —
// the card + detail UI already expects exactly these fields.
export const JOBS = [
  { id: "j1", title: "Senior Product Designer", company: "Noon", logoBg: "#0B1437", coInitial: "n", city: "Dubai", mode: "Hybrid", type: "Full-time", salaryMin: 25, salaryMax: 35, source: "bayt", postedDays: 0, tags: ["Figma", "Design Systems", "B2C"], applicants: 24, contactName: "Layla Hassan", contactRole: "Talent Partner, noon", contactEmail: "l.hassan@noon.com", desc: "Lead end-to-end design for noon's consumer apps used by millions across the GCC. Own flows from discovery to shipped pixels, partner with PMs and engineers, and grow our design system.", reqs: ["6+ years product design", "Strong portfolio of shipped mobile work", "Fluent in Figma & prototyping", "E-commerce experience a plus"] },
  { id: "j2", title: "UX Lead — Digital Banking", company: "Emirates NBD", logoBg: "#005A9C", coInitial: "E", city: "Abu Dhabi", mode: "On-site", type: "Full-time", salaryMin: 30, salaryMax: 42, source: "naukri", postedDays: 1, tags: ["Fintech", "Leadership", "Research"], applicants: 41, contactName: "Omar Khalil", contactRole: "Senior Recruiter", contactEmail: "o.khalil@emiratesnbd.com", desc: "Shape the future of digital banking for one of the region's largest banks. Build and mentor a UX team, set the research agenda, and drive measurable improvements to the mobile banking experience.", reqs: ["8+ years UX, 2+ leading teams", "Banking or fintech background", "Experience with user research ops", "Arabic a plus"] },
  { id: "j3", title: "Growth Marketing Manager", company: "Careem", logoBg: "#3FB549", coInitial: "C", city: "Dubai", mode: "Hybrid", type: "Full-time", salaryMin: 22, salaryMax: 30, source: "linkedin", postedDays: 1, tags: ["Performance", "CRM", "Growth"], applicants: 67, contactName: "Sara Ahmed", contactRole: "People & Talent", contactEmail: "sara.a@careem.com", desc: "Own paid acquisition and lifecycle marketing for Careem's super-app. Run experiments across channels, manage a sizeable budget, and report directly to the Head of Growth.", reqs: ["5+ years growth/performance marketing", "Hands-on with Meta, Google, TikTok ads", "SQL & analytics fluency", "Startup pace"] },
  { id: "j4", title: "Senior Software Engineer (Backend)", company: "Talabat", logoBg: "#FF5A00", coInitial: "t", city: "Dubai", mode: "Remote", type: "Full-time", salaryMin: 28, salaryMax: 38, source: "indeed", postedDays: 2, tags: ["Go", "Kubernetes", "Microservices"], applicants: 89, contactName: "Rohan Mehta", contactRole: "Tech Recruiter", contactEmail: "rohan.m@talabat.com", desc: "Build the high-throughput services that power food delivery for millions of orders. Work in a modern Go + K8s stack with strong DevOps culture and meaningful ownership.", reqs: ["5+ years backend engineering", "Go or Java at scale", "Distributed systems", "Cloud (AWS/GCP)"] },
  { id: "j5", title: "Financial Analyst — FP&A", company: "Majid Al Futtaim", logoBg: "#E4002B", coInitial: "M", city: "Dubai", mode: "On-site", type: "Full-time", salaryMin: 18, salaryMax: 24, source: "gulftalent", postedDays: 2, tags: ["Excel", "Modeling", "Retail"], applicants: 52, contactName: "Fatima Noor", contactRole: "Recruitment Lead", contactEmail: "f.noor@maf.ae", desc: "Join the FP&A team supporting MAF's retail and leisure businesses. Build forecasts, partner with business units, and present insights to senior leadership.", reqs: ["3+ years FP&A or audit", "Advanced Excel / financial modeling", "CFA/ACCA in progress a plus", "Retail experience welcome"] },
  { id: "j6", title: "Product Manager — Marketplace", company: "Dubizzle", logoBg: "#E60000", coInitial: "d", city: "Dubai", mode: "Hybrid", type: "Full-time", salaryMin: 24, salaryMax: 33, source: "bayt", postedDays: 3, tags: ["Marketplace", "Mobile", "Analytics"], applicants: 73, contactName: "Hassan Ali", contactRole: "Talent Acquisition", contactEmail: "hassan@dubizzle.com", desc: "Drive product strategy for the UAE's largest classifieds marketplace. Define the roadmap, run discovery, and ship features that move core marketplace metrics.", reqs: ["4+ years product management", "Marketplace or consumer apps", "Data-driven decision making", "Strong stakeholder skills"] },
  { id: "j7", title: "HR Business Partner", company: "Chalhoub Group", logoBg: "#111827", coInitial: "C", city: "Dubai", mode: "On-site", type: "Full-time", salaryMin: 20, salaryMax: 27, source: "naukri", postedDays: 3, tags: ["HRBP", "Luxury", "Talent"], applicants: 38, contactName: "Nadia Saeed", contactRole: "Head of Talent", contactEmail: "n.saeed@chalhoub.com", desc: "Partner with business leaders across Chalhoub's luxury retail brands. Drive talent, performance, and engagement initiatives for a 1,000+ person population.", reqs: ["6+ years HR, 2+ as HRBP", "Retail or luxury sector", "Strong ER & coaching skills", "Arabic preferred"] },
  { id: "j8", title: "Data Analyst", company: "Etisalat (e&)", logoBg: "#3B7A00", coInitial: "e", city: "Abu Dhabi", mode: "Hybrid", type: "Full-time", salaryMin: 16, salaryMax: 22, source: "indeed", postedDays: 4, tags: ["SQL", "Power BI", "Telecom"], applicants: 95, contactName: "Imran Sheikh", contactRole: "Talent Sourcing", contactEmail: "imran.s@eand.com", desc: "Turn telecom data into decisions. Build dashboards, run analyses, and support commercial teams with insights across e&'s UAE operations.", reqs: ["2+ years data analytics", "SQL + Power BI / Tableau", "Python a plus", "Stakeholder communication"] },
  { id: "j9", title: "Sales Executive — Real Estate", company: "Emaar", logoBg: "#1B3A6B", coInitial: "E", city: "Dubai", mode: "On-site", type: "Full-time", salaryMin: 12, salaryMax: 18, source: "monster", postedDays: 4, tags: ["Sales", "Property", "Commission"], applicants: 120, contactName: "Yusuf Rahman", contactRole: "Sales Hiring Manager", contactEmail: "y.rahman@emaar.ae", desc: "Sell premium Emaar properties to a global client base. Base salary plus uncapped commission, full RERA support, and a world-class brand behind you.", reqs: ["2+ years sales (property ideal)", "RERA certified a plus", "Excellent communication", "Driven & target-oriented"] },
  { id: "j10", title: "DevOps Engineer", company: "ADNOC", logoBg: "#00833E", coInitial: "A", city: "Abu Dhabi", mode: "On-site", type: "Full-time", salaryMin: 26, salaryMax: 36, source: "gulftalent", postedDays: 5, tags: ["AWS", "Terraform", "CI/CD"], applicants: 44, contactName: "Khalid Mansoor", contactRole: "IT Talent Partner", contactEmail: "k.mansoor@adnoc.ae", desc: "Build and operate cloud infrastructure for ADNOC's digital transformation. Own IaC, pipelines, and reliability for mission-critical platforms.", reqs: ["5+ years DevOps/SRE", "AWS + Terraform", "Kubernetes in production", "Energy sector a plus"] },
  { id: "j11", title: "Brand & Content Manager", company: "Aldar", logoBg: "#8A1538", coInitial: "A", city: "Abu Dhabi", mode: "Hybrid", type: "Full-time", salaryMin: 19, salaryMax: 26, source: "linkedin", postedDays: 6, tags: ["Branding", "Content", "Social"], applicants: 58, contactName: "Mariam Yousef", contactRole: "Marketing Recruiter", contactEmail: "m.yousef@aldar.com", desc: "Lead brand storytelling for one of Abu Dhabi's leading developers. Own content strategy across channels and manage a small creative team.", reqs: ["5+ years brand/content", "Agency or in-house", "Team management", "Real estate/lifestyle a plus"] },
  { id: "j12", title: "Customer Success Manager", company: "Property Finder", logoBg: "#EF5DA8", coInitial: "P", city: "Dubai", mode: "Remote", type: "Full-time", salaryMin: 15, salaryMax: 21, source: "bayt", postedDays: 7, tags: ["SaaS", "Retention", "B2B"], applicants: 31, contactName: "Dina Farouk", contactRole: "Talent Team", contactEmail: "dina.f@propertyfinder.ae", desc: "Own a portfolio of real-estate agency clients, drive adoption and retention of Property Finder's SaaS products, and be the voice of the customer internally.", reqs: ["3+ years CSM / account management", "SaaS background", "Comfortable with data & QBRs", "Arabic a plus"] },
];

// Live feed jobs carry a ready-made `salaryLabel`; mock jobs carry numeric
// min/max. Either way, undisclosed pay reads honestly rather than faking a band.
const salaryText = (j) =>
  j.salaryLabel ? j.salaryLabel : (j.salaryMin != null ? `AED ${j.salaryMin}–${j.salaryMax}k/mo` : null);
const postedLabel = (d) => (d == null ? "Recently" : d === 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`);

// Source name + color, whether the job came from the mock list (SOURCES key)
// or the live feed (sourceName/sourceColor baked in by /api/jobs).
const srcOf = (j) => ({
  name: j.sourceName || (SOURCES[j.source] && SOURCES[j.source].name) || "Job board",
  color: j.sourceColor || (SOURCES[j.source] && SOURCES[j.source].color) || "#475569",
});

const SrcChip = ({ job }) => {
  const s = srcOf(job);
  return <span className="src-chip"><span className="src-dot" style={{ background: s.color }} />{s.name}</span>;
};

function CompanyLogo({ job, size = 38, font = 15 }) {
  const [broken, setBroken] = useState(false);
  if (job.logoUrl && !broken) {
    return (
      <span className="job-logo" style={{ background: "#fff", width: size, height: size, padding: 4, overflow: "hidden" }}>
        <img src={job.logoUrl} alt="" onError={() => setBroken(true)} style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: 6 }} />
      </span>
    );
  }
  return <span className="job-logo" style={{ background: job.logoBg, width: size, height: size, fontSize: font }}>{job.coInitial}</span>;
}

// Loading placeholders so the grid doesn't pop when the feed is in flight.
function JobCardSkeleton() {
  return (
    <div className="job-card job-card-skel" aria-hidden="true">
      <div className="job-top">
        <span className="sk sk-logo" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <span className="sk sk-line" style={{ width: "70%" }} />
          <span className="sk sk-line" style={{ width: "45%", marginTop: 7 }} />
        </div>
      </div>
      <div className="job-tags" style={{ marginTop: 14 }}>
        <span className="sk sk-chip" /><span className="sk sk-chip" /><span className="sk sk-chip" />
      </div>
      <div className="job-foot" style={{ marginTop: 14 }}>
        <span className="sk sk-line" style={{ width: 90 }} />
        <span className="sk sk-btn" />
      </div>
    </div>
  );
}

function JobCard({ job, saved, onSave, onApply, onOpen }) {
  const pay = salaryText(job);
  return (
    <div className="job-card" onClick={onOpen}>
      <div className="job-top">
        <CompanyLogo job={job} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="job-title">{job.title}</div>
          <div className="job-co">{job.company} · {job.city}{/UAE|United Arab/i.test(job.city) ? "" : ", UAE"}</div>
        </div>
        <button className={"job-save" + (saved ? " on" : "")} title={saved ? "Saved" : "Save"} onClick={(e) => { e.stopPropagation(); onSave(); }}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 4h12v16l-6-4-6 4V4Z" /></svg>
        </button>
      </div>
      <div className="job-tags">
        <span className={"chip-mini" + (pay ? "" : " chip-muted")}>{pay || "Salary undisclosed"}</span>
        <span className="chip-mini">{job.mode}</span>
        <span className="chip-mini">{job.type}</span>
        {job.contactEmail && <span className="chip-mini chip-new">Email on file</span>}
        {job.localsOnly && <span className="chip-mini chip-warn">UAE Nationals only</span>}
        {job.postedDays === 0 && <span className="chip-mini chip-new">New today</span>}
      </div>
      <div className="job-foot">
        <SrcChip job={job} />
        <div className="row" style={{ gap: 8 }}>
          <span className="muted" style={{ fontSize: 12 }}>{postedLabel(job.postedDays)}</span>
          <button className="btn btn-sm btn-primary" onClick={(e) => { e.stopPropagation(); onApply(job); }}>Apply by email</button>
        </div>
      </div>
    </div>
  );
}

function JobDetail({ job, saved, onSave, onApply, onClose }) {
  const pay = salaryText(job);
  return (
    <div className="modal-scrim" onMouseDown={onClose}>
      <div className="modal job-detail" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="row" style={{ gap: 12, minWidth: 0 }}>
            <CompanyLogo job={job} size={46} font={18} />
            <div style={{ minWidth: 0 }}>
              <div className="sec-title" style={{ fontSize: 18 }}>{job.title}</div>
              <div className="muted" style={{ fontSize: 13.5 }}>{job.company} · {job.city}{/UAE|United Arab/i.test(job.city) ? "" : ", UAE"}</div>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>

        <div className="job-tags" style={{ marginBottom: 16 }}>
          <span className={"chip-mini" + (pay ? "" : " chip-muted")}>{pay || "Salary undisclosed"}</span>
          <span className="chip-mini">{job.mode}</span>
          <span className="chip-mini">{job.type}</span>
          {job.localsOnly && <span className="chip-mini chip-warn">UAE Nationals only</span>}
          {job.applicants != null && <span className="chip-mini">{job.applicants} applicants</span>}
        </div>

        <div className="job-src-row">
          <SrcChip job={job} />
          <span className="muted" style={{ fontSize: 13 }}>Posted {postedLabel(job.postedDays).toLowerCase()}</span>
          {job.applyLink
            ? <a className="job-link" href={job.applyLink} target="_blank" rel="noopener noreferrer">View original posting ↗</a>
            : (job.googleLink
                ? <a className="job-link" href={job.googleLink} target="_blank" rel="noopener noreferrer">Find this posting ↗</a>
                : <a className="job-link" href="#" onClick={(e) => e.preventDefault()}>View original posting ↗</a>)}
        </div>

        {job.applyLink && job.googleLink && (
          <div className="muted" style={{ fontSize: 12, marginTop: -8, marginBottom: 4 }}>
            Link not working? <a className="job-link" style={{ fontSize: 12 }} href={job.googleLink} target="_blank" rel="noopener noreferrer">Search this role on Google ↗</a>
          </div>
        )}

        {job.desc && <div className="job-sec"><div className="job-sec-t">About the role</div><p>{job.desc}</p></div>}
        {job.reqs && job.reqs.length > 0 && (
          <div className="job-sec"><div className="job-sec-t">What you'll bring</div>
            <ul className="job-reqs">{job.reqs.map((r, i) => <li key={i}>{r}</li>)}</ul>
          </div>
        )}
        {job.tags && job.tags.length > 0 && (
          <div className="job-sec"><div className="job-sec-t">Skills</div>
            <div className="job-tags">{job.tags.map((t, i) => <span key={i} className="chip-mini">{t}</span>)}</div>
          </div>
        )}

        {job.contactEmail ? (
          <div className="job-contact">
            <span className="avatar" style={{ background: job.contactName ? "#0EA5E9" : job.logoBg }}>
              {job.contactName ? job.contactName.split(" ").map((w) => w[0]).slice(0, 2).join("") : job.coInitial}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {job.contactName || job.contactEmail}
              </div>
              <div className="muted" style={{ fontSize: 12.5 }}>
                {job.contactName
                  ? job.contactRole
                  : "Found in this listing — double-check it's the right inbox before sending"}
              </div>
            </div>
            {job.contactSource === "listing"
              ? <span className="chip-mini chip-warn">From listing</span>
              : <span className="chip-mini">Verified contact</span>}
          </div>
        ) : (
          <div className="job-contact">
            <span className="avatar" style={{ background: job.logoBg }}>{job.coInitial}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{job.company}</div>
              <div className="muted" style={{ fontSize: 12.5 }}>Listed via {srcOf(job).name} · no direct email — we'll draft the email for you to address</div>
            </div>
          </div>
        )}

        <div className="row" style={{ gap: 10, marginTop: 18 }}>
          <button className="btn btn-ghost" onClick={onSave}>{saved ? "★ Saved" : "☆ Save"}</button>
          <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => onApply(job)}>Apply by email →</button>
        </div>
      </div>
    </div>
  );
}

// Last search is remembered per browser so the feed reflects the user's own
// interest on return (a lightweight "depends on the customer" personalization).
// SSR-safe: guarded against `window`/`localStorage` being undefined on the server.
function savedSearch() {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem("seekers_jobsearch") || "{}") || {}; }
  catch { return {}; }
}

export default function Jobs({ saved = [], onToggleSave, onApply }) {
  const [q, setQ] = useState(() => savedSearch().q || "");
  const [loc, setLoc] = useState(() => savedSearch().loc || "");
  const [filters, setFilters] = useState({ mode: null, source: null });
  const [detail, setDetail] = useState(null);

  // Live feed state. Start from the bundled sample list so the grid is never
  // empty on first paint; the initial fetch replaces it.
  const [results, setResults] = useState(JOBS);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("loading"); // loading | live | sample | empty | error
  const [errMsg, setErrMsg] = useState(""); // human-readable reason when status === "error"
  const [datePosted, setDatePosted] = useState(() => savedSearch().date || "week"); // today | 3days | week | month
  const [cursor, setCursor] = useState(""); // JSearch pagination cursor for "Load more"
  const [moreLoading, setMoreLoading] = useState(false);
  const reqId = useRef(0);

  const setF = (k, v) => setFilters((f) => ({ ...f, [k]: f[k] === v ? null : v }));

  const runSearch = useCallback(async (qq, ll, dd) => {
    const id = ++reqId.current;
    setLoading(true);
    setStatus("loading");
    try {
      const p = new URLSearchParams();
      if (qq) p.set("q", qq);
      if (ll) p.set("loc", ll);
      if (dd) p.set("date", dd);
      const res = await fetch("/api/jobs?" + p.toString());
      // The route returns JSON; if it doesn't, the request never hit our route
      // (wrong deploy, 404, gateway error) — say so plainly.
      let data;
      try {
        data = await res.json();
      } catch {
        if (id !== reqId.current) return;
        setResults(JOBS); setStatus("error");
        setErrMsg(`/api/jobs returned ${res.status} (not JSON) — is the new build deployed?`);
        return;
      }
      if (id !== reqId.current) return; // a newer search superseded this one
      if (data.configured === false) {
        setResults(JOBS); setStatus("sample"); setErrMsg(""); setCursor("");
      } else if (data.live && Array.isArray(data.jobs) && data.jobs.length) {
        setResults(data.jobs); setStatus("live"); setErrMsg(""); setCursor(data.cursor || "");
      } else if (data.live && Array.isArray(data.jobs)) {
        setResults([]); setStatus("empty"); setErrMsg(""); setCursor("");
      } else {
        setResults(JOBS); setStatus("error"); setCursor("");
        setErrMsg(data.detail || data.error || "The jobs feed didn't return any data.");
      }
    } catch (e) {
      if (id !== reqId.current) return;
      setResults(JOBS); setStatus("error");
      setErrMsg((e && e.message) || "Network error reaching /api/jobs.");
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, []);

  // "Load more": fetch the next batch via the JSearch cursor and append,
  // de-duplicating by id. Stops offering itself when no cursor comes back.
  const loadMore = useCallback(async () => {
    if (!cursor || moreLoading) return;
    setMoreLoading(true);
    try {
      const p = new URLSearchParams();
      if (q.trim()) p.set("q", q.trim());
      if (loc.trim()) p.set("loc", loc.trim());
      if (datePosted) p.set("date", datePosted);
      p.set("cursor", cursor);
      const res = await fetch("/api/jobs?" + p.toString());
      const data = await res.json();
      if (data && data.live && Array.isArray(data.jobs)) {
        setResults((prev) => {
          const seen = new Set(prev.map((j) => j.id));
          return prev.concat(data.jobs.filter((j) => !seen.has(j.id)));
        });
        setCursor(data.cursor || "");
      } else {
        setCursor(""); // nothing more to load
      }
    } catch {
      /* leave cursor so the user can retry */
    } finally {
      setMoreLoading(false);
    }
  }, [cursor, moreLoading, q, loc, datePosted]);

  // Live, debounced search: fetches ~700ms after typing stops (quota-friendly),
  // and also re-runs when the freshness window changes. The first run fires
  // immediately with whatever was restored from the last visit. Every query is
  // cached 30 min server-side, so repeats and re-typing the same thing are free.
  const firstRun = useRef(true);
  useEffect(() => {
    try { localStorage.setItem("seekers_jobsearch", JSON.stringify({ q, loc, date: datePosted })); } catch {}
    if (firstRun.current) {
      firstRun.current = false;
      runSearch(q.trim(), loc.trim(), datePosted);
      return;
    }
    const t = setTimeout(() => {
      // Need an empty box (default UAE feed) or at least 2 chars — a single
      // letter is too broad and just wastes a request.
      if (q.trim().length === 1) return;
      setFilters({ mode: null, source: null });
      runSearch(q.trim(), loc.trim(), datePosted);
    }, 700);
    return () => clearTimeout(t);
  }, [q, loc, datePosted, runSearch]);

  // Enter / the Search button fire immediately (don't wait for the debounce).
  const submit = () => { setFilters({ mode: null, source: null }); runSearch(q.trim(), loc.trim(), datePosted); };
  const onKey = (e) => { if (e.key === "Enter") submit(); };
  const pickFreshness = (d) => setDatePosted(d); // the effect re-fetches

  // Source filter chips, derived from whatever is currently in the result set
  // (so they stay meaningful for live data, not just the mock publishers).
  const sources = useMemo(() => {
    const m = new Map();
    results.forEach((j) => { const s = srcOf(j); if (!m.has(s.name)) m.set(s.name, s.color); });
    return [...m.entries()].slice(0, 5);
  }, [results]);

  const jobs = useMemo(() => results.filter((j) => {
    if (filters.mode && j.mode !== filters.mode) return false;
    if (filters.source && srcOf(j).name !== filters.source) return false;
    return true;
  }), [results, filters]);

  return (
    <div className="col" style={{ gap: 18 }}>
      <div className="job-hero">
        <div className="job-hero-glow" />
        <h2 className="job-hero-title">Find your next role</h2>
        <p className="job-hero-sub">Live UAE roles, aggregated from every major board — refreshed daily</p>
        <div className="job-search">
          <div className="job-search-field">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5 21 21" /></svg>
            <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search roles as you type — AI, designer, finance…" />
          </div>
          <div className="job-search-field loc">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11Z" /><circle cx="12" cy="10" r="2.5" /></svg>
            <input value={loc} onChange={(e) => setLoc(e.target.value)} onKeyDown={onKey} placeholder="Emirate or city" />
          </div>
          <button className="btn btn-primary job-search-btn" onClick={submit}>Search</button>
        </div>
      </div>

      <div className="job-filters">
        <span className="filter-label">Posted</span>
        {[["today", "Today"], ["3days", "3 days"], ["week", "Week"], ["month", "Month"]].map(([val, label]) => (
          <button key={val} className={"filter-chip" + (datePosted === val ? " active" : "")} onClick={() => pickFreshness(val)}>{label}</button>
        ))}
      </div>

      <div className="job-filters">
        {["Remote", "On-site", "Hybrid"].map((m) => (
          <button key={m} className={"filter-chip" + (filters.mode === m ? " active" : "")} onClick={() => setF("mode", m)}>{m}</button>
        ))}
        {sources.length > 0 && <span className="filter-div" />}
        {sources.map(([name, color]) => (
          <button key={name} className={"filter-chip" + (filters.source === name ? " active" : "")} onClick={() => setF("source", name)}>
            <span className="src-dot" style={{ background: color }} />{name}
          </button>
        ))}
      </div>

      <div className="spread" style={{ marginTop: -4 }}>
        <span className="muted" style={{ fontSize: 13.5, fontWeight: 600 }}>
          {loading ? "Searching…" : `${jobs.length} ${jobs.length === 1 ? "job" : "jobs"} found`}
        </span>
        <span className="muted" style={{ fontSize: 13 }}>Sorted by · Most recent</span>
      </div>

      {status === "sample" && !loading && (
        <div className="banner banner-info" style={{ marginTop: -6 }}>Showing sample jobs. Set <code>RAPIDAPI_KEY</code> in your environment to pull live UAE listings.</div>
      )}
      {status === "error" && !loading && (
        <div className="banner banner-err" style={{ marginTop: -6, alignItems: "flex-start" }}>
          <div className="col" style={{ gap: 3 }}>
            <span>Couldn't reach the live feed — showing sample jobs.</span>
            {errMsg && <span style={{ fontWeight: 500, opacity: 0.85, fontSize: 12.5 }}>{errMsg}</span>}
          </div>
        </div>
      )}

      {loading ? (
        <div className="job-grid">{Array.from({ length: 6 }).map((_, i) => <JobCardSkeleton key={i} />)}</div>
      ) : status === "empty" || jobs.length === 0 ? (
        <div className="empty">
          {status === "empty"
            ? <>No live roles matched “{q || "your search"}”{loc ? ` in ${loc}` : ""}. Try a broader keyword or another emirate.</>
            : "No jobs match your filters. Try clearing one."}
        </div>
      ) : (
        <div className="job-grid">
          {jobs.map((j) => (
            <JobCard key={j.id} job={j} saved={saved.includes(j.id)} onSave={() => onToggleSave(j.id)} onApply={onApply} onOpen={() => setDetail(j)} />
          ))}
        </div>
      )}

      {!loading && status === "live" && cursor && (
        <div className="load-more-row">
          <button className="btn btn-ghost load-more" onClick={loadMore} disabled={moreLoading}>
            {moreLoading ? <><span className="spin" /> Loading…</> : "Load more jobs"}
          </button>
        </div>
      )}

      {detail && (
        <JobDetail job={detail} saved={saved.includes(detail.id)} onSave={() => onToggleSave(detail.id)} onApply={(j) => { setDetail(null); onApply(j); }} onClose={() => setDetail(null)} />
      )}
    </div>
  );
}

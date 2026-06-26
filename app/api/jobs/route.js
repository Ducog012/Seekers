import { json } from "../../../lib/auth";
import { cacheGet, cacheSet } from "../../../lib/redis";

/* ============================================================
   Seekers — Live jobs feed (JSearch / RapidAPI)
   GET /api/jobs?q=<keyword>&loc=<city>&date=<today|3days|week|month>

   Browsing is free (no password) — same as the rest of the
   "Find jobs" experience. We fetch from JSearch, map every job
   to the EXACT shape app/components/Jobs.js already renders, and
   cache each query in Redis for 30 min so we stay comfortably
   inside the RapidAPI free tier.

   No key configured  -> { configured:false, live:false, jobs:[] }
   Upstream error     -> { live:false, error, jobs:[] }
   Success            -> { live:true, jobs:[...], total }
   In every failure case Jobs.js falls back to its bundled sample
   list, so the screen never breaks.
   ============================================================ */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60; // headroom for multi-page JSearch fetches

const RAPID_HOST = "jsearch.p.rapidapi.com";
const CACHE_TTL = 1800; // 30 min

// Deterministic dark, Skyline-friendly logo background per company.
const PALETTE = [
  "#0B1437", "#005A9C", "#1B3A6B", "#0E7490", "#3730A3",
  "#155E5A", "#7C2D12", "#6D28D9", "#9D174D", "#0F766E",
];
function logoBgFor(name) {
  let h = 0;
  for (const ch of name || "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

// Known job boards -> brand chip color. Unknown publishers still render
// with their own name in a neutral slate.
const PUBLISHER_COLORS = {
  linkedin: "#0A66C2", indeed: "#2557A7", "bayt": "#1A7A4C",
  "bayt.com": "#1A7A4C", naukri: "#4A55A2", "naukrigulf": "#4A55A2",
  "naukri gulf": "#4A55A2", monster: "#6D28D9", "monster gulf": "#6D28D9",
  gulftalent: "#C2410C", glassdoor: "#0CAA41", ziprecruiter: "#1F7A3D",
  bebee: "#00A2A6", "talent.com": "#1E40AF", jooble: "#0F62FE",
  "dubizzle": "#E60000", "the big jobsite": "#475569",
};
function sourceOf(publisher) {
  const name = (publisher || "Job board").trim();
  const color = PUBLISHER_COLORS[name.toLowerCase()] || "#475569";
  return { name, color };
}

const TYPE_MAP = {
  FULLTIME: "Full-time", PARTTIME: "Part-time",
  CONTRACTOR: "Contract", INTERN: "Internship",
};

function salaryLabelFor(j) {
  const min = j.job_min_salary, max = j.job_max_salary;
  if (!min && !max) return null;
  const cur = (j.job_salary_currency || "").trim();
  const per = (j.job_salary_period || "MONTH").toUpperCase();
  const toMonthly = (v) =>
    per === "YEAR" ? v / 12 :
    per === "WEEK" ? v * 4.33 :
    per === "HOUR" ? v * 173 : v;
  const fmt = (v) => {
    const m = Math.round(toMonthly(v));
    return m >= 1000 ? Math.round(m / 1000) + "k" : String(m);
  };
  const sym = cur ? cur + " " : "";
  if (min && max) return `${sym}${fmt(min)}–${fmt(max)}/mo`;
  return `${sym}${fmt(min || max)}/mo`;
}

// ---- Tier 1 "smart recipient": pull a real application email out of the job
// description when the employer put one there. We score candidates so we surface
// the apply inbox (careers@/jobs@/hr@ + the employer's own domain) and skip the
// no-reply / legal / privacy / accommodation noise common in long JDs.
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const EMAIL_DENY_LOCAL = /(no[-.]?reply|donotreply|do[-.]?not[-.]?reply|accommodation|privacy|legal|gdpr|dpo|compliance|unsubscribe|abuse|webmaster|postmaster|newsletter|marketing|press|invoice|billing)/i;
const EMAIL_DENY_DOMAIN = /(example\.|sentry\.|schema\.org|w3\.org|wixpress|godaddy|domain\.com|email\.com|yourcompany)/i;
const EMAIL_GOOD_LOCAL = /(career|jobs?|recruit|talent|hiring|hire|\bhr\b|apply|application|cv|resume|join|work|people|hello)/i;

// Flag UAE-Nationals-only / Emiratisation roles so expat users can tell at a
// glance which listings they can't actually apply to.
const LOCALS_ONLY_RE = /(uae national|emirati[s]? only|emirati nationals|emiratization|emiratisation|nationals only|for uae nationals|gcc nationals only|tamheer)/i;

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); }
  catch { return ""; }
}

function extractApplyEmail(desc, website) {
  if (!desc) return null;
  const found = String(desc).match(EMAIL_RE);
  if (!found) return null;
  const site = domainOf(website);
  const seen = new Set();
  let best = null, bestScore = 1; // require score > 1 to surface anything
  for (const raw of found) {
    const email = raw.toLowerCase().replace(/[).,;:]+$/, "");
    if (seen.has(email)) continue;
    seen.add(email);
    const at = email.indexOf("@");
    const local = email.slice(0, at);
    const domain = email.slice(at + 1);
    if (!domain) continue;
    if (EMAIL_DENY_LOCAL.test(local)) continue;
    if (EMAIL_DENY_DOMAIN.test(domain)) continue;
    let score = 1;
    if (EMAIL_GOOD_LOCAL.test(local)) score += 3;
    if (site && (domain === site || domain.endsWith("." + site))) score += 2;
    if (score > bestScore) { bestScore = score; best = email; }
  }
  return best;
}

function mapJob(j) {
  const company = j.employer_name || "Company";
  const src = sourceOf(j.job_publisher);
  const ts = j.job_posted_at_timestamp;
  const postedDays = ts
    ? Math.max(0, Math.round(Date.now() / 1000 - ts) / 86400 | 0)
    : null;
  const quals = (j.job_highlights && j.job_highlights.Qualifications) || [];
  const skills = Array.isArray(j.job_required_skills) ? j.job_required_skills : [];
  const desc = (j.job_description || "").replace(/\s+/g, " ").trim();
  // v5 renamed job_apply_options -> apply_options (keep both for safety).
  const applyOpts = Array.isArray(j.apply_options || j.job_apply_options) ? (j.apply_options || j.job_apply_options) : [];
  // Prefer a direct/company apply link, then any option, then the flat field,
  // and finally a Google-jobs search as a last resort so the link never 404s
  // into nothing. Direct links (is_direct) tend to be the most reliable.
  const directOpt = applyOpts.find((o) => o && o.is_direct && o.apply_link);
  const applyLink =
    (directOpt && directOpt.apply_link) ||
    (applyOpts[0] && applyOpts[0].apply_link) ||
    j.job_apply_link ||
    j.job_google_link ||
    "";
  // Extra fallbacks the detail view can offer if the main link is dead.
  const applyOptions = applyOpts
    .filter((o) => o && o.apply_link)
    .slice(0, 4)
    .map((o) => ({ label: o.publisher || "Apply", link: o.apply_link }));
  const googleLink = j.job_google_link || "";
  // v5 gives a clean employment-type enum array + a human salary string.
  const typeEnum = (Array.isArray(j.job_employment_types) && j.job_employment_types[0]) || (j.job_employment_type || "");
  const salaryLabel = (j.job_salary_string && String(j.job_salary_string).trim()) || salaryLabelFor(j);
  // Tier 1 smart recipient: an application email written into the listing.
  const listingEmail = extractApplyEmail(j.job_description, j.employer_website);
  const localsOnly = LOCALS_ONLY_RE.test(j.job_description || "") || LOCALS_ONLY_RE.test(j.job_title || "");
  return {
    id: j.job_id || (company + Math.random().toString(36).slice(2)),
    title: j.job_title || "Role",
    company,
    logoBg: logoBgFor(company),
    coInitial: (company[0] || "•").toLowerCase(),
    logoUrl: j.employer_logo || "",
    city: j.job_city || j.job_state || j.job_country || "UAE",
    mode: j.job_is_remote ? "Remote" : "On-site",
    type: TYPE_MAP[String(typeEnum).toUpperCase().replace(/[^A-Z]/g, "")] || (typeEnum ? String(typeEnum) : "Full-time"),
    salaryMin: null,
    salaryMax: null,
    salaryLabel,
    source: src.name.toLowerCase().replace(/[^a-z]/g, ""),
    sourceName: src.name,
    sourceColor: src.color,
    postedDays: postedDays,
    tags: (skills.length ? skills : quals).slice(0, 5).map((t) => String(t).slice(0, 28)),
    applicants: null,
    // Aggregated feeds rarely expose a recruiter address, but some employers
    // write an apply inbox into the description — surface it for one-click apply,
    // tagged so the user confirms before sending. Otherwise the flow degrades to
    // "draft with empty recipient" + a link to the original posting.
    contactName: "",
    contactRole: `${company} · via ${src.name}`,
    contactEmail: listingEmail || "",
    contactSource: listingEmail ? "listing" : "",
    applyLink,
    applyOptions,
    googleLink,
    localsOnly,
    desc: desc.length > 900 ? desc.slice(0, 900).trim() + "…" : desc,
    reqs: quals.slice(0, 6).map((r) => String(r).slice(0, 220)),
  };
}

export async function GET(req) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim();
  const loc = (url.searchParams.get("loc") || "").trim();
  // Freshness window. JSearch accepts: all | today | 3days | week | month.
  const ALLOWED_DATE = new Set(["all", "today", "3days", "week", "month"]);
  let datePosted = (url.searchParams.get("date") || "week").trim();
  if (!ALLOWED_DATE.has(datePosted)) datePosted = "week";
  // Cursor for "Load more": when present we fetch the NEXT batch (fewer pages,
  // for a snappy click) and append client-side.
  const cursor = (url.searchParams.get("cursor") || "").trim();

  const key = (process.env.RAPIDAPI_KEY || process.env.JSEARCH_API_KEY || "").trim();
  if (!key) {
    return json({ configured: false, live: false, jobs: [] });
  }

  // Build a single natural-language query. JSearch ranks best with a plain
  // string + a country code rather than many params.
  const query = [q || "jobs", loc ? "in " + loc : "in UAE"].join(" ");
  const cacheKey = `tempo:jobs:${query.toLowerCase()}:${datePosted}:${cursor ? cursor.slice(0, 24) : "p0"}`;
  // A separate, long-lived copy of the last good result for this query, used as
  // a fallback when the upstream is slow or flaky so we show recent live jobs
  // instead of dropping all the way back to the bundled sample list.
  const staleKey = `tempo:jobs:last:${query.toLowerCase()}:${datePosted}`;

  const cached = await cacheGet(cacheKey);
  if (cached && Array.isArray(cached.jobs)) {
    return json({ ...cached, cached: true });
  }

  // JSearch v5's search endpoint is "/search-v2" (confirmed from the RapidAPI
  // console cURL). Overridable via env in case the version changes again.
  const path = (process.env.JSEARCH_SEARCH_PATH || "/search-v2").trim();
  const api = new URL(`https://${RAPID_HOST}${path}`);
  api.searchParams.set("query", query);
  api.searchParams.set("country", "ae");
  // ~10 jobs per page. Tunable via JOBS_PAGES (default 3 ≈ 30 jobs). The upstream
  // fetches pages sequentially and gets slow/unreliable past ~3 pages, so keep
  // the initial load small and use "Load more" (cursor) to expand. Each page is
  // one request against the JSearch quota.
  // "Load more" requests fetch a small batch (2 pages) for a fast, reliable click.
  const pages = cursor
    ? 2
    : Math.min(4, Math.max(1, parseInt(process.env.JOBS_PAGES || "3", 10) || 3));
  api.searchParams.set("num_pages", String(pages));
  api.searchParams.set("date_posted", datePosted);
  if (cursor) api.searchParams.set("cursor", cursor);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch(api.toString(), {
      headers: { "X-RapidAPI-Key": key, "X-RapidAPI-Host": RAPID_HOST },
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!r.ok) {
      const stale = await cacheGet(staleKey);
      if (stale && Array.isArray(stale.jobs) && stale.jobs.length) {
        return json({ ...stale, stale: true });
      }
      const body = await r.text().catch(() => "");
      return json({ live: false, jobs: [], error: `Feed returned ${r.status}`, detail: body.slice(0, 240), requested: `${path}` }, 200);
    }
    const data = await r.json();
    // v5: data.data = { jobs: [...], cursor }. v4: data.data = [...]. Support both.
    const arr = Array.isArray(data?.data?.jobs)
      ? data.data.jobs
      : (Array.isArray(data?.data) ? data.data : []);
    const nextCursor = (data?.data?.cursor || data?.cursor || "") || "";
    // Newest first so fresh postings surface at the top (nulls sink to the end).
    arr.sort((a, b) => (b.job_posted_at_timestamp || 0) - (a.job_posted_at_timestamp || 0));
    const jobs = arr.map(mapJob);
    // Prioritize roles open to everyone: Nationals-only listings sink to the
    // bottom (stable sort preserves the newest-first order within each group).
    jobs.sort((a, b) => (a.localsOnly ? 1 : 0) - (b.localsOnly ? 1 : 0));
    const payload = { live: true, jobs, total: jobs.length, query, date: datePosted, cursor: nextCursor };
    if (jobs.length) {
      await cacheSet(cacheKey, payload, CACHE_TTL);
      if (!cursor) await cacheSet(staleKey, payload, 86400); // keep last-good (first page) for 24h
    }
    return json(payload);
  } catch (e) {
    clearTimeout(timer);
    // Slow/flaky upstream: serve the last good live result if we have one.
    const stale = await cacheGet(staleKey);
    if (stale && Array.isArray(stale.jobs) && stale.jobs.length) {
      return json({ ...stale, stale: true });
    }
    const aborted = e && e.name === "AbortError";
    return json({ live: false, jobs: [], error: aborted ? "Feed timed out" : "Feed unavailable" }, 200);
  }
}

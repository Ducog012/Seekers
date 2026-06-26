# Seekers — UAE job search, apply by email, track everything

**Seekers** aggregates live job listings from across the UAE's major boards into one
fast, Indeed-style interface, lets you **apply by email in one click** (with your CV
auto-attached and an AI-drafted cover note), then **tracks every application** and helps
you **schedule follow-ups** — all from a single dashboard. Bilingual (English / Arabic
RTL). Built for people already in the UAE who are switching jobs.

> Seekers began as **Tempo**, a Gmail-based email scheduler, and grew a full job-search
> product around that sending/tracking engine.

🔗 **Live demo:** _add your Vercel URL here_

---

## Highlights

- **Live job feed** — real UAE listings via the JSearch API, newest-first, with an
  as-you-type search (debounced + server-cached to respect API quotas) and a freshness
  filter (Today / 3 days / Week / Month).
- **Apply by email** — prefills a cover note, auto-attaches your uploaded CV, and creates
  a tracked application card. Sends from **your own Gmail** via OAuth — no middle-man.
- **AI draft assistant** — generates tailored cover notes and polite follow-ups from the
  job description and your application context (Google Gemini free tier, with a template
  fallback so it always works).
- **Smart recipient** — extracts a real application email from a listing's description
  when present, and scores candidates so it surfaces the apply inbox, not legal/no-reply
  noise.
- **Applications tracker** — pipeline stages (Applied → Replied → Interview → Offer →
  Rejected) with follow-ups-due surfacing.
- **Reply detection** — reads only the threads of mail you sent to know who replied.
- **Multi-recipient scheduling** — one time for all, staggered, or per-recipient, with
  `{{name}}` personalization.
- **Thoughtful states** — loading skeletons, graceful API fallbacks, a "last good
  results" cache, signed-out value-selling gates, dark mode, and full Arabic RTL.

---

## Tech stack

| Layer | Choice |
|---|---|
| Framework | **Next.js** (App Router) + React |
| Hosting | **Vercel** (serverless functions + cron) |
| Storage | **Upstash Redis** (metadata) · **Vercel Blob** (CV / attachments) |
| Auth | **Google OAuth 2.0** + a password gate |
| Email | **Gmail API** (send + read-only reply detection) |
| Live jobs | **JSearch API** (RapidAPI) — cursor pagination, Redis-cached |
| AI drafts | **Google Gemini** API (Claude-compatible fallback wired in) |
| Styling | Hand-written CSS · Plus Jakarta Sans (Latin) · Cairo (Arabic) |

No CSS framework, no component library — the UI is built from scratch.

---

## Architecture notes

- **Browse free, sign in to act** — job search and detail are open to everyone; the data
  screens (dashboard, queue, applications) gate behind Gmail sign-in.
- **Quota discipline** — every external API call is cached in Redis (jobs 30 min, with a
  24h last-good fallback) so the app stays inside free-tier limits and degrades to recent
  data instead of erroring when an upstream is slow.
- **Honest data** — aggregated feeds give an *apply link*, not always a recruiter email,
  so the UI is explicit about where a contact came from ("verified" vs "from listing" vs
  "we'll draft it for you to address") and never auto-sends to a guessed address.
- **Serverless sending** — a cron pinger hits `/api/cron` to send scheduled mail even when
  no one's on the page.

## Project map

```
app/
  page.js               Dashboard shell — auth gate, compose, lists, profile
  components/
    Jobs.js             Live job search + detail + apply
    Applications.js     Pipeline tracker
    Calendar.js         Scheduled-mail calendar
  api/
    jobs/               Live job feed (JSearch + mapper + cache + pagination)
    draft/              AI draft assistant (Gemini, template fallback)
    profile/            Profile + CV (Blob upload, Redis metadata)
    applications/       Tracked applications CRUD
    auth/               Google OAuth (connect / callback / status / disconnect)
    emails/             Schedule + manage outbound mail
    cron/               The sender — runs on a schedule
  icon.svg              Compass favicon
lib/
  google.js  redis.js  auth.js  files.js
.env.example            Every environment variable, documented
```

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in your keys (all documented inside)
npm run dev                  # http://localhost:3000
```

See `SETUP-GUIDE.md` for the full click-by-click (Google OAuth, Upstash, Blob, RapidAPI,
Gemini). Every key is optional-with-a-fallback except Google/Redis: no jobs key shows a
sample list; no Gemini key uses templates.

## Environment variables

All documented in **`.env.example`**. Summary:

- **Google OAuth** — `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- **Upstash Redis** — `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- **Vercel Blob** — `BLOB_READ_WRITE_TOKEN`
- **App security** — `APP_PASSWORD`, `CRON_SECRET`
- **Live jobs** — `RAPIDAPI_KEY` _(optional — sample list without it)_
- **AI drafts** — `GEMINI_API_KEY` _(optional — templates without it)_

---

## How this was built

I built Seekers with **AI assistance throughout** — I used an AI design/engineering tool
to scaffold and write the code across the whole project. My role was directing it: the
product concept, the UAE-job-seeker focus, the feature and UX decisions, the brand
direction, and every round of iteration, debugging, and testing against the live
deployment. I'm stating this plainly because being transparent about tooling matters —
and because steering AI to ship a real, deployed, end-to-end product is itself the skill
on display here.

---

_Built as a portfolio project. The send path uses your own Gmail and your own Google
credentials — there is no server in the middle that can read your mail._

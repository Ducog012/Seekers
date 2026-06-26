import { Redis } from "@upstash/redis";

// Lazily construct the client so importing this module never throws at build
// time (e.g. before env vars are set). Works with either the Upstash Vercel
// integration names (UPSTASH_REDIS_REST_*) or legacy Vercel KV names.
let _redis = null;
function client() {
  if (_redis) return _redis;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    const e = new Error(
      "Redis not configured — set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN."
    );
    e.code = "REDIS_UNCONFIGURED";
    throw e;
  }
  _redis = new Redis({ url, token });
  return _redis;
}

// True once the Upstash env vars exist. Lets read paths degrade gracefully
// (empty dashboard) instead of throwing a 500 before the DB is set up.
export function redisConfigured() {
  return !!(
    (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) &&
    (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)
  );
}

// ---- Generic TTL cache (used by the live-jobs feed to stay under the
// RapidAPI free-tier quota). Degrades to a no-op when Redis isn't set up. ----
export async function cacheGet(key) {
  if (!redisConfigured()) return null;
  try {
    return (await client().get(key)) ?? null;
  } catch {
    return null;
  }
}
export async function cacheSet(key, value, ttlSeconds = 1800) {
  if (!redisConfigured()) return;
  try {
    await client().set(key, value, { ex: ttlSeconds });
  } catch {
    /* best effort — caching is an optimization, never block on it */
  }
}

const ACCOUNT_KEY = "tempo:account";
const EMAILS_KEY = "tempo:emails";
const TEMPLATES_KEY = "tempo:templates";
const TEMPLATES_SEEDED_KEY = "tempo:templates_seeded";
const FILES_KEY = "tempo:files";
const CONTACTS_KEY = "tempo:contacts";

// Ready-made starter templates, seeded once so a new user has a library to
// choose from. {{name}} is auto-personalized per recipient at send time; other
// {{placeholders}} are yours to fill in after loading a template.
const DEFAULT_TEMPLATES = [
  {
    name: "Job Application",
    accent: "#6366f1",
    subject: "Application — {{role}} @ {{company}}",
    body: "Hi {{company}} team,\n\nI'm reaching out to apply for the {{role}} role. With [X years] in [field], I've [a specific, relevant win]. I'd love to bring that to {{company}}.\n\nMy resume is attached — happy to share more anytime.\n\nBest,\n[Your name]",
  },
  {
    name: "Follow-up",
    accent: "#0ea5e9",
    subject: "Following up — {{role}} role",
    body: "Hi {{name}},\n\nJust following up on my application from {{when}} for the {{role}} role. I'm still very interested and would welcome the chance to talk.\n\nIs there anything else you need from me?\n\nThanks,\n[Your name]",
  },
  {
    name: "Thank-you",
    accent: "#10b981",
    subject: "Thank you — great speaking today",
    body: "Hi {{name}},\n\nThank you for taking the time to meet today. I really enjoyed learning about [topic] and am even more excited about the opportunity.\n\nPlease let me know if there's anything else I can provide.\n\nBest,\n[Your name]",
  },
  {
    name: "Networking",
    accent: "#f59e0b",
    subject: "Coffee chat? — {{referral}}",
    body: "Hi {{name}},\n\n{{referral}} suggested I reach out. I'd love to learn about your work in [area] and hear how you got into it. Would you be open to a quick 15-minute call in the next week or two?\n\nThanks so much,\n[Your name]",
  },
  {
    name: "Outreach",
    accent: "#ec4899",
    subject: "Quick idea for {{company}}",
    body: "Hi {{name}},\n\nI've been following {{company}}'s work on [thing] and had an idea that might help with [goal]. I put together [brief value].\n\nWorth a short conversation? Happy to send details.\n\nCheers,\n[Your name]",
  },
  {
    name: "Broadcast",
    accent: "#8b5cf6",
    subject: "An update from [you]",
    body: "Hi {{name}},\n\nWanted to share a quick update: [news].\n\n[One or two sentences of detail.]\n\nThanks for reading,\n[Your name]",
  },
];

// ---- Connected Google account (single user) ----
export async function getAccount() {
  if (!redisConfigured()) return null;
  return (await client().get(ACCOUNT_KEY)) || null;
}
export async function setAccount(account) {
  await client().set(ACCOUNT_KEY, account);
}
export async function clearAccount() {
  await client().del(ACCOUNT_KEY);
}

// ---- User profile (single object: name, phone, CV file metadata) ----
const PROFILE_KEY = "tempo:profile";
export async function getProfile() {
  if (!redisConfigured()) return null;
  return (await client().get(PROFILE_KEY)) || null;
}
export async function setProfile(p) {
  await client().set(PROFILE_KEY, p);
}

// ---- Scheduled / sent emails (hash keyed by id) ----
export async function listEmails() {
  if (!redisConfigured()) return [];
  const map = (await client().hgetall(EMAILS_KEY)) || {};
  return Object.values(map).sort((a, b) => {
    const ta = a.sendAt ? Date.parse(a.sendAt) : Infinity;
    const tb = b.sendAt ? Date.parse(b.sendAt) : Infinity;
    return ta - tb;
  });
}
export async function getEmail(id) {
  if (!redisConfigured()) return null;
  return (await client().hget(EMAILS_KEY, id)) || null;
}
export async function putEmail(email) {
  await client().hset(EMAILS_KEY, { [email.id]: email });
}
export async function putEmails(emails) {
  const obj = {};
  for (const e of emails) obj[e.id] = e;
  await client().hset(EMAILS_KEY, obj);
}
export async function deleteEmail(id) {
  await client().hdel(EMAILS_KEY, id);
}

// ---- Reusable templates (hash keyed by id) ----

// Seeds the starter library once (guarded by a flag so deletions stick).
async function seedTemplatesOnce() {
  if (!redisConfigured()) return;
  const already = await client().get(TEMPLATES_SEEDED_KEY);
  if (already) return;
  const now = Date.now();
  const obj = {};
  DEFAULT_TEMPLATES.forEach((t, i) => {
    const id = "t_seed_" + i;
    obj[id] = {
      id,
      name: t.name,
      subject: t.subject,
      body: t.body,
      accent: t.accent,
      used: 0,
      starter: true,
      createdAt: new Date(now - (DEFAULT_TEMPLATES.length - i) * 1000).toISOString(),
    };
  });
  await client().hset(TEMPLATES_KEY, obj);
  await client().set(TEMPLATES_SEEDED_KEY, true);
}

export async function listTemplates() {
  if (!redisConfigured()) return [];
  await seedTemplatesOnce();
  const map = (await client().hgetall(TEMPLATES_KEY)) || {};
  return Object.values(map).sort(
    (a, b) =>
      (b.used || 0) - (a.used || 0) ||
      Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0)
  );
}
export async function getTemplate(id) {
  if (!redisConfigured()) return null;
  return (await client().hget(TEMPLATES_KEY, id)) || null;
}
export async function putTemplate(tpl) {
  await client().hset(TEMPLATES_KEY, { [tpl.id]: tpl });
}
export async function bumpTemplateUsed(id) {
  const t = await getTemplate(id);
  if (!t) return null;
  t.used = (t.used || 0) + 1;
  await client().hset(TEMPLATES_KEY, { [id]: t });
  return t;
}
export async function deleteTemplate(id) {
  await client().hdel(TEMPLATES_KEY, id);
}

// ---- Saved files / “My files” library (hash keyed by id) ----
// Each entry: { id, name, size, contentType, url, pathname, used, createdAt }.
// The actual bytes live in Vercel Blob; we only store metadata here.
export async function listFiles() {
  if (!redisConfigured()) return [];
  const map = (await client().hgetall(FILES_KEY)) || {};
  return Object.values(map).sort(
    (a, b) =>
      (b.used || 0) - (a.used || 0) ||
      Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0)
  );
}
export async function getFile(id) {
  if (!redisConfigured()) return null;
  return (await client().hget(FILES_KEY, id)) || null;
}
export async function putFile(file) {
  await client().hset(FILES_KEY, { [file.id]: file });
}
export async function bumpFileUsed(id) {
  const f = await getFile(id);
  if (!f) return null;
  f.used = (f.used || 0) + 1;
  await client().hset(FILES_KEY, { [id]: f });
  return f;
}
export async function deleteFile(id) {
  await client().hdel(FILES_KEY, id);
}

// ---- Contacts / address book (hash keyed by id) ----
// Each entry: { id, email, name, company, createdAt }.
export async function listContacts() {
  if (!redisConfigured()) return [];
  const map = (await client().hgetall(CONTACTS_KEY)) || {};
  return Object.values(map).sort((a, b) =>
    (a.name || a.email || "").localeCompare(b.name || b.email || "")
  );
}
export async function getContact(id) {
  if (!redisConfigured()) return null;
  return (await client().hget(CONTACTS_KEY, id)) || null;
}
export async function putContact(c) {
  await client().hset(CONTACTS_KEY, { [c.id]: c });
}
export async function deleteContact(id) {
  await client().hdel(CONTACTS_KEY, id);
}

// ---- Calendar notes / manual events (hash keyed by id) ----
// Personal all-day notes the user drops on the calendar (no email is sent).
// Each entry: { id, title, date ("YYYY-MM-DD"), createdAt }.
const EVENTS_KEY = "tempo:events";
export async function listEvents() {
  if (!redisConfigured()) return [];
  const map = (await client().hgetall(EVENTS_KEY)) || {};
  return Object.values(map).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
}
export async function getEvent(id) {
  if (!redisConfigured()) return null;
  return (await client().hget(EVENTS_KEY, id)) || null;
}
export async function putEvent(ev) {
  await client().hset(EVENTS_KEY, { [ev.id]: ev });
}
export async function deleteEvent(id) {
  await client().hdel(EVENTS_KEY, id);
}

// ---- Job applications / outreach tracker (hash keyed by id) ----
// Each entry: { id, company, role, source, link, notes, status, nextFollowUpAt,
// emailId, threadId, createdAt, updatedAt }. status is one of
// applied | replied | interview | offer | rejected.
const APPLICATIONS_KEY = "tempo:applications";
export async function listApplications() {
  if (!redisConfigured()) return [];
  const map = (await client().hgetall(APPLICATIONS_KEY)) || {};
  return Object.values(map).sort(
    (a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0)
  );
}
export async function getApplication(id) {
  if (!redisConfigured()) return null;
  return (await client().hget(APPLICATIONS_KEY, id)) || null;
}
export async function putApplication(app) {
  await client().hset(APPLICATIONS_KEY, { [app.id]: app });
}
export async function deleteApplication(id) {
  await client().hdel(APPLICATIONS_KEY, id);
}
// Find the application linked to a given sent email / thread (for automation).
export async function findApplicationByEmail({ emailId, threadId }) {
  if (!redisConfigured()) return null;
  const map = (await client().hgetall(APPLICATIONS_KEY)) || {};
  return (
    Object.values(map).find(
      (a) => (emailId && a.emailId === emailId) || (threadId && a.threadId === threadId)
    ) || null
  );
}

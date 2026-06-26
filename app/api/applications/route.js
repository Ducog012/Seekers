import { passwordOk, unauthorized, json } from "../../../lib/auth";
import { listApplications, putApplication } from "../../../lib/redis";

const STAGES = ["applied", "replied", "interview", "offer", "rejected"];

// Default next-follow-up = a couple of days out, so fresh applications surface
// in the "due" list automatically (open stages only).
function defaultFollowUp(status) {
  if (status === "offer" || status === "rejected") return null;
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return d.toISOString().slice(0, 10);
}

// GET /api/applications — list the tracker.
export async function GET(req) {
  if (!passwordOk(req)) return unauthorized();
  return json({ applications: await listApplications() });
}

// POST /api/applications — add one. Body: { company (required), role, source,
// link, notes, status, nextFollowUpAt, emailId, threadId }
export async function POST(req) {
  if (!passwordOk(req)) return unauthorized();
  const d = await req.json();
  const company = (d.company || "").trim();
  if (!company) return json({ error: "Company is required" }, 400);
  const status = STAGES.includes(d.status) ? d.status : "applied";
  const now = new Date().toISOString();
  const app = {
    id: "app_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
    company,
    role: (d.role || "").trim(),
    source: (d.source || "").trim(),
    link: (d.link || "").trim(),
    notes: (d.notes || "").trim(),
    status,
    nextFollowUpAt: d.nextFollowUpAt !== undefined ? d.nextFollowUpAt : defaultFollowUp(status),
    emailId: d.emailId || null,
    threadId: d.threadId || null,
    createdAt: now,
    updatedAt: now,
  };
  await putApplication(app);
  return json({ ok: true, application: app });
}

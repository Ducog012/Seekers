import { passwordOk, unauthorized, json } from "../../../lib/auth";
import { listEvents, putEvent } from "../../../lib/redis";

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");

// GET /api/events — list manual calendar notes.
export async function GET(req) {
  if (!passwordOk(req)) return unauthorized();
  return json({ events: await listEvents() });
}

// POST /api/events — add a note. Body: { title (required), date "YYYY-MM-DD" }
export async function POST(req) {
  if (!passwordOk(req)) return unauthorized();
  const d = await req.json();
  const title = (d.title || "").trim();
  if (!title) return json({ error: "A title is required" }, 400);
  if (!isDate(d.date)) return json({ error: "A valid date is required" }, 400);
  const event = {
    id: "ev_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
    title,
    date: d.date,
    createdAt: new Date().toISOString(),
  };
  await putEvent(event);
  return json({ ok: true, event });
}

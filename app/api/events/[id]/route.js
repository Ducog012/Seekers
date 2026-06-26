import { passwordOk, unauthorized, json } from "../../../../lib/auth";
import { getEvent, putEvent, deleteEvent } from "../../../../lib/redis";

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");

// PATCH /api/events/:id — edit a note. Body may include title, date.
export async function PATCH(req, { params }) {
  if (!passwordOk(req)) return unauthorized();
  const ev = await getEvent(params.id);
  if (!ev) return json({ error: "Not found" }, 404);
  const d = await req.json();
  if (d.title !== undefined) {
    const t = (d.title || "").trim();
    if (!t) return json({ error: "A title is required" }, 400);
    ev.title = t;
  }
  if (d.date !== undefined) {
    if (!isDate(d.date)) return json({ error: "A valid date is required" }, 400);
    ev.date = d.date;
  }
  await putEvent(ev);
  return json({ ok: true, event: ev });
}

// DELETE /api/events/:id
export async function DELETE(req, { params }) {
  if (!passwordOk(req)) return unauthorized();
  await deleteEvent(params.id);
  return json({ ok: true });
}

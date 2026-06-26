import { passwordOk, unauthorized, json } from "../../../../lib/auth";
import { getApplication, putApplication, deleteApplication } from "../../../../lib/redis";

const STAGES = ["applied", "replied", "interview", "offer", "rejected"];

// PATCH /api/applications/:id — edit any field.
export async function PATCH(req, { params }) {
  if (!passwordOk(req)) return unauthorized();
  const app = await getApplication(params.id);
  if (!app) return json({ error: "Not found" }, 404);
  const d = await req.json();
  if (d.company !== undefined) {
    const c = (d.company || "").trim();
    if (!c) return json({ error: "Company is required" }, 400);
    app.company = c;
  }
  if (d.role !== undefined) app.role = (d.role || "").trim();
  if (d.source !== undefined) app.source = (d.source || "").trim();
  if (d.link !== undefined) app.link = (d.link || "").trim();
  if (d.notes !== undefined) app.notes = (d.notes || "").trim();
  if (d.status !== undefined && STAGES.includes(d.status)) app.status = d.status;
  if (d.nextFollowUpAt !== undefined) app.nextFollowUpAt = d.nextFollowUpAt || null;
  if (d.emailId !== undefined) app.emailId = d.emailId || null;
  if (d.threadId !== undefined) app.threadId = d.threadId || null;
  app.updatedAt = new Date().toISOString();
  await putApplication(app);
  return json({ ok: true, application: app });
}

// DELETE /api/applications/:id
export async function DELETE(req, { params }) {
  if (!passwordOk(req)) return unauthorized();
  await deleteApplication(params.id);
  return json({ ok: true });
}

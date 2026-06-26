import { passwordOk, unauthorized, json } from "../../../../lib/auth";
import { getContact, putContact, deleteContact } from "../../../../lib/redis";

// PATCH /api/contacts/:id — edit. Body may include email, name, company.
export async function PATCH(req, { params }) {
  if (!passwordOk(req)) return unauthorized();
  const c = await getContact(params.id);
  if (!c) return json({ error: "Not found" }, 404);
  const d = await req.json();
  if (d.email !== undefined) {
    const e = (d.email || "").trim();
    if (!/\S+@\S+\.\S+/.test(e)) return json({ error: "A valid email is required" }, 400);
    c.email = e;
  }
  if (d.name !== undefined) c.name = (d.name || "").trim();
  if (d.company !== undefined) c.company = (d.company || "").trim();
  await putContact(c);
  return json({ ok: true, contact: c });
}

// DELETE /api/contacts/:id
export async function DELETE(req, { params }) {
  if (!passwordOk(req)) return unauthorized();
  await deleteContact(params.id);
  return json({ ok: true });
}

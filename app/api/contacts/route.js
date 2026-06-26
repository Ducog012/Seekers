import { passwordOk, unauthorized, json } from "../../../lib/auth";
import { listContacts, putContact } from "../../../lib/redis";

// GET /api/contacts — list the address book (sorted by name/email).
export async function GET(req) {
  if (!passwordOk(req)) return unauthorized();
  return json({ contacts: await listContacts() });
}

// POST /api/contacts — add a contact. Body: { email (required), name?, company? }
export async function POST(req) {
  if (!passwordOk(req)) return unauthorized();
  const d = await req.json();
  const email = (d.email || "").trim();
  if (!/\S+@\S+\.\S+/.test(email)) return json({ error: "A valid email is required" }, 400);
  const contact = {
    id: "c_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
    email,
    name: (d.name || "").trim(),
    company: (d.company || "").trim(),
    createdAt: new Date().toISOString(),
  };
  await putContact(contact);
  return json({ ok: true, contact });
}

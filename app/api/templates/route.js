import { passwordOk, unauthorized, json } from "../../../lib/auth";
import { listTemplates, putTemplate } from "../../../lib/redis";

// GET /api/templates — list saved templates (newest first)
export async function GET(req) {
  if (!passwordOk(req)) return unauthorized();
  const templates = await listTemplates();
  return json({ templates });
}

// POST /api/templates — save a new template.
// Body: { name, subject, body }
export async function POST(req) {
  if (!passwordOk(req)) return unauthorized();

  const data = await req.json();
  const name = (data.name || "").trim();
  const subject = (data.subject || "").trim();
  const bodyText = (data.body || "").trim();

  if (!name || (!subject && !bodyText)) {
    return json({ error: "Template needs a name and some content" }, 400);
  }

  const tpl = {
    id: "t_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
    name,
    subject,
    body: bodyText,
    accent: "#14b8a6",
    used: 0,
    createdAt: new Date().toISOString(),
  };
  await putTemplate(tpl);
  return json({ ok: true, template: tpl });
}

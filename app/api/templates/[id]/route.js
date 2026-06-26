import { passwordOk, unauthorized, json } from "../../../../lib/auth";
import { deleteTemplate, bumpTemplateUsed } from "../../../../lib/redis";

// PATCH /api/templates/:id — record a use (increments the "Used N×" counter)
export async function PATCH(req, { params }) {
  if (!passwordOk(req)) return unauthorized();
  const template = await bumpTemplateUsed(params.id);
  return json({ ok: true, template });
}

// DELETE /api/templates/:id — remove a template
export async function DELETE(req, { params }) {
  if (!passwordOk(req)) return unauthorized();
  await deleteTemplate(params.id);
  return json({ ok: true });
}

import { passwordOk, unauthorized, json } from "../../../../lib/auth";
import { getFile, deleteFile } from "../../../../lib/redis";
import { del } from "@vercel/blob";

// DELETE /api/files/:id — remove a saved file from the library and delete its
// underlying Blob. (Emails already scheduled keep their own copy reference.)
export async function DELETE(req, { params }) {
  if (!passwordOk(req)) return unauthorized();
  const f = await getFile(params.id);
  if (f && f.url) {
    try { await del(f.url); } catch { /* blob may already be gone */ }
  }
  await deleteFile(params.id);
  return json({ ok: true });
}

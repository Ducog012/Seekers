import { passwordOk, unauthorized, json } from "../../../lib/auth";
import { listFiles, putFile } from "../../../lib/redis";

// GET /api/files — list the saved "My files" library.
export async function GET(req) {
  if (!passwordOk(req)) return unauthorized();
  return json({ files: await listFiles() });
}

// POST /api/files — register an already-uploaded Blob in the library.
// Body: { url, name, size, contentType, pathname }
export async function POST(req) {
  if (!passwordOk(req)) return unauthorized();
  const d = await req.json();
  if (!d.url || !d.name) return json({ error: "url and name are required" }, 400);
  const file = {
    id: "f_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
    name: d.name,
    size: d.size || 0,
    contentType: d.contentType || null,
    url: d.url,
    pathname: d.pathname || null,
    used: 0,
    createdAt: new Date().toISOString(),
  };
  await putFile(file);
  return json({ ok: true, file });
}

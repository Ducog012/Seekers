import { passwordOk, unauthorized, json } from "../../../lib/auth";
import { getProfile, setProfile } from "../../../lib/redis";

// GET /api/profile — fetch the saved profile (name, phone, CV metadata).
export async function GET(req) {
  if (!passwordOk(req)) return unauthorized();
  return json({ profile: (await getProfile()) || {} });
}

// PUT /api/profile — save it. Body: { name, phone, cv: { url, name, size,
// contentType, pathname } | null }. The CV bytes live in Vercel Blob; here we
// only keep the metadata so it can be auto-attached when applying.
export async function PUT(req) {
  if (!passwordOk(req)) return unauthorized();
  const d = await req.json().catch(() => ({}));
  const cv = d.cv && d.cv.url
    ? {
        url: d.cv.url,
        name: (d.cv.name || "CV").trim(),
        size: Number(d.cv.size) || 0,
        contentType: d.cv.contentType || "",
        pathname: d.cv.pathname || "",
      }
    : null;
  const profile = {
    name: (d.name || "").trim(),
    phone: (d.phone || "").trim(),
    cv,
    updatedAt: new Date().toISOString(),
  };
  await setProfile(profile);
  return json({ ok: true, profile });
}

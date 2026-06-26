import { put } from "@vercel/blob";
import { passwordOk, unauthorized, json } from "../../../lib/auth";
import { MAX_BYTES, isAllowedName, contentTypeFor } from "../../../lib/files";

// POST /api/upload-direct — simple server-side upload for SMALL files.
// The file rides in a normal multipart body (well under the ~4.5 MB serverless
// limit), authenticated by the usual x-app-password header. This avoids the
// client-token Blob flow (clientPayload password + allowedContentTypes
// validation), which is the fragile part — so a few-KB résumé always uploads.
// Big files (>4 MB) still go through /api/upload's client-token flow.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DIRECT_LIMIT = 4 * 1024 * 1024; // 4 MB — safely under the serverless body cap

export async function POST(req) {
  if (!passwordOk(req)) return unauthorized();
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function") {
      return json({ error: "No file provided" }, 400);
    }
    const name = file.name || "file";
    if (!isAllowedName(name)) {
      return json({ error: "Only PDF, Word, and Excel files are allowed" }, 400);
    }
    if (file.size > MAX_BYTES) {
      return json({ error: "File is over the 25 MB limit" }, 400);
    }
    if (file.size > DIRECT_LIMIT) {
      // Caller should use the client-token flow for big files.
      return json({ error: "too-large-for-direct" }, 413);
    }
    const contentType = file.type || contentTypeFor(name);
    const blob = await put(name, file, {
      access: "public",
      addRandomSuffix: true,
      contentType,
    });
    return json({
      url: blob.url,
      pathname: blob.pathname,
      contentType: blob.contentType || contentType,
    });
  } catch (e) {
    return json({ error: (e && e.message) || "Upload failed" }, 400);
  }
}

import { handleUpload } from "@vercel/blob/client";
import { json } from "../../../lib/auth";
import { ALLOWED_CONTENT_TYPES, MAX_BYTES, isAllowedName } from "../../../lib/files";

// POST /api/upload — issues a short-lived client upload token so the browser
// can upload the file straight to Vercel Blob (bypasses the ~4.5 MB serverless
// body limit, which matters for 25 MB attachments). The @vercel/blob/client
// `upload()` call in the compose screen hits this route automatically.
export const dynamic = "force-dynamic";

export async function POST(req) {
  const body = await req.json();
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        // Password gate — the client passes APP_PASSWORD via clientPayload
        // (the upload SDK doesn't forward our normal x-app-password header).
        const expected = (process.env.APP_PASSWORD || "").trim();
        if (expected) {
          let pw = "";
          try { pw = (JSON.parse(clientPayload || "{}").pw || "").trim(); } catch {}
          if (pw !== expected) throw new Error("unauthorized");
        }
        if (!isAllowedName(pathname)) {
          throw new Error("Only PDF, Word, and Excel files are allowed");
        }
        return {
          allowedContentTypes: ALLOWED_CONTENT_TYPES,
          maximumSizeInBytes: MAX_BYTES,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {
        // Library registration is done by the client via POST /api/files,
        // which works in every environment (this callback needs a public URL).
      },
    });
    return Response.json(result);
  } catch (e) {
    return json({ error: e.message || "Upload failed" }, 400);
  }
}

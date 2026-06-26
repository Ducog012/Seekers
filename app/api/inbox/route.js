import { passwordOk, unauthorized, json } from "../../../lib/auth";
import { listEmails } from "../../../lib/redis";
import { refreshReplies } from "../../../lib/inbox";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET /api/inbox        — list emails that received replies
// GET /api/inbox?refresh=1 — live-check Gmail for new replies first, then list
export async function GET(req) {
  if (!passwordOk(req)) return unauthorized();
  const url = new URL(req.url);

  let summary = null;
  if (url.searchParams.get("refresh") === "1") {
    summary = await refreshReplies();
  }

  const all = await listEmails();
  const replies = all
    .filter((e) => e.replied && e.reply)
    .sort((a, b) => new Date(b.reply.date) - new Date(a.reply.date));

  return json({ replies, summary });
}

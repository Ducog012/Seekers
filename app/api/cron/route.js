import { cronOk, json } from "../../../lib/auth";
import { getAccount, listEmails, putEmail } from "../../../lib/redis";
import { refreshAccessToken, sendGmail } from "../../../lib/google";
import { refreshReplies } from "../../../lib/inbox";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The engine. Triggered by Vercel Cron (Authorization: Bearer CRON_SECRET) or
// an external pinger (?key=CRON_SECRET). Finds every scheduled email whose
// time has arrived and sends it. Idempotent: a "sending" lock keeps overlapping
// runs from double-sending.
export async function GET(req) {
  if (!cronOk(req)) return json({ error: "unauthorized" }, 401);

  const account = await getAccount();
  if (!account) return json({ ran: true, sent: 0, note: "No Gmail connected" });

  const all = await listEmails();
  const now = Date.now();
  const due = all.filter(
    (e) => e.status === "scheduled" && e.sendAt && Date.parse(e.sendAt) <= now
  );

  let sent = 0;
  let failed = 0;
  let accessToken = null;

  if (due.length > 0) {
    try {
      accessToken = await refreshAccessToken(account.refreshToken);
    } catch (e) {
      return json({ ran: true, sent: 0, error: "Token refresh failed: " + e.message }, 500);
    }
  }

  for (const email of due) {
    // lock
    email.status = "sending";
    await putEmail(email);
    try {
      const result = await sendGmail({
        accessToken,
        from: `${account.name} <${account.email}>`,
        to: email.to,
        subject: email.subject,
        body: email.body,
        attachments: email.attachments,
      });
      email.status = "sent";
      email.sentAt = new Date().toISOString();
      email.threadId = result.threadId || null;
      email.messageId = result.id || null;
      email.replied = false;
      email.reply = null;
      email.error = null;
      sent++;
    } catch (e) {
      email.status = "failed";
      email.error = e.message;
      failed++;
    }
    await putEmail(email);
  }

  // Also check previously-sent mail for new replies on each heartbeat.
  let replyCheck = null;
  try {
    replyCheck = await refreshReplies();
  } catch (e) {
    replyCheck = { error: e.message };
  }

  return json({ ran: true, sent, failed, checked: all.length, replies: replyCheck });
}

// Allow POST too (some external cron services only POST).
export const POST = GET;

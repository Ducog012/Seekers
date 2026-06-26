import { passwordOk, unauthorized, json } from "../../../lib/auth";
import { getAccount, getEmail, putEmail } from "../../../lib/redis";
import { refreshAccessToken, getThreadFull, sendGmail } from "../../../lib/google";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET /api/thread?emailId=...  — full conversation for a sent email.
export async function GET(req) {
  if (!passwordOk(req)) return unauthorized();
  const account = await getAccount();
  if (!account) return json({ error: "Gmail not connected" }, 400);

  const id = new URL(req.url).searchParams.get("emailId");
  const email = id ? await getEmail(id) : null;
  if (!email) return json({ error: "Email not found" }, 404);
  if (!email.threadId) return json({ messages: [], email });

  let token;
  try { token = await refreshAccessToken(account.refreshToken); }
  catch { return json({ error: "Couldn't reach Gmail — reconnect and try again" }, 400); }

  let messages = [];
  try { messages = await getThreadFull({ accessToken: token, threadId: email.threadId }); }
  catch (e) { return json({ error: e.message || "Couldn't load conversation" }, 400); }

  const me = (account.email || "").toLowerCase();
  messages = messages.map((m) => ({ ...m, mine: (m.fromEmail || "").toLowerCase() === me }));
  return json({ messages, account: { email: account.email }, email: { id: email.id, subject: email.subject, to: email.to } });
}

// POST /api/thread  — send a reply in an existing thread.
// Body: { emailId, body }
export async function POST(req) {
  if (!passwordOk(req)) return unauthorized();
  const account = await getAccount();
  if (!account) return json({ error: "Gmail not connected" }, 400);

  const { emailId, body } = await req.json();
  const text = (body || "").trim();
  if (!text) return json({ error: "Write a message first" }, 400);

  const email = emailId ? await getEmail(emailId) : null;
  if (!email) return json({ error: "Email not found" }, 404);
  if (!email.threadId) return json({ error: "This email has no conversation to reply to yet" }, 400);

  let token;
  try { token = await refreshAccessToken(account.refreshToken); }
  catch { return json({ error: "Couldn't reach Gmail — reconnect and try again" }, 400); }

  let messages = [];
  try { messages = await getThreadFull({ accessToken: token, threadId: email.threadId }); }
  catch (e) { return json({ error: e.message || "Couldn't load conversation" }, 400); }

  const me = (account.email || "").toLowerCase();
  // Reply to the most recent message that isn't from you; fall back to the
  // original recipient. Thread it with In-Reply-To / References headers.
  const lastOther = [...messages].reverse().find((m) => (m.fromEmail || "").toLowerCase() !== me);
  const to = lastOther?.fromEmail || email.to;
  const last = messages[messages.length - 1];
  const inReplyTo = last?.messageIdHeader || null;
  const references = messages.map((m) => m.messageIdHeader).filter(Boolean).join(" ") || null;

  const baseSubject = (last?.subject || email.subject || "").trim();
  const subject = /^re:/i.test(baseSubject) ? baseSubject : `Re: ${baseSubject}`;

  try {
    await sendGmail({
      accessToken: token,
      from: `${account.name} <${account.email}>`,
      to,
      subject,
      body: text,
      threadId: email.threadId,
      inReplyTo,
      references,
    });
  } catch (e) {
    return json({ error: e.message || "Gmail send failed" }, 400);
  }

  // We've replied, so the conversation is no longer "awaiting" us — clear the
  // unread reply flag (a fresh inbound reply will set it again on next check).
  if (email.replied) { email.replied = false; await putEmail(email); }

  return json({ ok: true });
}

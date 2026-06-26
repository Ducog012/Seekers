import { getAccount, listEmails, putEmail, findApplicationByEmail, putApplication } from "./redis";
import { refreshAccessToken, getThread } from "./google";

function headerVal(msg, name) {
  const h = (msg.payload?.headers || []).find(
    (x) => x.name.toLowerCase() === name.toLowerCase()
  );
  return h ? h.value : "";
}

function parseFrom(from) {
  const m = from.match(/^\s*"?(.*?)"?\s*<(.+?)>\s*$/);
  if (m) return { name: (m[1] || m[2]).trim(), email: m[2].trim() };
  return { name: from.trim(), email: from.trim() };
}

// Returns the most recent message in the thread that is NOT from you and that
// arrived at/after you sent — i.e. a reply. Otherwise null.
function findReply(messages, myEmail, afterIso) {
  const afterMs = (afterIso ? Date.parse(afterIso) : 0) - 60000; // small grace
  const me = (myEmail || "").toLowerCase();
  let best = null;
  for (const m of messages) {
    const from = headerVal(m, "From");
    if (!from) continue;
    const ms = Number(m.internalDate || 0);
    const fromMe = from.toLowerCase().includes(me);
    if (!fromMe && ms >= afterMs) {
      if (!best || ms > best.ms) {
        const p = parseFrom(from);
        best = {
          ms,
          from: p.name,
          fromEmail: p.email,
          snippet: (m.snippet || "").trim(),
          date: new Date(ms).toISOString(),
        };
      }
    }
  }
  if (!best) return null;
  const { ms, ...reply } = best;
  return reply;
}

// Checks sent emails that don't yet have a recorded reply and updates any that
// got one. Capped per run to stay within Gmail rate limits / function time.
export async function refreshReplies() {
  const account = await getAccount();
  if (!account) return { checked: 0, replies: 0, error: "not connected" };

  let token;
  try {
    token = await refreshAccessToken(account.refreshToken);
  } catch (e) {
    return { checked: 0, replies: 0, error: "token refresh failed" };
  }

  const all = await listEmails();
  const candidates = all
    .filter((e) => e.status === "sent" && e.threadId && !e.replied)
    .slice(0, 60);

  let found = 0;
  for (const e of candidates) {
    try {
      const msgs = await getThread({ accessToken: token, threadId: e.threadId });
      const reply = findReply(msgs, account.email, e.sentAt || e.sendAt);
      if (reply) {
        e.replied = true;
        e.reply = reply;
        await putEmail(e);
        found++;
        // CRM automation: if this email is linked to an application still in
        // the "applied" stage, advance it to "replied" automatically.
        try {
          const app = await findApplicationByEmail({ emailId: e.id, threadId: e.threadId });
          if (app && app.status === "applied") {
            app.status = "replied";
            app.updatedAt = new Date().toISOString();
            await putApplication(app);
          }
        } catch { /* automation is best-effort */ }
      }
    } catch {
      /* skip this thread, try again next run */
    }
  }
  return { checked: candidates.length, replies: found };
}

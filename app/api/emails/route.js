import { passwordOk, unauthorized, json } from "../../../lib/auth";
import { listEmails, putEmails, getAccount, bumpFileUsed } from "../../../lib/redis";

// Keep only the fields we need to re-send the file later (the bytes live in Blob).
function cleanAttachments(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((a) => a && a.url && a.name)
    .map((a) => ({
      url: a.url,
      name: a.name,
      size: a.size || 0,
      contentType: a.contentType || null,
      fileId: a.fileId || null,
    }));
}

// GET /api/emails — list everything (scheduled, sent, failed, paused)
export async function GET(req) {
  if (!passwordOk(req)) return unauthorized();
  const emails = await listEmails();
  return json({ emails });
}

// POST /api/emails — schedule a batch.
// Body: {
//   subject, body,
//   recipients: [{ email, name?, sendAt?, attachments? }], // per-person time/files
//   baseSendAt: ISO,                            // default time for everyone
//   staggerMinutes: number,                     // 0 = all same time
//   attachments: [{ url, name, size, contentType, fileId? }] // shared files
// }
export async function POST(req) {
  if (!passwordOk(req)) return unauthorized();

  const account = await getAccount();
  if (!account) return json({ error: "Gmail not connected" }, 400);

  const data = await req.json();
  const subject = (data.subject || "").trim();
  const bodyText = (data.body || "").trim();
  const recipients = Array.isArray(data.recipients) ? data.recipients : [];
  const baseSendAt = data.baseSendAt ? new Date(data.baseSendAt) : null;
  const stagger = Number(data.staggerMinutes) || 0;

  const valid = recipients.filter((r) => /\S+@\S+\.\S+/.test(r.email || ""));
  if (!subject || !bodyText || valid.length === 0 || !baseSendAt) {
    return json({ error: "Missing subject, body, recipients, or time" }, 400);
  }

  // Files attached to everyone by default; a recipient may override with its own set.
  const sharedAtt = cleanAttachments(data.attachments);

  const now = Date.now();
  const created = valid.map((r, i) => {
    let when;
    if (r.sendAt) {
      when = new Date(r.sendAt);
    } else {
      when = new Date(baseSendAt.getTime() + i * stagger * 60000);
    }
    const name = (r.name || r.email.split("@")[0]).trim();
    const atts = Array.isArray(r.attachments) ? cleanAttachments(r.attachments) : sharedAtt;
    return {
      id: "e_" + now + "_" + i + "_" + Math.random().toString(36).slice(2, 7),
      subject: subject.replace(/\{\{name\}\}/gi, name),
      body: bodyText.replace(/\{\{name\}\}/gi, name),
      to: r.email.trim(),
      toName: name,
      sendAt: when.toISOString(),
      status: "scheduled",
      createdAt: new Date().toISOString(),
      sentAt: null,
      error: null,
      attachments: atts.length ? atts : undefined,
    };
  });

  await putEmails(created);

  // Bump usage counts for any saved library files that got attached.
  const usedFileIds = new Set();
  created.forEach((e) => (e.attachments || []).forEach((a) => a.fileId && usedFileIds.add(a.fileId)));
  for (const id of usedFileIds) {
    try { await bumpFileUsed(id); } catch { /* non-fatal */ }
  }

  return json({ ok: true, count: created.length, emails: created });
}

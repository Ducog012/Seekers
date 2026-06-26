import { passwordOk, unauthorized, json } from "../../../../lib/auth";
import {
  getEmail,
  putEmail,
  deleteEmail,
  getAccount,
} from "../../../../lib/redis";
import { refreshAccessToken, sendGmail } from "../../../../lib/google";

// PATCH /api/emails/:id  — { action: "pause" | "resume" | "reschedule" | "send", sendAt? }
export async function PATCH(req, { params }) {
  if (!passwordOk(req)) return unauthorized();
  const { id } = params;
  const email = await getEmail(id);
  if (!email) return json({ error: "Not found" }, 404);

  const { action, sendAt } = await req.json();

  if (action === "pause") {
    email.status = "paused";
  } else if (action === "resume") {
    email.status = "scheduled";
  } else if (action === "reschedule") {
    if (!sendAt) return json({ error: "sendAt required" }, 400);
    email.sendAt = new Date(sendAt).toISOString();
    email.status = "scheduled";
    email.error = null;
  } else if (action === "send") {
    const account = await getAccount();
    if (!account) return json({ error: "Gmail not connected" }, 400);
    try {
      const accessToken = await refreshAccessToken(account.refreshToken);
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
    } catch (e) {
      email.status = "failed";
      email.error = e.message;
      await putEmail(email);
      return json({ error: e.message }, 500);
    }
  } else {
    return json({ error: "Unknown action" }, 400);
  }

  await putEmail(email);
  return json({ ok: true, email });
}

// DELETE /api/emails/:id
export async function DELETE(req, { params }) {
  if (!passwordOk(req)) return unauthorized();
  await deleteEmail(params.id);
  return json({ ok: true });
}

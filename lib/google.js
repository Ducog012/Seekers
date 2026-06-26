// Thin wrappers around Google's OAuth + Gmail REST APIs using plain fetch —
// no heavy SDK, so it's easy to read and deploys small.

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";

// gmail.send = send mail. gmail.readonly = read threads so we can detect when a
// recipient replied (used only to check the threads of mail YOU sent).
// openid+email = learn which address you connected. These are "restricted"
// scopes, which is why Google shows the "unverified app" screen until you
// publish + verify — fine for personal use where you add yourself as a test user.
export const SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
];

export function getOrigin(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const host =
    req.headers.get("x-forwarded-host") || req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || "https";
  return `${proto}://${host}`;
}

export function redirectUri(req) {
  return `${getOrigin(req)}/api/auth/callback`;
}

export function buildAuthUrl({ redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline", // needed to receive a refresh token
    prompt: "consent", // force refresh token every time you connect
    state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

export async function exchangeCode({ code, redirectUri }) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error("Token exchange failed: " + (await res.text()));
  return res.json(); // { access_token, refresh_token, expires_in, id_token, ... }
}

export async function refreshAccessToken(refreshToken) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error("Token refresh failed: " + (await res.text()));
  const json = await res.json();
  return json.access_token;
}

export async function getEmailAddress(accessToken) {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json.email || null;
}

function base64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function encodeHeader(str) {
  // RFC 2047 — lets non-ASCII subjects/filenames survive transit.
  return `=?UTF-8?B?${Buffer.from(String(str), "utf8").toString("base64")}?=`;
}

// Build a full RFC 2822 message. Plain text/plain when there are no
// attachments; multipart/mixed (body + each file as a base64 part) when there
// are. `attachments` = [{ url, name, size, contentType }]. The bytes are
// fetched from Vercel Blob at send time.
async function buildMime({ from, to, subject, body, attachments, inReplyTo, references }) {
  const head = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
  ];
  // Threading headers — make Gmail (and the recipient's client) nest the reply
  // under the original conversation instead of starting a new thread.
  if (inReplyTo) head.push(`In-Reply-To: ${inReplyTo}`);
  if (references) head.push(`References: ${references}`);

  if (!attachments || attachments.length === 0) {
    return [
      ...head,
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      Buffer.from(body || "", "utf8").toString("base64"),
    ].join("\r\n");
  }

  const boundary =
    "tempo_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  const lines = [
    ...head,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(body || "", "utf8").toString("base64"),
  ];

  for (const att of attachments) {
    const res = await fetch(att.url);
    if (!res.ok) throw new Error(`Couldn't fetch attachment "${att.name}"`);
    const buf = Buffer.from(await res.arrayBuffer());
    const b64 = (buf.toString("base64").match(/.{1,76}/g) || []).join("\r\n");
    const ctype = att.contentType || "application/octet-stream";
    const ascii = !/[^\x00-\x7F]/.test(att.name || "");
    const safe = (att.name || "attachment").replace(/"/g, "");
    const fnameParam = ascii
      ? `filename="${safe}"`
      : `filename*=UTF-8''${encodeURIComponent(att.name)}`;
    lines.push(
      `--${boundary}`,
      `Content-Type: ${ctype}; name="${ascii ? safe : "attachment"}"`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; ${fnameParam}`,
      "",
      b64
    );
  }
  lines.push(`--${boundary}--`, "");
  return lines.join("\r\n");
}

// Sends one email via the authenticated user's Gmail. Throws on failure.
// With attachments we use the media-upload endpoint (raw message/rfc822),
// which comfortably handles 25 MB messages; plain mail keeps the small JSON path.
export async function sendGmail({ accessToken, from, to, subject, body, attachments, threadId, inReplyTo, references }) {
  const mime = await buildMime({ from, to, subject, body, attachments, inReplyTo, references });

  if (attachments && attachments.length > 0) {
    const res = await fetch(
      "https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "message/rfc822",
        },
        body: mime,
      }
    );
    if (!res.ok) throw new Error("Gmail send failed: " + (await res.text()));
    return res.json();
  }

  const res = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(threadId ? { raw: base64url(mime), threadId } : { raw: base64url(mime) }),
    }
  );
  if (!res.ok) throw new Error("Gmail send failed: " + (await res.text()));
  return res.json(); // { id, threadId, labelIds }
}

// Fetch a thread's messages (metadata only: headers + snippet). Used to detect
// replies to an email we sent.
export async function getThread({ accessToken, threadId }) {
  const url =
    `https://gmail.googleapis.com/gmail/v1/users/me/threads/${threadId}` +
    `?format=metadata&metadataHeaders=From&metadataHeaders=Date&metadataHeaders=Subject`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error("Thread fetch failed: " + (await res.text()));
  const json = await res.json();
  return json.messages || [];
}

// ---- Full thread (with message bodies) for the in-app conversation view ----

function headerOf(msg, name) {
  const h = (msg.payload?.headers || []).find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : "";
}
function parseFromRaw(from) {
  const m = (from || "").match(/^\s*"?(.*?)"?\s*<(.+?)>\s*$/);
  if (m) return { name: (m[1] || m[2]).trim(), email: m[2].trim() };
  return { name: (from || "").trim(), email: (from || "").trim() };
}
function b64urlDecode(data) {
  if (!data) return "";
  const norm = String(data).replace(/-/g, "+").replace(/_/g, "/");
  try { return Buffer.from(norm, "base64").toString("utf8"); } catch { return ""; }
}
function findPart(payload, mime) {
  if (!payload) return null;
  if (payload.mimeType === mime && payload.body?.data) return payload;
  for (const p of payload.parts || []) {
    const found = findPart(p, mime);
    if (found) return found;
  }
  return null;
}
function htmlToText(html) {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
function extractBody(payload) {
  const plain = findPart(payload, "text/plain");
  if (plain) return b64urlDecode(plain.body.data);
  const html = findPart(payload, "text/html");
  if (html) return htmlToText(b64urlDecode(html.body.data));
  if (payload?.body?.data) return b64urlDecode(payload.body.data);
  return "";
}
// Strip the quoted history Gmail/other clients append, so each bubble shows
// only its new text (the prior messages are their own bubbles above it). Works
// line-by-line because the "On … wrote:" attribution often wraps across lines.
function trimQuoted(text) {
  const t = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = t.split("\n");
  let cut = -1;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i].trim();
    if (/^>/.test(ln)) { cut = i; break; }                                  // quoted line
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(ln)) { cut = i; break; }   // Outlook
    if (/^-{2,}\s*Forwarded message\s*-{2,}/i.test(ln)) { cut = i; break; }
    if (/^_{5,}$/.test(ln)) { cut = i; break; }
    if (/^From:\s.+/.test(ln) && i + 1 < lines.length && /^(Sent|Date|To):/i.test(lines[i + 1].trim())) { cut = i; break; }
    // "On <date>, <name> <email> wrote:" — may wrap onto the next few lines.
    if (/^On\b/.test(ln)) {
      const joined = lines.slice(i, i + 4).join(" ");
      if (/\bwrote:/i.test(joined)) { cut = i; break; }
    }
  }
  const out = (cut >= 0 ? lines.slice(0, cut).join("\n") : t).replace(/\s+$/, "");
  return out;
}

// Full thread for the conversation modal: every message with its parsed body,
// sender, date, and RFC822 Message-ID (needed to thread a reply correctly).
export async function getThreadFull({ accessToken, threadId }) {
  const url = `https://gmail.googleapis.com/gmail/v1/users/me/threads/${threadId}?format=full`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error("Thread fetch failed: " + (await res.text()));
  const json = await res.json();
  return (json.messages || []).map((m) => {
    const p = parseFromRaw(headerOf(m, "From"));
    const raw = extractBody(m.payload);
    return {
      id: m.id,
      messageIdHeader: headerOf(m, "Message-ID") || headerOf(m, "Message-Id"),
      subject: headerOf(m, "Subject"),
      from: p.name,
      fromEmail: p.email,
      date: m.internalDate ? new Date(Number(m.internalDate)).toISOString() : null,
      body: trimQuoted(raw) || raw.trim(),
    };
  });
}

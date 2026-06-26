import { passwordOk, unauthorized, json } from "../../../lib/auth";

/* ============================================================
   Seekers — AI draft assistant (Gemini, free tier)
   POST /api/draft

   Body: { kind: "application" | "followup", company, role,
           jobDescription, recipientName, myName, hasCV, tone,
           priorSubject, priorBody, daysSince }

   Writes a cover note or a polite follow-up nudge. Prefers Google
   Gemini Flash (GEMINI_API_KEY, free tier), falls back to Anthropic
   Claude (ANTHROPIC_API_KEY) if present, and otherwise — or on any
   error / rate-limit — falls back to a solid template so the button
   ALWAYS returns a usable draft.

   Returns: { subject, body, source: "ai" | "template", provider }
   ============================================================ */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const GEMINI_MODEL = (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
const CLAUDE_MODEL = (process.env.CLAUDE_MODEL || "claude-3-5-haiku-latest").trim();

function firstName(name) {
  return (name || "").trim().split(/\s+/)[0] || "";
}

// ---- Deterministic fallback (also the shape the model is asked to match) ----
function templateDraft(d) {
  const hi = d.recipientName ? `Hi ${firstName(d.recipientName)},` : "Hi there,";
  const sign = d.myName || "[Your name]";
  if (d.kind === "followup") {
    return {
      subject: d.role && d.company ? `Following up — ${d.role} at ${d.company}` : "Following up on my application",
      body:
        `${hi}\n\nI wanted to follow up on my application${d.role ? ` for the ${d.role} role` : ""}${d.company ? ` at ${d.company}` : ""}` +
        `${d.daysSince ? ` from ${d.daysSince} day${d.daysSince === 1 ? "" : "s"} ago` : ""}. ` +
        `I'm still very interested and would welcome the chance to discuss how I can contribute.\n\n` +
        `Is there anything else you need from me?\n\nBest regards,\n${sign}`,
    };
  }
  const cv = d.hasCV ? " My CV is attached for your review." : "";
  return {
    subject: d.role && d.company ? `Application — ${d.role} at ${d.company}` : "Job application",
    body:
      `${hi}\n\nI'm writing to apply for the ${d.role || "open"} position${d.company ? ` at ${d.company}` : ""}. ` +
      `With my background and experience, I believe I'd be a strong fit.${cv} I'd welcome the chance to discuss further.\n\n` +
      `Best regards,\n${sign}`,
  };
}

function buildPrompt(d) {
  const sign = d.myName || "[Your name]";
  const to = d.recipientName ? d.recipientName : "the hiring team";
  const toneLine = `Tone: ${d.tone || "professional"}, warm, confident but not pushy. UAE job-market context.`;
  const rules =
    `Rules:\n` +
    `- Keep it under 150 words.\n` +
    `- Greet ${to} appropriately (use only the first name if a name is given).\n` +
    `- Do NOT invent facts, metrics, dates, or experience the applicant didn't provide.\n` +
    `- Plain text only. No markdown, no bullet points, no JSON, no code fences.\n` +
    `- Sign off exactly as: Best regards, then a new line with ${sign}\n` +
    `- Return the email in EXACTLY this format and nothing else:\n` +
    `Subject: <one-line subject>\n` +
    `---\n` +
    `<the full email body, with normal line breaks between paragraphs>`;

  if (d.kind === "followup") {
    return (
      `Write a brief, polite follow-up email from a job applicant nudging a recruiter about a job application.\n` +
      `Role: ${d.role || "(unspecified)"}\nCompany: ${d.company || "(unspecified)"}\n` +
      `${d.daysSince ? `It has been about ${d.daysSince} days since applying.\n` : ""}` +
      `${d.priorBody ? `Their original message was:\n"""${String(d.priorBody).slice(0, 1200)}"""\n` : ""}` +
      `Reaffirm interest, gently ask about next steps, and offer to share anything else needed.\n${toneLine}\n${rules}`
    );
  }
  return (
    `Write a concise, compelling job-application cover note (the body of an email) from an applicant.\n` +
    `Role: ${d.role || "(unspecified)"}\nCompany: ${d.company || "(unspecified)"}\n` +
    `${d.hasCV ? "Mention that a CV is attached.\n" : ""}` +
    `${d.jobDescription ? `Relevant job description (use it to tailor the note, do not copy it):\n"""${String(d.jobDescription).slice(0, 1500)}"""\n` : ""}` +
    `Show genuine fit and enthusiasm without inventing specific achievements.\n${toneLine}\n${rules}`
  );
}

function parseModelText(text) {
  if (!text) return null;
  let t = String(text).trim();
  // strip ``` / ```json fences if present
  t = t.replace(/^```(?:json|text)?\s*/i, "").replace(/\s*```$/i, "").trim();

  // Preferred format: "Subject: ...\n---\n<body>"
  const subjLine = t.match(/^\s*subject\s*:\s*(.+?)\s*(?:\n|$)/i);
  if (subjLine) {
    const subject = subjLine[1].trim();
    const parts = t.split(/\n\s*-{3,}\s*\n/);
    let body;
    if (parts.length > 1) {
      body = parts.slice(1).join("\n").trim();
    } else {
      // no separator — body is everything after the subject line
      body = t.replace(/^\s*subject\s*:\s*.+?(?:\n|$)/i, "").replace(/^\s*-{3,}\s*\n?/, "").trim();
    }
    if (body) return { subject, body };
  }

  // Fallback: maybe the model returned JSON after all.
  try {
    const o = JSON.parse(t);
    if (o && (o.body || o.subject)) {
      return { subject: (o.subject || "").trim(), body: (o.body || "").trim() };
    }
  } catch {
    // JSON with real (unescaped) newlines won't parse — pull fields out by regex.
    const sm = t.match(/"subject"\s*:\s*"([^"]*)"/i);
    const bm = t.match(/"body"\s*:\s*"([\s\S]*?)"\s*}?\s*$/i);
    if (bm) {
      return {
        subject: sm ? sm[1].trim() : "",
        body: bm[1].replace(/\\n/g, "\n").trim(),
      };
    }
  }

  // Last resort: treat the whole thing as the body (strip a leading "Subject:").
  const body = t.replace(/^\s*subject\s*:\s*.+?\n+/i, "").replace(/^\s*-{3,}\s*\n?/, "").trim();
  return { subject: "", body: body || t };
}

async function callGemini(prompt, key) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(key)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 22000);
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 700 },
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!r.ok) {
      const detail = await r.text().catch(() => "");
      return { error: `gemini_${r.status}`, detail: detail.slice(0, 200) };
    }
    const data = await r.json();
    const text =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts.map((p) => p.text || "").join("");
    return { text: text || "" };
  } catch (e) {
    clearTimeout(timer);
    return { error: e && e.name === "AbortError" ? "timeout" : "network" };
  }
}

async function callClaude(prompt, key) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 22000);
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 700,
        temperature: 0.7,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!r.ok) {
      const detail = await r.text().catch(() => "");
      return { error: `claude_${r.status}`, detail: detail.slice(0, 200) };
    }
    const data = await r.json();
    const text =
      data &&
      Array.isArray(data.content) &&
      data.content.filter((b) => b.type === "text").map((b) => b.text || "").join("");
    return { text: text || "" };
  } catch (e) {
    clearTimeout(timer);
    return { error: e && e.name === "AbortError" ? "timeout" : "network" };
  }
}

export async function POST(req) {
  if (!passwordOk(req)) return unauthorized();
  const d = await req.json().catch(() => ({}));
  const input = {
    kind: d.kind === "followup" ? "followup" : "application",
    company: (d.company || "").toString().slice(0, 120).trim(),
    role: (d.role || "").toString().slice(0, 160).trim(),
    jobDescription: (d.jobDescription || "").toString(),
    recipientName: (d.recipientName || "").toString().slice(0, 80).trim(),
    myName: (d.myName || "").toString().slice(0, 80).trim(),
    hasCV: !!d.hasCV,
    tone: (d.tone || "professional").toString().slice(0, 24),
    priorBody: (d.priorBody || "").toString(),
    daysSince: Number.isFinite(+d.daysSince) && +d.daysSince > 0 ? Math.round(+d.daysSince) : 0,
  };

  const fallback = templateDraft(input);
  const prompt = buildPrompt(input);
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const claudeKey = (process.env.ANTHROPIC_API_KEY || "").trim();

  // Prefer Gemini (free tier), fall back to Claude if present, else template.
  let out = null, provider = null;
  if (geminiKey) { out = await callGemini(prompt, geminiKey); provider = "gemini"; }
  if ((!out || out.error || !out.text) && claudeKey) {
    out = await callClaude(prompt, claudeKey); provider = "claude";
  }
  if (!geminiKey && !claudeKey) {
    return json({ ...fallback, source: "template", reason: "no_key" });
  }
  if (!out || out.error || !out.text) {
    return json({ ...fallback, source: "template", reason: (out && out.error) || "empty" });
  }
  const parsed = parseModelText(out.text);
  if (!parsed || !parsed.body) {
    return json({ ...fallback, source: "template", reason: "unparseable" });
  }
  return json({
    subject: parsed.subject || fallback.subject,
    body: parsed.body,
    source: "ai",
    provider,
  });
}

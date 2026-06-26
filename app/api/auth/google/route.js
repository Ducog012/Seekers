import { buildAuthUrl, redirectUri } from "../../../../lib/google";

// Starts the Google sign-in. Top-level navigation can't send headers, so the
// password comes in as ?k=... here. We stash a random state in a cookie to
// guard the callback against CSRF.
export async function GET(req) {
  const url = new URL(req.url);
  const k = (url.searchParams.get("k") || "").trim();
  const expected = (process.env.APP_PASSWORD || "").trim();
  if (expected && k !== expected) {
    return new Response("Wrong password.", { status: 401 });
  }

  const state = crypto.randomUUID();
  const authUrl = buildAuthUrl({ redirectUri: redirectUri(req), state });

  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl,
      "Set-Cookie": `tempo_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600; Secure`,
    },
  });
}

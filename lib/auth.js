// Tiny password gate. The dashboard sends your APP_PASSWORD in the
// "x-app-password" header on every API call; these helpers check it.

export function passwordOk(req) {
  const expected = (process.env.APP_PASSWORD || "").trim();
  if (!expected) return true; // not set = open (insecure; set it!)
  const given = (req.headers.get("x-app-password") || "").trim();
  return given === expected;
}

export function unauthorized() {
  return new Response(JSON.stringify({ error: "unauthorized" }), {
    status: 401,
    headers: { "Content-Type": "application/json" },
  });
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// /api/cron is triggered by Vercel Cron (sends "Authorization: Bearer
// CRON_SECRET") OR by an external pinger passing ?key=CRON_SECRET.
export function cronOk(req) {
  const secret = (process.env.CRON_SECRET || "").trim();
  if (!secret) return true;
  const auth = req.headers.get("authorization");
  if (auth === `Bearer ${secret}`) return true;
  const url = new URL(req.url);
  return (url.searchParams.get("key") || "").trim() === secret;
}

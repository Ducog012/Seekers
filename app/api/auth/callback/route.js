import {
  exchangeCode,
  getEmailAddress,
  redirectUri,
  getOrigin,
} from "../../../../lib/google";
import { setAccount } from "../../../../lib/redis";

export async function GET(req) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");
  const origin = getOrigin(req);

  if (error) return Response.redirect(`${origin}/?connect=denied`, 302);
  if (!code) return Response.redirect(`${origin}/?connect=error`, 302);

  // CSRF check: state must match the cookie we set in /api/auth/google
  const cookie = req.headers.get("cookie") || "";
  const saved = cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith("tempo_state="))
    ?.split("=")[1];
  if (!saved || saved !== state) {
    return Response.redirect(`${origin}/?connect=badstate`, 302);
  }

  try {
    const tokens = await exchangeCode({ code, redirectUri: redirectUri(req) });
    if (!tokens.refresh_token) {
      // Happens if you've authorized before and Google didn't re-issue one.
      return Response.redirect(`${origin}/?connect=norefresh`, 302);
    }
    const email = await getEmailAddress(tokens.access_token);
    await setAccount({
      email: email || "unknown",
      name: email ? email.split("@")[0] : "Me",
      refreshToken: tokens.refresh_token,
      connectedAt: new Date().toISOString(),
    });
    return Response.redirect(`${origin}/?connect=ok`, 302);
  } catch (e) {
    return Response.redirect(
      `${origin}/?connect=error&msg=${encodeURIComponent(e.message)}`,
      302
    );
  }
}

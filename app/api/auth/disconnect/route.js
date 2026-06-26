import { passwordOk, unauthorized, json } from "../../../../lib/auth";
import { clearAccount } from "../../../../lib/redis";

export async function POST(req) {
  if (!passwordOk(req)) return unauthorized();
  await clearAccount();
  return json({ ok: true });
}

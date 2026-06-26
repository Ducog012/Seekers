import { passwordOk, unauthorized, json } from "../../../../lib/auth";
import { getAccount } from "../../../../lib/redis";

export async function GET(req) {
  if (!passwordOk(req)) return unauthorized();
  const account = await getAccount();
  return json({
    connected: !!account,
    email: account?.email || null,
    name: account?.name || null,
    connectedAt: account?.connectedAt || null,
  });
}

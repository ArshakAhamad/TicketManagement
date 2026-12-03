import crypto from "node:crypto";
import { runDueAlerts } from "@/lib/automation";
import { ApiError, ok, route } from "@/lib/http";
import { flushOutbox } from "@/lib/mail";

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * The scheduled job. Call it every 10 to 15 minutes (see the README):
 *   curl -X POST https://your-app/api/cron/run -H "x-cron-secret: <CRON_SECRET>"
 * It sends "due date passed" emails and retries any emails that are still waiting.
 */
async function run(req: import("next/server").NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) throw new ApiError(503, "CRON_SECRET is not set up on the server.");

  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const given = req.headers.get("x-cron-secret") ?? bearer ?? "";
  if (!sameSecret(given, secret)) throw new ApiError(401, "Wrong secret.");

  const dueAlerts = await runDueAlerts();
  const mail = await flushOutbox(50);
  return ok({ dueAlerts, mail });
}

export const GET = route(run);
export const POST = route(run);

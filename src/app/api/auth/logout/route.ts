import { endSession } from "@/lib/auth";
import { ok, route } from "@/lib/http";

export const POST = route(async () => {
  await endSession();
  return ok({ ok: true });
});

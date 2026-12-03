import { requireUser } from "@/lib/auth";
import { ok, readJson, route } from "@/lib/http";
import { startTimerSchema } from "@/lib/schemas";
import { getRunningTimer, startTimer, stopTimer } from "@/lib/timetracking";

/** The signed-in person's running timer, if any. */
export const GET = route(async () => {
  const user = await requireUser();
  return ok({ timer: await getRunningTimer(user.id) });
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const { ticketId } = await readJson(req, startTimerSchema);
  await startTimer(user, ticketId);
  return ok({ timer: await getRunningTimer(user.id) }, 201);
});

export const DELETE = route(async () => {
  const user = await requireUser();
  await stopTimer(user);
  return ok({ timer: null });
});

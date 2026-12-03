import { requireUser } from "@/lib/auth";
import { intParam, ok, readJson, route } from "@/lib/http";
import { manualTimeSchema } from "@/lib/schemas";
import { getTicketDetail } from "@/lib/tickets";
import { addManualTime } from "@/lib/timetracking";

/** Add time by hand: "I worked 90 minutes on this". */
export const POST = route<{ id: string }>(async (req, { params }) => {
  const user = await requireUser();
  const id = intParam(params.id);
  const { minutes, note } = await readJson(req, manualTimeSchema);
  await addManualTime(user, id, minutes * 60, note ?? null);
  return ok({ ticket: await getTicketDetail(user, id) }, 201);
});

import { requireUser } from "@/lib/auth";
import { intParam, ok, route } from "@/lib/http";
import { deleteTimeEntry } from "@/lib/timetracking";

export const DELETE = route<{ id: string }>(async (_req, { params }) => {
  const user = await requireUser();
  await deleteTimeEntry(user, intParam(params.id));
  return ok({ ok: true });
});

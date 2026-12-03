import { requireUser } from "@/lib/auth";
import { intParam, ok, readJson, route } from "@/lib/http";
import { updateTicketSchema } from "@/lib/schemas";
import { deleteTicket, getTicketDetail, updateTicket } from "@/lib/tickets";

export const GET = route<{ id: string }>(async (_req, { params }) => {
  const user = await requireUser();
  return ok({ ticket: await getTicketDetail(user, intParam(params.id)) });
});

export const PATCH = route<{ id: string }>(async (req, { params }) => {
  const user = await requireUser();
  const id = intParam(params.id);
  const patch = await readJson(req, updateTicketSchema);
  await updateTicket(user, id, patch);
  return ok({ ticket: await getTicketDetail(user, id) });
});

export const DELETE = route<{ id: string }>(async (_req, { params }) => {
  const user = await requireUser();
  await deleteTicket(user, intParam(params.id));
  return ok({ ok: true });
});

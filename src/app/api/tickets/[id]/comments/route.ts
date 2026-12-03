import { requireUser } from "@/lib/auth";
import { intParam, ok, readJson, route } from "@/lib/http";
import { commentSchema } from "@/lib/schemas";
import { addComment, getTicketDetail } from "@/lib/tickets";

export const POST = route<{ id: string }>(async (req, { params }) => {
  const user = await requireUser();
  const id = intParam(params.id);
  const { body } = await readJson(req, commentSchema);
  await addComment(user, id, body);
  return ok({ ticket: await getTicketDetail(user, id) }, 201);
});

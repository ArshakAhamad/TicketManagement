import { saveAttachment } from "@/lib/attachments";
import { requireUser } from "@/lib/auth";
import { ApiError, intParam, ok, route } from "@/lib/http";
import { getTicketDetail } from "@/lib/tickets";

export const POST = route<{ id: string }>(async (req, { params }) => {
  const user = await requireUser();
  const id = intParam(params.id);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(400, "Send the file as form data.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "No file was sent.");

  await saveAttachment(user, id, file);
  return ok({ ticket: await getTicketDetail(user, id) }, 201);
});

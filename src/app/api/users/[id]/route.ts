import { requireUser } from "@/lib/auth";
import { intParam, ok, readJson, route } from "@/lib/http";
import { updateUserSchema } from "@/lib/schemas";
import { updateUser } from "@/lib/users";

export const PATCH = route<{ id: string }>(async (req, { params }) => {
  await requireUser("admin");
  const patch = await readJson(req, updateUserSchema);
  await updateUser(intParam(params.id), patch);
  return ok({ ok: true });
});

import { requireUser } from "@/lib/auth";
import { updateCategory } from "@/lib/categories";
import { intParam, ok, readJson, route } from "@/lib/http";
import { updateCategorySchema } from "@/lib/schemas";

export const PATCH = route<{ id: string }>(async (req, { params }) => {
  await requireUser("admin");
  const patch = await readJson(req, updateCategorySchema);
  await updateCategory(intParam(params.id), patch);
  return ok({ ok: true });
});

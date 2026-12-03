import { requireUser } from "@/lib/auth";
import { createCategory, listCategories } from "@/lib/categories";
import { ok, readJson, route } from "@/lib/http";
import { createCategorySchema } from "@/lib/schemas";

export const GET = route(async () => {
  await requireUser();
  return ok({ categories: await listCategories() });
});

export const POST = route(async (req) => {
  await requireUser("admin");
  const { name } = await readJson(req, createCategorySchema);
  return ok({ id: await createCategory(name) }, 201);
});

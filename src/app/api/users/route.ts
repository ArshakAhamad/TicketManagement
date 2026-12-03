import { requireUser } from "@/lib/auth";
import { ok, readJson, route } from "@/lib/http";
import { createUserSchema } from "@/lib/schemas";
import { createUser, listAssignable, listUsers } from "@/lib/users";

/** Staff get the list of people tickets can be assigned to. Admins can ask for everyone with ?full=1. */
export const GET = route(async (req) => {
  const user = await requireUser("admin", "agent");
  if (user.role === "admin" && req.nextUrl.searchParams.get("full") === "1") {
    return ok({ users: await listUsers() });
  }
  return ok({ users: await listAssignable() });
});

export const POST = route(async (req) => {
  await requireUser("admin");
  const input = await readJson(req, createUserSchema);
  const id = await createUser(input);
  return ok({ id }, 201);
});

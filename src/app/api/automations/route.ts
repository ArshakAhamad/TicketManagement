import { listRules, setRuleEnabled } from "@/lib/automation";
import { requireUser } from "@/lib/auth";
import { ApiError, ok, readJson, route } from "@/lib/http";
import { toggleRuleSchema } from "@/lib/schemas";

export const GET = route(async () => {
  await requireUser("admin", "agent");
  return ok({ rules: await listRules() });
});

export const PATCH = route(async (req) => {
  await requireUser("admin");
  const { code, isEnabled } = await readJson(req, toggleRuleSchema);
  if (!(await setRuleEnabled(code, isEnabled))) throw new ApiError(404, "Automation not found.");
  return ok({ rules: await listRules() });
});

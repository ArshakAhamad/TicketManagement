import { startSession } from "@/lib/auth";
import { ApiError, ok, readJson, route } from "@/lib/http";
import { clearAttempts, tooManyAttempts } from "@/lib/ratelimit";
import { loginSchema } from "@/lib/schemas";
import { verifyLogin } from "@/lib/users";

export const POST = route(async (req) => {
  const { email, password } = await readJson(req, loginSchema);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const key = `${ip}|${email.toLowerCase()}`;
  if (tooManyAttempts(key, 8, 15 * 60 * 1000)) {
    throw new ApiError(429, "Too many attempts. Please wait a few minutes and try again.");
  }

  const user = await verifyLogin(email, password);
  if (!user) throw new ApiError(401, "Wrong email or password.");

  clearAttempts(key);
  await startSession(user.id);
  return ok({ user });
});

// Who is making this request? Used by API routes and server-rendered pages.

import { cookies } from "next/headers";
import { ApiError } from "./http";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
  verifySessionToken,
} from "./session-token";
import { getSessionUser } from "./users";
import type { Role, SessionUser } from "./types";

export async function startSession(userId: number): Promise<void> {
  const token = await signSessionToken(userId);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: (process.env.APP_URL ?? "").startsWith("https://"),
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/** The signed-in user, or null. Always checks the database so a disabled account stops working at once. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const id = await verifySessionToken(jar.get(SESSION_COOKIE)?.value);
  if (!id) return null;
  return getSessionUser(id);
}

export async function requireUser(...allowed: Role[]): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Please sign in.");
  if (allowed.length > 0 && !allowed.includes(user.role)) {
    throw new ApiError(403, "You do not have permission to do this.");
  }
  return user;
}

export { isStaff } from "./types";

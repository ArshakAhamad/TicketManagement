import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session-token";

// Only checks that the cookie holds a valid token. The database check (is the user still active?)
// happens in the API routes, because the middleware cannot reach SQL Server.
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const userId = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);

  if (pathname.startsWith("/api/")) {
    if (pathname === "/api/auth/login" || pathname === "/api/cron/run") return NextResponse.next();
    if (!userId) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    return NextResponse.next();
  }

  if (pathname === "/login") {
    return userId ? NextResponse.redirect(new URL("/", req.url)) : NextResponse.next();
  }
  if (!userId) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };

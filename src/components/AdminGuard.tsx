"use client";

import type { ReactNode } from "react";
import { useUser } from "./Shell";
import type { Role } from "@/lib/types";

export function RoleGuard({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const user = useUser();
  if (!roles.includes(user.role)) return <div className="empty">You do not have access to this page.</div>;
  return <>{children}</>;
}

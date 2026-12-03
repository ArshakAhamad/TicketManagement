import type { UserLite } from "@/lib/types";

export function Person({ user, empty = "Unassigned" }: { user: UserLite | null; empty?: string }) {
  if (!user) return <span className="muted">{empty}</span>;
  return (
    <span className="row" style={{ gap: 8, minWidth: 0 }}>
      <span className="avatar" aria-hidden="true">{user.initials}</span>
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.name}</span>
    </span>
  );
}

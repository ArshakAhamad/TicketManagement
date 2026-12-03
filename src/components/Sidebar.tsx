"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { api, fetcher, refreshTimer, errorMessage, refreshTickets } from "@/lib/client/api";
import { fmtClock } from "@/lib/format";
import { useNow } from "@/lib/client/hooks";
import { isStaff, type RunningTimer, type SessionUser } from "@/lib/types";
import { Icon } from "./Icon";
import { useToast } from "./Toast";

export function Sidebar({ user }: { user: SessionUser }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const staff = isStaff(user);
  const onTickets = pathname === "/";
  const assignee = sp.get("assignee");
  const createdBy = sp.get("createdBy");
  const status = sp.get("status");
  const plain = onTickets && !assignee && !createdBy && !status;

  const items: { href: string; label: string; icon: string; active: boolean }[] = [
    { href: "/", label: staff ? "All tickets" : "My tickets", icon: "ticket", active: plain },
  ];
  if (staff) items.push({ href: "/?assignee=me", label: "Assigned to me", icon: "user", active: onTickets && assignee === "me" });
  items.push({ href: "/?createdBy=me", label: "Created by me", icon: "edit", active: onTickets && createdBy === "me" });
  items.push({ href: "/?status=Done", label: "Closed", icon: "check", active: onTickets && status === "Done" });
  if (staff) items.push({ href: "/reports", label: "Time reports", icon: "chart", active: pathname === "/reports" });
  if (user.role === "admin") {
    items.push({ href: "/users", label: "Users and roles", icon: "users", active: pathname === "/users" });
    items.push({ href: "/automations", label: "Automations", icon: "bolt", active: pathname === "/automations" });
  }

  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark"><Icon name="ticket" size={18} /></span>
        <span className="brand-name">TicketDesk</span>
      </div>
      <nav className="nav" aria-label="Main">
        {items.map((i) => (
          <Link key={i.href} href={i.href} className={i.active ? "nav-item active" : "nav-item"} aria-current={i.active ? "page" : undefined}>
            <Icon name={i.icon} /> {i.label}
          </Link>
        ))}
      </nav>
      <div className="side-foot">
        {staff && <TimerPill />}
        <div className="user-chip">
          <span className="avatar avatar-md">{user.initials}</span>
          <div className="user-meta">
            <span className="user-name">{user.name}</span>
            <span className="user-role">{user.role}</span>
          </div>
        </div>
        <button
          className="btn btn-sm"
          onClick={async () => {
            await api("/api/auth/logout", { method: "POST" }).catch(() => {});
            window.location.href = "/login";
          }}
        >
          <Icon name="logout" /> Sign out
        </button>
      </div>
    </aside>
  );
}

function TimerPill() {
  const toast = useToast();
  const { data } = useSWR<{ timer: RunningTimer | null; __fetchedAt: number }>("/api/timer", fetcher, { refreshInterval: 60000 });
  const timer = data?.timer ?? null;
  const now = useNow(!!timer);
  if (!timer || !data) return null;
  const elapsed = timer.elapsedSeconds + Math.max(0, Math.floor((now - data.__fetchedAt) / 1000));

  return (
    <div className="timer-pill" role="status">
      <Icon name="timer" />
      <span className="timer-time">{fmtClock(elapsed)}</span>
      <Link href={`/?ticket=${timer.ticketId}`} title={timer.ticketTitle}>{timer.ticketCode}</Link>
      <button
        className="btn-stop"
        onClick={async () => {
          try {
            await api("/api/timer", { method: "DELETE" });
            await Promise.all([refreshTimer(), refreshTickets()]);
          } catch (err) {
            toast(errorMessage(err), "error");
          }
        }}
      >
        Stop
      </button>
    </div>
  );
}

// Small pure helpers used on both the server and in the browser.

import type { DueState, Status } from "./types";

/** "2d 3h", "5h 30m", "45m". Used for elapsed time. */
export function fmtDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${mm}m`;
  if (m > 0) return `${mm}m`;
  return s > 0 ? "<1m" : "0m";
}

/** "5h 30m". Used for logged work time, which is easier to read in hours. */
export function fmtHours(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return s > 0 ? "<1m" : "0m";
}

/** "05:30:12" */
export function fmtClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Today's date as YYYY-MM-DD in the given time zone. */
export function todayInTz(timeZone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function dueStateFor(dueDate: string | null, status: Status, today: string): DueState {
  if (status === "Done") return "done";
  if (!dueDate) return "none";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  return "ok";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-28" -> "Oct 28" */
export function fmtDate(date: string | null): string {
  if (!date) return "No date";
  const [, m, d] = date.split("-");
  const month = MONTHS[Number(m) - 1];
  return month ? `${month} ${Number(d)}` : date;
}

/** Escape % _ [ for a SQL LIKE pattern that uses ESCAPE '\'. */
export function escapeLike(input: string): string {
  return input.replace(/[\\%_[]/g, (c) => `\\${c}`);
}

export function ticketCode(id: number): string {
  return `TKT-${id}`;
}

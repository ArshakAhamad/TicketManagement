// Types shared by the server code, the API routes and the browser code.

export const STATUSES = ["Open", "In progress", "Waiting", "Done"] as const;
export type Status = (typeof STATUSES)[number];

export const PRIORITIES = ["Low", "Medium", "High"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ROLES = ["admin", "agent", "requester"] as const;
export type Role = (typeof ROLES)[number];

export interface SessionUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  initials: string;
}

/** Admins and agents work on tickets. Requesters only raise and follow their own. */
export function isStaff(user: { role: Role }): boolean {
  return user.role === "admin" || user.role === "agent";
}

export interface UserLite {
  id: number;
  name: string;
  initials: string;
}

export interface UserFull extends UserLite {
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
}

export interface Category {
  id: number;
  name: string;
  defaultAssigneeId: number | null;
}

export type DueState = "overdue" | "today" | "ok" | "done" | "none";

export interface TicketSummary {
  id: number;
  code: string; // TKT-1045
  parentId: number | null;
  title: string;
  status: Status;
  priority: Priority;
  category: { id: number; name: string } | null;
  requester: UserLite;
  assignee: UserLite | null;
  dueDate: string | null; // YYYY-MM-DD
  dueState: DueState;
  createdAt: string;
  closedAt: string | null;
  /** Seconds spent in any status except Done (for a Done ticket: time to complete). */
  openSeconds: number;
  /** Time logged on this ticket only. Includes a timer that is still running. */
  loggedSeconds: number;
  /** Time logged on this ticket plus all of its subtasks. */
  loggedTotalSeconds: number;
  subtaskCount: number;
  subtaskDone: number;
  commentCount: number;
  subtasks: TicketSummary[];
}

export interface StatusDuration {
  status: Status;
  seconds: number;
}

export interface CommentItem {
  id: number;
  body: string;
  createdAt: string;
  author: UserLite;
}

export interface AttachmentItem {
  id: number;
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: UserLite;
}

export interface TimeEntryItem {
  id: number;
  source: "timer" | "manual";
  seconds: number;
  startedAt: string;
  running: boolean;
  note: string | null;
  user: UserLite;
}

export interface TicketDetail extends TicketSummary {
  description: string;
  parent: { id: number; code: string; title: string } | null;
  comments: CommentItem[];
  attachments: AttachmentItem[];
  statusDurations: StatusDuration[];
  timeEntries: TimeEntryItem[];
  canEdit: boolean;
}

export interface RunningTimer {
  entryId: number;
  ticketId: number;
  ticketCode: string;
  ticketTitle: string;
  startedAt: string;
  /** Seconds the timer had been running when the server answered. */
  elapsedSeconds: number;
}

export interface AutomationRule {
  code: string;
  name: string;
  isEnabled: boolean;
}

export interface TimeReport {
  from: string;
  to: string;
  byPerson: { userId: number; name: string; seconds: number; entries: number }[];
  byCategory: {
    category: string;
    ticketsClosed: number;
    avgCloseSeconds: number | null;
    loggedSeconds: number;
  }[];
  topTickets: { id: number; code: string; title: string; seconds: number }[];
}

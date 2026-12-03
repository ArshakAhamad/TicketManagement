// Tickets and subtasks: reading, creating, changing and deleting.
// A subtask is a ticket row whose ParentId points at another ticket (one level only).

import { db, transaction, P, type Db, type SqlParam } from "./db";
import { ApiError } from "./http";
import { getAccess } from "./access";
import { computeStatusDurations, type HistoryRow } from "./time";
import { dueStateFor, escapeLike, initials, ticketCode, todayInTz } from "./format";
import { afterStatusChanged, afterTicketCreated, notifyAssigned, notifyComment } from "./automation";
import { removeStoredFiles } from "./attachments";
import { isStaff } from "./types";
import type {
  AttachmentItem,
  CommentItem,
  Priority,
  SessionUser,
  Status,
  TicketDetail,
  TicketSummary,
  TimeEntryItem,
} from "./types";

// ------------------------------------------------------------------ SQL fragments

interface TicketRow {
  Id: number;
  ParentId: number | null;
  Title: string;
  Status: Status;
  Priority: Priority;
  CategoryId: number | null;
  CategoryName: string | null;
  RequesterId: number;
  RequesterName: string;
  AssigneeId: number | null;
  AssigneeName: string | null;
  DueDate: string | null;
  CreatedAt: Date;
  ClosedAt: Date | null;
  CommentCount: number;
  NowUtc: Date;
}

const TICKET_COLUMNS = `
  t.Id, t.ParentId, t.Title, t.Status, t.Priority,
  t.CategoryId, c.Name AS CategoryName,
  t.RequesterId, ru.Name AS RequesterName,
  t.AssigneeId, au.Name AS AssigneeName,
  CONVERT(CHAR(10), t.DueDate, 23) AS DueDate,
  t.CreatedAt, t.ClosedAt,
  (SELECT COUNT(*) FROM dbo.Comments cm WHERE cm.TicketId = t.Id) AS CommentCount,
  SYSUTCDATETIME() AS NowUtc`;

const TICKET_FROM = `
  FROM dbo.Tickets t
  LEFT JOIN dbo.Categories c ON c.Id = t.CategoryId
  JOIN dbo.Users ru ON ru.Id = t.RequesterId
  LEFT JOIN dbo.Users au ON au.Id = t.AssigneeId`;

/** A list of whole numbers from the database, safe to place inside IN (...). */
function intList(ids: number[]): string {
  if (!ids.every((n) => Number.isInteger(n))) throw new Error("intList received a non-integer");
  return ids.join(",");
}

const today = () => todayInTz(process.env.APP_TIMEZONE ?? "UTC");

// ------------------------------------------------------------- loading helpers

async function loadHistory(ids: number[]): Promise<Map<number, HistoryRow[]>> {
  const map = new Map<number, HistoryRow[]>();
  if (ids.length === 0) return map;
  const rows = await db.query<{ TicketId: number; ToStatus: Status; ChangedAt: Date }>(
    `SELECT TicketId, ToStatus, ChangedAt FROM dbo.StatusHistory
     WHERE TicketId IN (${intList(ids)}) ORDER BY TicketId, ChangedAt, Id`,
  );
  for (const r of rows) {
    const list = map.get(r.TicketId) ?? [];
    list.push({ toStatus: r.ToStatus, changedAt: r.ChangedAt });
    map.set(r.TicketId, list);
  }
  return map;
}

/** Seconds logged per ticket, counting any timer that is still running. */
async function loadLogged(ids: number[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (ids.length === 0) return map;
  const rows = await db.query<{ TicketId: number; Total: number }>(
    `SELECT TicketId,
            SUM(CASE WHEN EndedAt IS NULL AND Source = N'timer'
                     THEN DATEDIFF(SECOND, StartedAt, SYSUTCDATETIME())
                     ELSE Seconds END) AS Total
     FROM dbo.TimeEntries WHERE TicketId IN (${intList(ids)}) GROUP BY TicketId`,
  );
  for (const r of rows) map.set(r.TicketId, Number(r.Total));
  return map;
}

interface BuildContext {
  today: string;
  now: Date;
  history: Map<number, HistoryRow[]>;
  logged: Map<number, number>;
}

function buildSummary(row: TicketRow, ctx: BuildContext, subtasks: TicketSummary[]): TicketSummary {
  const history = ctx.history.get(row.Id) ?? [{ toStatus: row.Status, changedAt: row.CreatedAt }];
  const { openSeconds } = computeStatusDurations(history, ctx.now);
  const own = ctx.logged.get(row.Id) ?? 0;
  return {
    id: row.Id,
    code: ticketCode(row.Id),
    parentId: row.ParentId,
    title: row.Title,
    status: row.Status,
    priority: row.Priority,
    category: row.CategoryId !== null ? { id: row.CategoryId, name: row.CategoryName ?? "" } : null,
    requester: { id: row.RequesterId, name: row.RequesterName, initials: initials(row.RequesterName) },
    assignee:
      row.AssigneeId !== null
        ? { id: row.AssigneeId, name: row.AssigneeName ?? "", initials: initials(row.AssigneeName ?? "") }
        : null,
    dueDate: row.DueDate,
    dueState: dueStateFor(row.DueDate, row.Status, ctx.today),
    createdAt: row.CreatedAt.toISOString(),
    closedAt: row.ClosedAt ? row.ClosedAt.toISOString() : null,
    openSeconds,
    loggedSeconds: own,
    loggedTotalSeconds: own + subtasks.reduce((sum, s) => sum + s.loggedSeconds, 0),
    subtaskCount: subtasks.length,
    subtaskDone: subtasks.filter((s) => s.status === "Done").length,
    commentCount: row.CommentCount,
    subtasks,
  };
}

// ------------------------------------------------------------------ access checks

async function assertAssignable(userId: number): Promise<void> {
  const rows = await db.query(
    `SELECT Id FROM dbo.Users WHERE Id = @id AND IsActive = 1 AND Role IN (N'admin', N'agent')`,
    { id: P.int(userId) },
  );
  if (rows.length === 0) throw new ApiError(400, "That person cannot be assigned tickets.");
}

async function assertCategory(categoryId: number): Promise<void> {
  const rows = await db.query(`SELECT Id FROM dbo.Categories WHERE Id = @id`, { id: P.int(categoryId) });
  if (rows.length === 0) throw new ApiError(400, "That category does not exist.");
}

/** Run follow-up work (emails, automations) without letting a failure undo the user's change. */
async function afterwards(label: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (err) {
    console.error(`[tickets] ${label} failed:`, err);
  }
}

// ---------------------------------------------------------------------- listing

export interface TicketFilters {
  q?: string;
  categoryId?: number;
  priority?: Priority;
  status?: Status;
  /** A user id, or "none" for unassigned. */
  assignee?: number | "none";
  /** Only tickets raised by this user. */
  requesterId?: number;
}

export async function listTickets(user: SessionUser, f: TicketFilters): Promise<TicketSummary[]> {
  const params: Record<string, SqlParam> = {};
  const where = ["t.ParentId IS NULL"];

  if (!isStaff(user)) {
    where.push("t.RequesterId = @uid");
    params.uid = P.int(user.id);
  }
  if (f.requesterId !== undefined) {
    where.push("t.RequesterId = @requester");
    params.requester = P.int(f.requesterId);
  }
  if (f.categoryId !== undefined) {
    where.push("t.CategoryId = @cat");
    params.cat = P.int(f.categoryId);
  }
  if (f.priority) {
    where.push("t.Priority = @prio");
    params.prio = P.str(f.priority, 10);
  }
  if (f.status) {
    where.push("t.Status = @status");
    params.status = P.str(f.status, 20);
  }
  if (f.assignee === "none") {
    where.push("t.AssigneeId IS NULL");
  } else if (typeof f.assignee === "number") {
    where.push("t.AssigneeId = @assignee");
    params.assignee = P.int(f.assignee);
  }
  const q = f.q?.trim();
  if (q) {
    const pattern = `%${escapeLike(q.slice(0, 100))}%`;
    params.like = P.str(pattern, 210);
    const digits = q.replace(/^tkt-/i, "");
    let idMatch = "";
    if (/^\d{1,9}$/.test(digits)) {
      params.exactId = P.int(Number(digits));
      idMatch = " OR t.Id = @exactId";
    }
    where.push(
      `(t.Title LIKE @like ESCAPE '\\'${idMatch}
        OR EXISTS (SELECT 1 FROM dbo.Tickets s WHERE s.ParentId = t.Id AND s.Title LIKE @like ESCAPE '\\'))`,
    );
  }

  const parents = await db.query<TicketRow>(
    `SELECT TOP (500) ${TICKET_COLUMNS} ${TICKET_FROM}
     WHERE ${where.join(" AND ")}
     ORDER BY CASE t.Priority WHEN N'High' THEN 0 WHEN N'Medium' THEN 1 ELSE 2 END,
              CASE WHEN t.DueDate IS NULL THEN 1 ELSE 0 END, t.DueDate, t.Id DESC`,
    params,
  );
  if (parents.length === 0) return [];

  const parentIds = parents.map((p) => p.Id);
  const subRows = await db.query<TicketRow>(
    `SELECT ${TICKET_COLUMNS} ${TICKET_FROM} WHERE t.ParentId IN (${intList(parentIds)}) ORDER BY t.Id`,
  );
  const allIds = [...parentIds, ...subRows.map((s) => s.Id)];
  const [history, logged] = await Promise.all([loadHistory(allIds), loadLogged(allIds)]);
  const ctx: BuildContext = { today: today(), now: parents[0].NowUtc, history, logged };

  const subsByParent = new Map<number, TicketSummary[]>();
  for (const row of subRows) {
    const list = subsByParent.get(row.ParentId as number) ?? [];
    list.push(buildSummary(row, ctx, []));
    subsByParent.set(row.ParentId as number, list);
  }
  return parents.map((row) => buildSummary(row, ctx, subsByParent.get(row.Id) ?? []));
}

// ----------------------------------------------------------------------- detail

export async function getTicketDetail(user: SessionUser, ticketId: number): Promise<TicketDetail> {
  await getAccess(user, ticketId);

  const rows = await db.query<TicketRow & { Description: string | null }>(
    `SELECT ${TICKET_COLUMNS}, t.Description AS Description ${TICKET_FROM} WHERE t.Id = @id`,
    { id: P.int(ticketId) },
  );
  const row = rows[0];
  if (!row) throw new ApiError(404, "Ticket not found.");

  const subRows =
    row.ParentId === null
      ? await db.query<TicketRow>(
          `SELECT ${TICKET_COLUMNS} ${TICKET_FROM} WHERE t.ParentId = @id ORDER BY t.Id`,
          { id: P.int(ticketId) },
        )
      : [];

  const ids = [ticketId, ...subRows.map((s) => s.Id)];
  const [history, logged] = await Promise.all([loadHistory(ids), loadLogged(ids)]);
  const ctx: BuildContext = { today: today(), now: row.NowUtc, history, logged };
  const subtasks = subRows.map((s) => buildSummary(s, ctx, []));
  const summary = buildSummary(row, ctx, subtasks);

  const own = history.get(ticketId) ?? [{ toStatus: row.Status, changedAt: row.CreatedAt }];
  const { durations } = computeStatusDurations(own, ctx.now);

  const [commentRows, attachmentRows, timeRows, parentRows] = await Promise.all([
    db.query<{ Id: number; Body: string; CreatedAt: Date; UserId: number; Name: string }>(
      `SELECT cm.Id, cm.Body, cm.CreatedAt, cm.UserId, u.Name
       FROM dbo.Comments cm JOIN dbo.Users u ON u.Id = cm.UserId
       WHERE cm.TicketId = @id ORDER BY cm.CreatedAt, cm.Id`,
      { id: P.int(ticketId) },
    ),
    db.query<{ Id: number; FileName: string; SizeBytes: number | string; CreatedAt: Date; UserId: number; Name: string }>(
      `SELECT a.Id, a.FileName, a.SizeBytes, a.CreatedAt, a.UserId, u.Name
       FROM dbo.Attachments a JOIN dbo.Users u ON u.Id = a.UserId
       WHERE a.TicketId = @id ORDER BY a.CreatedAt, a.Id`,
      { id: P.int(ticketId) },
    ),
    db.query<{
      Id: number;
      Source: "timer" | "manual";
      EffSeconds: number;
      StartedAt: Date;
      Running: number;
      Note: string | null;
      UserId: number;
      Name: string;
    }>(
      `SELECT TOP (50) te.Id, te.Source, te.StartedAt, te.Note, te.UserId, u.Name,
              CASE WHEN te.EndedAt IS NULL AND te.Source = N'timer' THEN 1 ELSE 0 END AS Running,
              CASE WHEN te.EndedAt IS NULL AND te.Source = N'timer'
                   THEN DATEDIFF(SECOND, te.StartedAt, SYSUTCDATETIME()) ELSE te.Seconds END AS EffSeconds
       FROM dbo.TimeEntries te JOIN dbo.Users u ON u.Id = te.UserId
       WHERE te.TicketId = @id ORDER BY te.StartedAt DESC, te.Id DESC`,
      { id: P.int(ticketId) },
    ),
    row.ParentId !== null
      ? db.query<{ Id: number; Title: string }>(`SELECT Id, Title FROM dbo.Tickets WHERE Id = @id`, {
          id: P.int(row.ParentId),
        })
      : Promise.resolve([] as { Id: number; Title: string }[]),
  ]);

  const comments: CommentItem[] = commentRows.map((c) => ({
    id: c.Id,
    body: c.Body,
    createdAt: c.CreatedAt.toISOString(),
    author: { id: c.UserId, name: c.Name, initials: initials(c.Name) },
  }));
  const attachments: AttachmentItem[] = attachmentRows.map((a) => ({
    id: a.Id,
    fileName: a.FileName,
    sizeBytes: Number(a.SizeBytes),
    createdAt: a.CreatedAt.toISOString(),
    uploadedBy: { id: a.UserId, name: a.Name, initials: initials(a.Name) },
  }));
  const timeEntries: TimeEntryItem[] = timeRows.map((t) => ({
    id: t.Id,
    source: t.Source,
    seconds: Number(t.EffSeconds),
    startedAt: t.StartedAt.toISOString(),
    running: t.Running === 1,
    note: t.Note,
    user: { id: t.UserId, name: t.Name, initials: initials(t.Name) },
  }));

  const parent = parentRows[0]
    ? { id: parentRows[0].Id, code: ticketCode(parentRows[0].Id), title: parentRows[0].Title }
    : null;

  return {
    ...summary,
    description: row.Description ?? "",
    parent,
    comments,
    attachments,
    statusDurations: durations,
    timeEntries,
    canEdit: isStaff(user),
  };
}

// --------------------------------------------------------------------- creating

export interface CreateTicketInput {
  title: string;
  description?: string | null;
  priority: Priority;
  categoryId?: number | null;
  assigneeId?: number | null;
  dueDate?: string | null;
  parentId?: number | null;
}

export async function createTicket(user: SessionUser, input: CreateTicketInput): Promise<number> {
  const staff = isStaff(user);
  let requesterId = user.id;
  let categoryId = input.categoryId ?? null;
  const assigneeId = staff ? (input.assigneeId ?? null) : null;

  if (input.parentId) {
    if (!staff) throw new ApiError(403, "Only the support team can add subtasks.");
    const parent = await getAccess(user, input.parentId);
    if (parent.ParentId !== null) throw new ApiError(400, "A subtask cannot have its own subtasks.");
    requesterId = parent.RequesterId;
    categoryId = null;
  }
  if (assigneeId !== null) await assertAssignable(assigneeId);
  if (categoryId !== null) await assertCategory(categoryId);

  const id = await transaction(async (tx) => {
    const rows = await tx.query<{ Id: number }>(
      `INSERT INTO dbo.Tickets (ParentId, Title, Description, Status, Priority, CategoryId, RequesterId, AssigneeId, DueDate)
       OUTPUT INSERTED.Id
       VALUES (@parentId, @title, @description, N'Open', @priority, @categoryId, @requesterId, @assigneeId, CAST(@due AS DATE))`,
      {
        parentId: P.int(input.parentId ?? null),
        title: P.str(input.title.trim(), 250),
        description: P.str(input.description?.trim() || null),
        priority: P.str(input.priority, 10),
        categoryId: P.int(categoryId),
        requesterId: P.int(requesterId),
        assigneeId: P.int(assigneeId),
        due: P.str(input.dueDate ?? null, 10),
      },
    );
    const newId = rows[0].Id;
    await tx.exec(
      `INSERT INTO dbo.StatusHistory (TicketId, FromStatus, ToStatus, ChangedBy) VALUES (@id, NULL, N'Open', @by)`,
      { id: P.int(newId), by: P.int(user.id) },
    );
    return newId;
  });

  await afterwards("afterTicketCreated", () => afterTicketCreated(id, user.id));
  return id;
}

// --------------------------------------------------------------------- updating

export interface UpdateTicketInput {
  title?: string;
  description?: string | null;
  status?: Status;
  priority?: Priority;
  categoryId?: number | null;
  assigneeId?: number | null;
  dueDate?: string | null;
}

/** Stops every running timer on a ticket (used when the ticket is closed). */
async function stopTimersForTicket(conn: Db, ticketId: number): Promise<void> {
  await conn.exec(
    `DECLARE @now DATETIME2(0) = SYSUTCDATETIME();
     UPDATE dbo.TimeEntries
     SET EndedAt = @now, Seconds = DATEDIFF(SECOND, StartedAt, @now)
     WHERE TicketId = @id AND EndedAt IS NULL AND Source = N'timer'`,
    { id: P.int(ticketId) },
  );
}

export async function updateTicket(user: SessionUser, ticketId: number, patch: UpdateTicketInput): Promise<void> {
  const current = await getAccess(user, ticketId, { edit: true });

  if (patch.assigneeId !== undefined && patch.assigneeId !== null) await assertAssignable(patch.assigneeId);
  if (patch.categoryId !== undefined && patch.categoryId !== null) {
    if (current.ParentId !== null) throw new ApiError(400, "Subtasks do not have a category.");
    await assertCategory(patch.categoryId);
  }

  const sets: string[] = ["UpdatedAt = SYSUTCDATETIME()"];
  const params: Record<string, SqlParam> = { id: P.int(ticketId) };

  if (patch.title !== undefined) {
    sets.push("Title = @title");
    params.title = P.str(patch.title.trim(), 250);
  }
  if (patch.description !== undefined) {
    sets.push("Description = @description");
    params.description = P.str(patch.description?.trim() || null);
  }
  if (patch.priority !== undefined) {
    sets.push("Priority = @priority");
    params.priority = P.str(patch.priority, 10);
  }
  if (patch.categoryId !== undefined) {
    sets.push("CategoryId = @categoryId");
    params.categoryId = P.int(patch.categoryId);
  }
  if (patch.assigneeId !== undefined) {
    sets.push("AssigneeId = @assigneeId");
    params.assigneeId = P.int(patch.assigneeId);
  }
  if (patch.dueDate !== undefined) {
    // A new due date earns a fresh overdue alert.
    sets.push("DueDate = CAST(@due AS DATE)", "DueAlertSentAt = NULL");
    params.due = P.str(patch.dueDate, 10);
  }
  const statusChanged = patch.status !== undefined && patch.status !== current.Status;
  if (statusChanged) {
    sets.push("Status = @status", patch.status === "Done" ? "ClosedAt = SYSUTCDATETIME()" : "ClosedAt = NULL");
    params.status = P.str(patch.status as Status, 20);
  }

  await transaction(async (tx) => {
    await tx.exec(`UPDATE dbo.Tickets SET ${sets.join(", ")} WHERE Id = @id`, params);
    if (statusChanged) {
      await tx.exec(
        `INSERT INTO dbo.StatusHistory (TicketId, FromStatus, ToStatus, ChangedBy) VALUES (@id, @from, @to, @by)`,
        { id: P.int(ticketId), from: P.str(current.Status, 20), to: P.str(patch.status as Status, 20), by: P.int(user.id) },
      );
      if (patch.status === "Done") await stopTimersForTicket(tx, ticketId);
    }
  });

  if (statusChanged) {
    await afterwards("afterStatusChanged", () => afterStatusChanged(ticketId, patch.status as Status));
  }
  if (patch.assigneeId !== undefined && patch.assigneeId !== current.AssigneeId) {
    await afterwards("notifyAssigned", () => notifyAssigned(ticketId, patch.assigneeId ?? null, user.id));
  }
}

// --------------------------------------------------------------------- deleting

export async function deleteTicket(user: SessionUser, ticketId: number): Promise<void> {
  if (user.role !== "admin") throw new ApiError(403, "Only an admin can delete tickets.");
  await getAccess(user, ticketId);

  const files = await db.query<{ StoredName: string }>(
    `SELECT a.StoredName FROM dbo.Attachments a
     WHERE a.TicketId = @id OR a.TicketId IN (SELECT Id FROM dbo.Tickets WHERE ParentId = @id)`,
    { id: P.int(ticketId) },
  );

  await transaction(async (tx) => {
    // Subtasks first: their own history, comments, files and time entries are removed with them.
    await tx.exec(`DELETE FROM dbo.Tickets WHERE ParentId = @id`, { id: P.int(ticketId) });
    await tx.exec(`DELETE FROM dbo.Tickets WHERE Id = @id`, { id: P.int(ticketId) });
  });

  await afterwards("removeStoredFiles", () => removeStoredFiles(files.map((f) => f.StoredName)));
}

// --------------------------------------------------------------------- comments

export async function addComment(user: SessionUser, ticketId: number, body: string): Promise<void> {
  await getAccess(user, ticketId);
  await db.exec(`INSERT INTO dbo.Comments (TicketId, UserId, Body) VALUES (@t, @u, @body)`, {
    t: P.int(ticketId),
    u: P.int(user.id),
    body: P.str(body.trim()),
  });
  await db.exec(`UPDATE dbo.Tickets SET UpdatedAt = SYSUTCDATETIME() WHERE Id = @id`, { id: P.int(ticketId) });
  await afterwards("notifyComment", () => notifyComment(ticketId, user.id, user.name, body.trim()));
}


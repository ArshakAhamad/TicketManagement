// Time tracking: a start/stop timer (one running timer per person) and manually added time.

import { db, transaction, P } from "./db";
import { ApiError } from "./http";
import { getAccess } from "./access";
import { ticketCode } from "./format";
import { isStaff, type RunningTimer, type SessionUser } from "./types";

function requireStaff(user: SessionUser) {
  if (!isStaff(user)) throw new ApiError(403, "Only the support team can track time.");
}

export async function getRunningTimer(userId: number): Promise<RunningTimer | null> {
  const rows = await db.query<{ Id: number; TicketId: number; Title: string; StartedAt: Date; Elapsed: number }>(
    `SELECT TOP (1) te.Id, te.TicketId, t.Title, te.StartedAt,
            DATEDIFF(SECOND, te.StartedAt, SYSUTCDATETIME()) AS Elapsed
     FROM dbo.TimeEntries te JOIN dbo.Tickets t ON t.Id = te.TicketId
     WHERE te.UserId = @u AND te.EndedAt IS NULL AND te.Source = N'timer'`,
    { u: P.int(userId) },
  );
  const r = rows[0];
  if (!r) return null;
  return {
    entryId: r.Id,
    ticketId: r.TicketId,
    ticketCode: ticketCode(r.TicketId),
    ticketTitle: r.Title,
    startedAt: r.StartedAt.toISOString(),
    elapsedSeconds: Math.max(0, Number(r.Elapsed)),
  };
}

/** Starts a timer on a ticket. A timer already running somewhere else is stopped first. */
export async function startTimer(user: SessionUser, ticketId: number): Promise<void> {
  requireStaff(user);
  const ticket = await getAccess(user, ticketId, { edit: true });
  if (ticket.Status === "Done") throw new ApiError(400, "This ticket is done. Reopen it to track more time.");

  let inserted = 0;
  try {
    await transaction(async (tx) => {
      const rows = await tx.query<{ n: number }>(
      `DECLARE @now DATETIME2(0) = SYSUTCDATETIME();
       UPDATE dbo.TimeEntries
       SET EndedAt = @now, Seconds = DATEDIFF(SECOND, StartedAt, @now)
       WHERE UserId = @u AND EndedAt IS NULL AND Source = N'timer';
       INSERT INTO dbo.TimeEntries (TicketId, UserId, StartedAt, Source)
       SELECT @t, @u, @now, N'timer'
       WHERE EXISTS (SELECT 1 FROM dbo.Tickets WHERE Id = @t AND Status <> N'Done');
       SELECT @@ROWCOUNT AS n;`,
        { u: P.int(user.id), t: P.int(ticketId) },
      );
      inserted = rows[0]?.n ?? 0;
    });
  } catch (err) {
    const n = (err as { number?: number }).number;
    if (n === 2601 || n === 2627) throw new ApiError(409, "A timer is already starting. Try again.");
    throw err;
  }
  if (inserted === 0) throw new ApiError(400, "This ticket is done. Reopen it to track more time.");
}

export async function stopTimer(user: SessionUser): Promise<void> {
  requireStaff(user);
  await db.exec(
    `DECLARE @now DATETIME2(0) = SYSUTCDATETIME();
     UPDATE dbo.TimeEntries
     SET EndedAt = @now, Seconds = DATEDIFF(SECOND, StartedAt, @now)
     WHERE UserId = @u AND EndedAt IS NULL AND Source = N'timer'`,
    { u: P.int(user.id) },
  );
}

export async function addManualTime(
  user: SessionUser,
  ticketId: number,
  seconds: number,
  note: string | null,
): Promise<void> {
  requireStaff(user);
  await getAccess(user, ticketId, { edit: true });
  await db.exec(
    `DECLARE @now DATETIME2(0) = SYSUTCDATETIME();
     INSERT INTO dbo.TimeEntries (TicketId, UserId, StartedAt, EndedAt, Seconds, Note, Source)
     VALUES (@t, @u, @now, @now, @s, @note, N'manual')`,
    { t: P.int(ticketId), u: P.int(user.id), s: P.int(seconds), note: P.str(note?.trim() || null, 250) },
  );
}

export async function deleteTimeEntry(user: SessionUser, entryId: number): Promise<void> {
  requireStaff(user);
  const rows = await db.query<{ UserId: number }>(`SELECT UserId FROM dbo.TimeEntries WHERE Id = @id`, {
    id: P.int(entryId),
  });
  const row = rows[0];
  if (!row) throw new ApiError(404, "Time entry not found.");
  if (row.UserId !== user.id && user.role !== "admin") {
    throw new ApiError(403, "You can only remove your own time entries.");
  }
  await db.exec(`DELETE FROM dbo.TimeEntries WHERE Id = @id`, { id: P.int(entryId) });
}

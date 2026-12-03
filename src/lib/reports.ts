// Time report: who logged how much, how long tickets take to close per category, and the biggest tickets.
// Dates are whole days in UTC.

import { db, P } from "./db";
import { ticketCode } from "./format";
import type { TimeReport } from "./types";

// Seconds of one time entry, counting a timer that is still running.
const EFFECTIVE_SECONDS = `CASE WHEN te.EndedAt IS NULL AND te.Source = N'timer'
                                 THEN DATEDIFF(SECOND, te.StartedAt, SYSUTCDATETIME())
                                 ELSE te.Seconds END`;

const IN_RANGE = `te.StartedAt >= CAST(@from AS DATETIME2(0))
                  AND te.StartedAt < DATEADD(DAY, 1, CAST(@to AS DATETIME2(0)))`;

export async function timeReport(from: string, to: string): Promise<TimeReport> {
  const range = { from: P.str(from, 10), to: P.str(to, 10) };

  const [people, closed, logged, top] = await Promise.all([
    db.query<{ UserId: number; Name: string; TotalSeconds: number; Entries: number }>(
      `SELECT u.Id AS UserId, u.Name, SUM(${EFFECTIVE_SECONDS}) AS TotalSeconds, COUNT(*) AS Entries
       FROM dbo.TimeEntries te JOIN dbo.Users u ON u.Id = te.UserId
       WHERE ${IN_RANGE}
       GROUP BY u.Id, u.Name
       ORDER BY TotalSeconds DESC`,
      range,
    ),
    db.query<{ Category: string; Closed: number; AvgSeconds: number | null }>(
      `SELECT COALESCE(c.Name, N'No category') AS Category, COUNT(*) AS Closed,
              AVG(DATEDIFF(SECOND, t.CreatedAt, t.ClosedAt)) AS AvgSeconds
       FROM dbo.Tickets t LEFT JOIN dbo.Categories c ON c.Id = t.CategoryId
       WHERE t.ParentId IS NULL AND t.Status = N'Done'
         AND t.ClosedAt >= CAST(@from AS DATETIME2(0))
         AND t.ClosedAt < DATEADD(DAY, 1, CAST(@to AS DATETIME2(0)))
       GROUP BY COALESCE(c.Name, N'No category')`,
      range,
    ),
    db.query<{ Category: string; TotalSeconds: number }>(
      `SELECT COALESCE(c.Name, N'No category') AS Category, SUM(${EFFECTIVE_SECONDS}) AS TotalSeconds
       FROM dbo.TimeEntries te
       JOIN dbo.Tickets t ON t.Id = te.TicketId
       LEFT JOIN dbo.Tickets p ON p.Id = t.ParentId
       LEFT JOIN dbo.Categories c ON c.Id = COALESCE(t.CategoryId, p.CategoryId)
       WHERE ${IN_RANGE}
       GROUP BY COALESCE(c.Name, N'No category')`,
      range,
    ),
    db.query<{ Id: number; Title: string; TotalSeconds: number }>(
      `SELECT TOP (10) r.Id, r.Title, SUM(${EFFECTIVE_SECONDS}) AS TotalSeconds
       FROM dbo.TimeEntries te
       JOIN dbo.Tickets t ON t.Id = te.TicketId
       JOIN dbo.Tickets r ON r.Id = COALESCE(t.ParentId, t.Id)
       WHERE ${IN_RANGE}
       GROUP BY r.Id, r.Title
       ORDER BY TotalSeconds DESC`,
      range,
    ),
  ]);

  const categories = new Map<string, { ticketsClosed: number; avgCloseSeconds: number | null; loggedSeconds: number }>();
  for (const r of closed) {
    categories.set(r.Category, {
      ticketsClosed: Number(r.Closed),
      avgCloseSeconds: r.AvgSeconds === null ? null : Number(r.AvgSeconds),
      loggedSeconds: 0,
    });
  }
  for (const r of logged) {
    const entry = categories.get(r.Category) ?? { ticketsClosed: 0, avgCloseSeconds: null, loggedSeconds: 0 };
    entry.loggedSeconds = Number(r.TotalSeconds);
    categories.set(r.Category, entry);
  }

  return {
    from,
    to,
    byPerson: people.map((p) => ({
      userId: p.UserId,
      name: p.Name,
      seconds: Number(p.TotalSeconds),
      entries: Number(p.Entries),
    })),
    byCategory: [...categories.entries()]
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.loggedSeconds - a.loggedSeconds || a.category.localeCompare(b.category)),
    topTickets: top.map((t) => ({ id: t.Id, code: ticketCode(t.Id), title: t.Title, seconds: Number(t.TotalSeconds) })),
  };
}

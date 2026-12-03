// Time-in-status calculation. Pure functions, covered by tests/time.test.ts.

import type { Status, StatusDuration } from "./types";

export interface HistoryRow {
  toStatus: Status;
  changedAt: Date;
}

/**
 * Turns the list of status changes into "how long did the ticket spend in each status".
 *
 * - Each change starts a period that lasts until the next change (or until `now` for the last one).
 * - Time spent in Done is not counted, so a ticket that is closed and later reopened does not
 *   keep growing while it sits closed.
 * - `openSeconds` is the sum of all counted periods. For a Done ticket this is the time it took to complete.
 */
export function computeStatusDurations(
  history: HistoryRow[],
  now: Date,
): { durations: StatusDuration[]; openSeconds: number } {
  const rows = [...history].sort((a, b) => a.changedAt.getTime() - b.changedAt.getTime());
  const totals = new Map<Status, number>();
  const order: Status[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.toStatus === "Done") continue;
    const end = i + 1 < rows.length ? rows[i + 1].changedAt : now;
    const seconds = Math.max(0, Math.floor((end.getTime() - row.changedAt.getTime()) / 1000));
    if (!totals.has(row.toStatus)) order.push(row.toStatus);
    totals.set(row.toStatus, (totals.get(row.toStatus) ?? 0) + seconds);
  }

  const durations = order.map((status) => ({ status, seconds: totals.get(status) ?? 0 }));
  const openSeconds = durations.reduce((sum, d) => sum + d.seconds, 0);
  return { durations, openSeconds };
}

// Who may see or change a ticket.

import { db, P, type Db } from "./db";
import { ApiError } from "./http";
import { isStaff, type SessionUser, type Status } from "./types";

export interface AccessRow {
  Id: number;
  ParentId: number | null;
  RequesterId: number;
  AssigneeId: number | null;
  Status: Status;
  Title: string;
}

/**
 * Loads the minimum needed to decide whether this person may touch the ticket.
 * People who may not see a ticket get "not found", so ticket numbers cannot be probed.
 * Admins and agents see everything. Requesters see only tickets they raised, and cannot change them.
 */
export async function getAccess(
  user: SessionUser,
  ticketId: number,
  opts: { edit?: boolean } = {},
  conn: Db = db,
): Promise<AccessRow> {
  const rows = await conn.query<AccessRow>(
    `SELECT Id, ParentId, RequesterId, AssigneeId, Status, Title FROM dbo.Tickets WHERE Id = @id`,
    { id: P.int(ticketId) },
  );
  const ticket = rows[0];
  if (!ticket) throw new ApiError(404, "Ticket not found.");
  if (!isStaff(user)) {
    if (ticket.RequesterId !== user.id) throw new ApiError(404, "Ticket not found.");
    if (opts.edit) throw new ApiError(403, "Only the support team can change tickets.");
  }
  return ticket;
}

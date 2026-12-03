// The three phase 1 automations plus the assignment and comment emails.
// Each rule is fixed in code; admins can switch the three rules on or off.

import { db, P } from "./db";
import { queueEmail, ticketUrl } from "./mail";
import { ticketCode, todayInTz } from "./format";
import type { AutomationRule } from "./types";

export const RULES = {
  statusDone: "status_done_notify_requester",
  assignByCategory: "assign_by_category",
  duePassed: "due_passed_notify_assignee",
} as const;

export async function listRules(): Promise<AutomationRule[]> {
  const rows = await db.query<{ Code: string; Name: string; IsEnabled: boolean }>(
    `SELECT Code, Name, IsEnabled FROM dbo.AutomationRules ORDER BY Id`,
  );
  return rows.map((r) => ({ code: r.Code, name: r.Name, isEnabled: r.IsEnabled }));
}

export async function setRuleEnabled(code: string, isEnabled: boolean): Promise<boolean> {
  const changed = await db.exec(`UPDATE dbo.AutomationRules SET IsEnabled = @on WHERE Code = @code`, {
    on: P.bool(isEnabled),
    code: P.str(code, 60),
  });
  return changed > 0;
}

async function ruleEnabled(code: string): Promise<boolean> {
  const rows = await db.query<{ IsEnabled: boolean }>(
    `SELECT IsEnabled FROM dbo.AutomationRules WHERE Code = @code`,
    { code: P.str(code, 60) },
  );
  return rows[0]?.IsEnabled === true;
}

interface PersonRow {
  Id: number;
  Name: string;
  Email: string;
}

async function activePerson(userId: number | null): Promise<PersonRow | null> {
  if (userId === null) return null;
  const rows = await db.query<PersonRow>(`SELECT Id, Name, Email FROM dbo.Users WHERE Id = @id AND IsActive = 1`, {
    id: P.int(userId),
  });
  return rows[0] ?? null;
}

async function ticketTitle(ticketId: number): Promise<string> {
  const rows = await db.query<{ Title: string }>(`SELECT Title FROM dbo.Tickets WHERE Id = @id`, { id: P.int(ticketId) });
  return rows[0]?.Title ?? "";
}

/** Email the new assignee. Does nothing when people assign a ticket to themselves. */
export async function notifyAssigned(ticketId: number, assigneeId: number | null, actorId: number): Promise<void> {
  if (assigneeId === null || assigneeId === actorId) return;
  const person = await activePerson(assigneeId);
  if (!person) return;
  const title = await ticketTitle(ticketId);
  await queueEmail({
    to: person.Email,
    subject: `${ticketCode(ticketId)} assigned to you: ${title}`,
    text: `Hello ${person.Name},\n\nThe ticket "${title}" (${ticketCode(ticketId)}) has been assigned to you.\n\nOpen it here: ${ticketUrl(ticketId)}\n`,
  });
}

/** Rule: a new ticket without an owner goes to the default owner of its category. */
export async function afterTicketCreated(ticketId: number, actorId: number): Promise<void> {
  const rows = await db.query<{ ParentId: number | null; AssigneeId: number | null; DefaultAssigneeId: number | null }>(
    `SELECT t.ParentId, t.AssigneeId, du.Id AS DefaultAssigneeId
     FROM dbo.Tickets t
     LEFT JOIN dbo.Categories c ON c.Id = t.CategoryId
     LEFT JOIN dbo.Users du ON du.Id = c.DefaultAssigneeId AND du.IsActive = 1
     WHERE t.Id = @id`,
    { id: P.int(ticketId) },
  );
  const t = rows[0];
  if (!t) return;

  if (t.AssigneeId !== null) {
    await notifyAssigned(ticketId, t.AssigneeId, actorId);
    return;
  }
  if (t.ParentId !== null || t.DefaultAssigneeId === null) return;
  if (!(await ruleEnabled(RULES.assignByCategory))) return;

  const changed = await db.exec(
    `UPDATE dbo.Tickets SET AssigneeId = @a, UpdatedAt = SYSUTCDATETIME() WHERE Id = @id AND AssigneeId IS NULL`,
    { a: P.int(t.DefaultAssigneeId), id: P.int(ticketId) },
  );
  if (changed > 0) await notifyAssigned(ticketId, t.DefaultAssigneeId, actorId);
}

/** Rule: when a ticket becomes Done, email the person who asked for it. */
export async function afterStatusChanged(ticketId: number, newStatus: string): Promise<void> {
  if (newStatus !== "Done") return;
  if (!(await ruleEnabled(RULES.statusDone))) return;
  const rows = await db.query<{ ParentId: number | null; Title: string; RequesterId: number }>(
    `SELECT ParentId, Title, RequesterId FROM dbo.Tickets WHERE Id = @id`,
    { id: P.int(ticketId) },
  );
  const t = rows[0];
  if (!t || t.ParentId !== null) return; // subtasks do not email anyone
  const requester = await activePerson(t.RequesterId);
  if (!requester) return;
  await queueEmail({
    to: requester.Email,
    subject: `${ticketCode(ticketId)} is done: ${t.Title}`,
    text: `Hello ${requester.Name},\n\nYour ticket "${t.Title}" (${ticketCode(ticketId)}) has been marked as Done.\n\nYou can review it here: ${ticketUrl(ticketId)}\n`,
  });
}

/** Email the requester and the assignee about a new comment (not the person who wrote it). */
export async function notifyComment(ticketId: number, authorId: number, authorName: string, body: string): Promise<void> {
  const rows = await db.query<{ Title: string; ParentId: number | null; RequesterId: number; AssigneeId: number | null }>(
    `SELECT Title, ParentId, RequesterId, AssigneeId FROM dbo.Tickets WHERE Id = @id`,
    { id: P.int(ticketId) },
  );
  const t = rows[0];
  if (!t) return;
  const recipients = new Set<number>([t.RequesterId]);
  if (t.AssigneeId !== null) recipients.add(t.AssigneeId);
  recipients.delete(authorId);
  const snippet = body.length > 400 ? `${body.slice(0, 400)}...` : body;
  for (const id of recipients) {
    const person = await activePerson(id);
    if (!person) continue;
    await queueEmail({
      to: person.Email,
      subject: `New comment on ${ticketCode(ticketId)}: ${t.Title}`,
      text: `Hello ${person.Name},\n\n${authorName} commented on "${t.Title}":\n\n${snippet}\n\nOpen the ticket: ${ticketUrl(ticketId)}\n`,
    });
  }
}

/**
 * Rule: when the due date has passed and the ticket is not Done, email the assignee once.
 * Run by the scheduled job (see the README).
 */
export async function runDueAlerts(): Promise<number> {
  if (!(await ruleEnabled(RULES.duePassed))) return 0;
  const today = todayInTz(process.env.APP_TIMEZONE ?? "UTC");
  const rows = await db.query<{ Id: number; Title: string; AssigneeId: number; DueDate: string }>(
    `SELECT t.Id, t.Title, t.AssigneeId, CONVERT(CHAR(10), t.DueDate, 23) AS DueDate
     FROM dbo.Tickets t
     WHERE t.Status <> N'Done'
       AND t.AssigneeId IS NOT NULL
       AND t.DueDate < CAST(@today AS DATE)
       AND t.DueAlertSentAt IS NULL`,
    { today: P.str(today, 10) },
  );
  let sent = 0;
  for (const t of rows) {
    const person = await activePerson(t.AssigneeId);
    // Claim the ticket first so two overlapping job runs cannot both send. Claimed even when the
    // assignee is disabled, so the job does not retry forever.
    const claimed = await db.exec(
      `UPDATE dbo.Tickets SET DueAlertSentAt = SYSUTCDATETIME() WHERE Id = @id AND DueAlertSentAt IS NULL`,
      { id: P.int(t.Id) },
    );
    if (claimed === 0 || !person) continue;
    try {
      await queueEmail({
        to: person.Email,
        subject: `${ticketCode(t.Id)} is overdue: ${t.Title}`,
        text: `Hello ${person.Name},\n\nThe ticket "${t.Title}" (${ticketCode(t.Id)}) was due on ${t.DueDate} and is not done yet.\n\nOpen it here: ${ticketUrl(t.Id)}\n`,
      });
      sent++;
    } catch (err) {
      await db.exec(`UPDATE dbo.Tickets SET DueAlertSentAt = NULL WHERE Id = @id`, { id: P.int(t.Id) });
      throw err;
    }
  }
  return sent;
}

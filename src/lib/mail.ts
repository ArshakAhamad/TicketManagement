// Email: every message is saved in dbo.EmailOutbox first, then sent. If the mail server is down
// or not configured yet, the message stays queued and the scheduled job retries it.

import nodemailer, { type Transporter } from "nodemailer";
import { db, P } from "./db";

declare global {
  // eslint-disable-next-line no-var
  var __ticketDeskMail: Transporter | null | undefined;
}

export function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

export function ticketUrl(ticketId: number): string {
  return `${appUrl()}/?ticket=${ticketId}`;
}

function getTransport(): Transporter | null {
  if (globalThis.__ticketDeskMail !== undefined) return globalThis.__ticketDeskMail;
  const host = process.env.SMTP_HOST;
  if (!host) {
    globalThis.__ticketDeskMail = null;
    return null;
  }
  const user = process.env.SMTP_USER;
  globalThis.__ticketDeskMail = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: user ? { user, pass: process.env.SMTP_PASSWORD ?? "" } : undefined,
  });
  return globalThis.__ticketDeskMail;
}

export async function queueEmail(message: { to: string; subject: string; text: string }): Promise<void> {
  await db.exec(
    `INSERT INTO dbo.EmailOutbox (ToEmail, Subject, Body) VALUES (@to, @subject, @body)`,
    {
      to: P.str(message.to, 200),
      subject: P.str(message.subject.slice(0, 250), 250),
      body: P.str(message.text),
    },
  );
  // Try to send right away without making the request wait for it.
  void flushOutbox(10).catch((err) => console.error("[mail] flush failed:", err));
}

interface OutboxRow {
  Id: number;
  ToEmail: string;
  Subject: string;
  Body: string;
  Attempts: number;
}

const MAX_ATTEMPTS = 5;

export async function flushOutbox(limit = 20): Promise<{ sent: number; failed: number; skipped: boolean }> {
  const transport = getTransport();
  if (!transport) return { sent: 0, failed: 0, skipped: true };

  // Messages claimed by a process that died are put back in the queue after 10 minutes.
  await db.exec(
    `UPDATE dbo.EmailOutbox
     SET Status = CASE WHEN Attempts >= @max THEN N'failed' ELSE N'pending' END
     WHERE Status = N'sending' AND ClaimedAt < DATEADD(MINUTE, -10, SYSUTCDATETIME())`,
    { max: P.int(MAX_ATTEMPTS) },
  );

  const batch = await db.query<OutboxRow>(
    `UPDATE TOP (@limit) dbo.EmailOutbox
     SET Status = N'sending', Attempts = Attempts + 1, ClaimedAt = SYSUTCDATETIME()
     OUTPUT inserted.Id, inserted.ToEmail, inserted.Subject, inserted.Body, inserted.Attempts
     WHERE Status = N'pending' AND Attempts < @max`,
    { limit: P.int(limit), max: P.int(MAX_ATTEMPTS) },
  );

  let sent = 0;
  let failed = 0;
  for (const row of batch) {
    try {
      await transport.sendMail({
        from: process.env.MAIL_FROM ?? "Ticket Desk <no-reply@localhost>",
        to: row.ToEmail,
        subject: row.Subject,
        text: row.Body,
      });
      await db.exec(
        `UPDATE dbo.EmailOutbox SET Status = N'sent', SentAt = SYSUTCDATETIME(), LastError = NULL WHERE Id = @id`,
        { id: P.int(row.Id) },
      );
      sent++;
    } catch (err) {
      failed++;
      const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      await db.exec(
        `UPDATE dbo.EmailOutbox
         SET Status = CASE WHEN Attempts >= @max THEN N'failed' ELSE N'pending' END, LastError = @err
         WHERE Id = @id`,
        { id: P.int(row.Id), max: P.int(MAX_ATTEMPTS), err: P.str(message, 500) },
      );
    }
  }
  return { sent, failed, skipped: false };
}

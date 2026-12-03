// File attachments. The file is kept on disk in UPLOAD_DIR; the database row keeps its name and size.

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { db, P } from "./db";
import { ApiError } from "./http";
import { getAccess } from "./access";
import { isStaff, type SessionUser } from "./types";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const BLOCKED_EXTENSIONS = new Set([
  ".exe", ".bat", ".cmd", ".com", ".scr", ".msi", ".ps1", ".vbs", ".js", ".jar", ".dll", ".sh", ".apk",
]);

function uploadDir(): string {
  return path.resolve(process.env.UPLOAD_DIR ?? "./uploads");
}

function storedPath(storedName: string): string {
  // Stored names are generated here. Refuse anything else so a bad database value cannot escape the folder.
  if (!/^[a-f0-9-]{36}(\.[a-z0-9]{1,8})?$/.test(storedName)) throw new Error("Unexpected stored file name");
  return path.join(uploadDir(), storedName);
}

function cleanFileName(name: string): string {
  const cleaned = name.replace(/[\\/<>:"|?*\u0000-\u001f\u007f]/g, "_").trim().slice(0, 200);
  return cleaned || "file";
}

export async function saveAttachment(user: SessionUser, ticketId: number, file: File): Promise<number> {
  await getAccess(user, ticketId);
  if (file.size === 0) throw new ApiError(400, "That file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(400, "Files can be up to 10 MB.");

  const fileName = cleanFileName(file.name);
  const rawExt = path.extname(fileName).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(rawExt)) throw new ApiError(400, "This type of file is not allowed.");
  const ext = /^\.[a-z0-9]{1,8}$/.test(rawExt) ? rawExt : "";

  const storedName = `${crypto.randomUUID()}${ext}`;
  await fs.mkdir(uploadDir(), { recursive: true });
  await fs.writeFile(storedPath(storedName), Buffer.from(await file.arrayBuffer()));

  try {
    const rows = await db.query<{ Id: number }>(
      `INSERT INTO dbo.Attachments (TicketId, UserId, FileName, StoredName, ContentType, SizeBytes)
       OUTPUT INSERTED.Id
       VALUES (@t, @u, @name, @stored, @type, @size)`,
      {
        t: P.int(ticketId),
        u: P.int(user.id),
        name: P.str(fileName, 260),
        stored: P.str(storedName, 100),
        type: P.str((file.type || "application/octet-stream").slice(0, 150), 150),
        size: P.bigint(file.size),
      },
    );
    return rows[0].Id;
  } catch (err) {
    await fs.rm(storedPath(storedName), { force: true });
    throw err;
  }
}

export async function readAttachmentForDownload(
  user: SessionUser,
  attachmentId: number,
): Promise<{ fileName: string; data: Buffer }> {
  const rows = await db.query<{ TicketId: number; FileName: string; StoredName: string }>(
    `SELECT TicketId, FileName, StoredName FROM dbo.Attachments WHERE Id = @id`,
    { id: P.int(attachmentId) },
  );
  const row = rows[0];
  if (!row) throw new ApiError(404, "File not found.");
  await getAccess(user, row.TicketId);
  try {
    return { fileName: row.FileName, data: await fs.readFile(storedPath(row.StoredName)) };
  } catch {
    throw new ApiError(404, "The file is no longer on the server.");
  }
}

export async function deleteAttachment(user: SessionUser, attachmentId: number): Promise<void> {
  const rows = await db.query<{ TicketId: number; UserId: number; StoredName: string }>(
    `SELECT TicketId, UserId, StoredName FROM dbo.Attachments WHERE Id = @id`,
    { id: P.int(attachmentId) },
  );
  const row = rows[0];
  if (!row) throw new ApiError(404, "File not found.");
  await getAccess(user, row.TicketId);
  if (row.UserId !== user.id && !isStaff(user)) throw new ApiError(403, "You can only remove your own files.");
  await db.exec(`DELETE FROM dbo.Attachments WHERE Id = @id`, { id: P.int(attachmentId) });
  await removeStoredFiles([row.StoredName]);
}

export async function removeStoredFiles(storedNames: string[]): Promise<void> {
  for (const name of storedNames) {
    try {
      await fs.rm(storedPath(name), { force: true });
    } catch (err) {
      console.error("[attachments] could not remove file", name, err);
    }
  }
}

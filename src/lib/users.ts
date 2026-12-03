import bcrypt from "bcryptjs";
import { db, P, type SqlParam } from "./db";
import { ApiError } from "./http";
import { initials } from "./format";
import type { Role, SessionUser, UserFull, UserLite } from "./types";

interface UserRow {
  Id: number;
  Name: string;
  Email: string;
  PasswordHash: string;
  Role: Role;
  IsActive: boolean;
  CreatedAt: Date;
}

const BCRYPT_ROUNDS = 12;
// Used to keep the login time the same whether or not the email exists.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 4);

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_ROUNDS);
}

export async function verifyLogin(email: string, password: string): Promise<SessionUser | null> {
  const rows = await db.query<UserRow>(
    `SELECT Id, Name, Email, PasswordHash, Role, IsActive, CreatedAt FROM dbo.Users WHERE Email = @email`,
    { email: P.str(email.trim().toLowerCase(), 200) },
  );
  const row = rows[0];
  const valid = await bcrypt.compare(password, row?.PasswordHash ?? DUMMY_HASH);
  if (!row || !valid || !row.IsActive) return null;
  return toSessionUser(row);
}

function toSessionUser(row: UserRow): SessionUser {
  return { id: row.Id, name: row.Name, email: row.Email, role: row.Role, initials: initials(row.Name) };
}

export async function getSessionUser(id: number): Promise<SessionUser | null> {
  const rows = await db.query<UserRow>(
    `SELECT Id, Name, Email, PasswordHash, Role, IsActive, CreatedAt FROM dbo.Users WHERE Id = @id AND IsActive = 1`,
    { id: P.int(id) },
  );
  return rows[0] ? toSessionUser(rows[0]) : null;
}

export async function listUsers(): Promise<UserFull[]> {
  const rows = await db.query<UserRow>(
    `SELECT Id, Name, Email, PasswordHash, Role, IsActive, CreatedAt FROM dbo.Users ORDER BY IsActive DESC, Name`,
  );
  return rows.map((r) => ({
    id: r.Id,
    name: r.Name,
    initials: initials(r.Name),
    email: r.Email,
    role: r.Role,
    isActive: r.IsActive,
    createdAt: r.CreatedAt.toISOString(),
  }));
}

/** People a ticket can be assigned to: active admins and agents. */
export async function listAssignable(): Promise<UserLite[]> {
  const rows = await db.query<{ Id: number; Name: string }>(
    `SELECT Id, Name FROM dbo.Users WHERE IsActive = 1 AND Role IN (N'admin', N'agent') ORDER BY Name`,
  );
  return rows.map((r) => ({ id: r.Id, name: r.Name, initials: initials(r.Name) }));
}

export async function createUser(input: { name: string; email: string; password: string; role: Role }): Promise<number> {
  const email = input.email.trim().toLowerCase();
  const existing = await db.query(`SELECT Id FROM dbo.Users WHERE Email = @email`, { email: P.str(email, 200) });
  if (existing.length > 0) throw new ApiError(409, "A user with this email already exists.");
  const rows = await db.query<{ Id: number }>(
    `INSERT INTO dbo.Users (Name, Email, PasswordHash, Role)
     OUTPUT INSERTED.Id
     VALUES (@name, @email, @hash, @role)`,
    {
      name: P.str(input.name.trim(), 100),
      email: P.str(email, 200),
      hash: P.str(hashPassword(input.password), 100),
      role: P.str(input.role, 20),
    },
  );
  return rows[0].Id;
}

export async function updateUser(
  id: number,
  patch: { name?: string; role?: Role; isActive?: boolean; password?: string },
): Promise<void> {
  const current = await db.query<UserRow>(
    `SELECT Id, Name, Email, PasswordHash, Role, IsActive, CreatedAt FROM dbo.Users WHERE Id = @id`,
    { id: P.int(id) },
  );
  const user = current[0];
  if (!user) throw new ApiError(404, "User not found.");

  const losesAdmin =
    user.Role === "admin" &&
    user.IsActive &&
    ((patch.role !== undefined && patch.role !== "admin") || patch.isActive === false);
  if (losesAdmin) {
    const others = await db.query<{ N: number }>(
      `SELECT COUNT(*) AS N FROM dbo.Users WHERE Role = N'admin' AND IsActive = 1 AND Id <> @id`,
      { id: P.int(id) },
    );
    if ((others[0]?.N ?? 0) === 0) {
      throw new ApiError(400, "There must be at least one active admin.");
    }
  }

  const sets: string[] = [];
  const params: Record<string, SqlParam> = {};
  if (patch.name !== undefined) {
    sets.push("Name = @name");
    params.name = P.str(patch.name.trim(), 100);
  }
  if (patch.role !== undefined) {
    sets.push("Role = @role");
    params.role = P.str(patch.role, 20);
  }
  if (patch.isActive !== undefined) {
    sets.push("IsActive = @active");
    params.active = P.bool(patch.isActive);
  }
  if (patch.password !== undefined) {
    sets.push("PasswordHash = @hash");
    params.hash = P.str(hashPassword(patch.password), 100);
  }
  if (sets.length === 0) return;
  await db.exec(`UPDATE dbo.Users SET ${sets.join(", ")} WHERE Id = @id`, { ...params, id: P.int(id) });
}

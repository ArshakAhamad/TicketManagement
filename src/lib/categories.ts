import { db, P, type SqlParam } from "./db";
import { ApiError } from "./http";
import type { Category } from "./types";

export async function listCategories(): Promise<Category[]> {
  const rows = await db.query<{ Id: number; Name: string; DefaultAssigneeId: number | null }>(
    `SELECT Id, Name, DefaultAssigneeId FROM dbo.Categories ORDER BY Name`,
  );
  return rows.map((r) => ({ id: r.Id, name: r.Name, defaultAssigneeId: r.DefaultAssigneeId }));
}

export async function createCategory(name: string): Promise<number> {
  const clean = name.trim();
  const dup = await db.query(`SELECT Id FROM dbo.Categories WHERE Name = @n`, { n: P.str(clean, 80) });
  if (dup.length > 0) throw new ApiError(409, "That category already exists.");
  try {
    const rows = await db.query<{ Id: number }>(
      `INSERT INTO dbo.Categories (Name) OUTPUT INSERTED.Id VALUES (@n)`,
      { n: P.str(clean, 80) },
    );
    return rows[0].Id;
  } catch (err) {
    const n = (err as { number?: number }).number;
    if (n === 2601 || n === 2627) throw new ApiError(409, "That category already exists.");
    throw err;
  }
}

export async function updateCategory(
  id: number,
  patch: { name?: string; defaultAssigneeId?: number | null },
): Promise<void> {
  const sets: string[] = [];
  const params: Record<string, SqlParam> = { id: P.int(id) };
  if (patch.name !== undefined) {
    const dup = await db.query(`SELECT Id FROM dbo.Categories WHERE Name = @n AND Id <> @id`, {
      n: P.str(patch.name.trim(), 80),
      id: P.int(id),
    });
    if (dup.length > 0) throw new ApiError(409, "That category already exists.");
    sets.push("Name = @name");
    params.name = P.str(patch.name.trim(), 80);
  }
  if (patch.defaultAssigneeId !== undefined) {
    if (patch.defaultAssigneeId !== null) {
      const ok = await db.query(
        `SELECT Id FROM dbo.Users WHERE Id = @u AND IsActive = 1 AND Role IN (N'admin', N'agent')`,
        { u: P.int(patch.defaultAssigneeId) },
      );
      if (ok.length === 0) throw new ApiError(400, "That person cannot be assigned tickets.");
    }
    sets.push("DefaultAssigneeId = @owner");
    params.owner = P.int(patch.defaultAssigneeId);
  }
  if (sets.length === 0) return;
  const changed = await db.exec(`UPDATE dbo.Categories SET ${sets.join(", ")} WHERE Id = @id`, params);
  if (changed === 0) throw new ApiError(404, "Category not found.");
}

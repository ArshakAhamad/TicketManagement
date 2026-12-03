// Creates the tables (safe to run again) and the first admin user.
// Usage: npm run db:setup            (reads .env, then .env.local if present)
//        npm run db:setup -- --demo  (also adds a demo agent and requester)

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

for (const f of [".env", ".env.local"]) {
  if (existsSync(f)) process.loadEnvFile(f);
}

async function main() {
  const { closePool, db, getPool } = await import("../src/lib/db");
  const { createUser } = await import("../src/lib/users");

  const pool = await getPool();
  const script = await readFile(path.join(process.cwd(), "db", "schema.sql"), "utf8");
  const batches = script.split(/^\s*GO\s*$/gim).map((b) => b.trim()).filter(Boolean);
  for (const [i, batch] of batches.entries()) {
    try {
      await pool.request().batch(batch);
    } catch (err) {
      console.error(`Schema batch ${i + 1} of ${batches.length} failed:\n${batch.slice(0, 300)}\n`);
      throw err;
    }
  }
  console.log(`Tables are ready (${batches.length} batches).`);

  const name = process.env.SEED_ADMIN_NAME || "Admin";
  const email = (process.env.SEED_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || "";
  const count = (await db.query<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.Users WHERE Role = N'admin'`))[0].n;

  if (count === 0) {
    if (!email || password.length < 8 || password === "change-this-password") {
      console.warn("No admin exists yet. Set SEED_ADMIN_EMAIL and a real SEED_ADMIN_PASSWORD (8+ characters) in .env and run this again.");
    } else {
      await createUser({ name, email, password, role: "admin" });
      console.log(`Admin created: ${email}`);
    }
  } else {
    console.log("An admin already exists, so no new admin was created.");
  }

  if (process.argv.includes("--demo")) {
    for (const u of [
      { name: "Sara Khan", email: "sara@example.com", role: "agent" as const },
      { name: "Omar Ali", email: "omar@example.com", role: "requester" as const },
    ]) {
      try {
        await createUser({ ...u, password: "demo-password-1" });
        console.log(`Demo user: ${u.email} / demo-password-1`);
      } catch {
        // already there
      }
    }
  }

  await closePool();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

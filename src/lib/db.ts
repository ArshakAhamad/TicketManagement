// SQL Server access. One shared connection pool for the whole app.
//
// All dates are stored and read as UTC. Dates without a time (due dates) are sent as text
// 'YYYY-MM-DD' and read back as text, so the driver never shifts them between time zones.

import sql from "mssql";

declare global {
  // eslint-disable-next-line no-var
  var __ticketDeskPool: Promise<sql.ConnectionPool> | undefined;
}

function readConfig(): sql.config {
  const server = process.env.DB_SERVER;
  if (!server) {
    throw new Error("DB_SERVER is not set. Copy .env.example to .env and fill in your SQL Server details.");
  }
  return {
    server,
    port: Number(process.env.DB_PORT ?? 1433),
    database: process.env.DB_NAME ?? "TicketDesk",
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    options: {
      encrypt: process.env.DB_ENCRYPT !== "false",
      trustServerCertificate: process.env.DB_TRUST_SERVER_CERT === "true",
      useUTC: true,
    },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30_000 },
    connectionTimeout: 15_000,
    requestTimeout: 30_000,
  };
}

export function getPool(): Promise<sql.ConnectionPool> {
  if (!globalThis.__ticketDeskPool) {
    const pool = new sql.ConnectionPool(readConfig());
    pool.on("error", (err) => console.error("[db] pool error:", err.message));
    globalThis.__ticketDeskPool = pool.connect().catch((err) => {
      globalThis.__ticketDeskPool = undefined; // allow a retry on the next request
      throw err;
    });
  }
  return globalThis.__ticketDeskPool;
}

export async function closePool(): Promise<void> {
  const pending = globalThis.__ticketDeskPool;
  globalThis.__ticketDeskPool = undefined;
  if (pending) await (await pending).close();
}

export type SqlParam = { type: sql.ISqlType | (() => sql.ISqlType); value: unknown };

/** Typed query parameters. Always pass values this way, never build them into the SQL text. */
export const P = {
  int: (v: number | null | undefined): SqlParam => ({ type: sql.Int, value: v ?? null }),
  bigint: (v: number | null | undefined): SqlParam => ({ type: sql.BigInt, value: v ?? null }),
  bool: (v: boolean | null | undefined): SqlParam => ({ type: sql.Bit, value: v ?? null }),
  str: (v: string | null | undefined, length: number | "max" = "max"): SqlParam => ({
    type: sql.NVarChar(length === "max" ? sql.MAX : length),
    value: v ?? null,
  }),
};

export interface Db {
  /** Run a statement and return its rows. */
  query<T = Record<string, unknown>>(text: string, params?: Record<string, SqlParam>): Promise<T[]>;
  /** Run a statement and return how many rows it changed. */
  exec(text: string, params?: Record<string, SqlParam>): Promise<number>;
}

async function run(request: sql.Request, text: string, params: Record<string, SqlParam>) {
  for (const [name, p] of Object.entries(params)) {
    request.input(name, p.type, p.value);
  }
  return request.query(text);
}

export const db: Db = {
  async query<T>(text: string, params: Record<string, SqlParam> = {}) {
    const pool = await getPool();
    const result = await run(pool.request(), text, params);
    return (result.recordset ?? []) as unknown as T[];
  },
  async exec(text: string, params: Record<string, SqlParam> = {}) {
    const pool = await getPool();
    const result = await run(pool.request(), text, params);
    return result.rowsAffected.reduce((a, b) => a + b, 0);
  },
};

/** Run several statements as one unit. If anything throws, everything is rolled back. */
export async function transaction<R>(work: (tx: Db) => Promise<R>): Promise<R> {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  const scoped: Db = {
    async query<T>(text: string, params: Record<string, SqlParam> = {}) {
      const result = await run(tx.request(), text, params);
      return (result.recordset ?? []) as unknown as T[];
    },
    async exec(text: string, params: Record<string, SqlParam> = {}) {
      const result = await run(tx.request(), text, params);
      return result.rowsAffected.reduce((a, b) => a + b, 0);
    },
  };
  try {
    const value = await work(scoped);
    await tx.commit();
    return value;
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // the transaction may already be aborted by the server; nothing more to do
    }
    throw err;
  }
}

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

/**
 * A real PostgreSQL (PGlite, compiled to WebAssembly) for integration tests:
 * no Docker, no DATABASE_URL. Each test file gets its own database with every
 * migration applied; `resetDb()` empties the tables between tests.
 *
 * `@/lib/database` is replaced by `fakeDatabaseModule()`, which gives the code
 * under test the small part of the `pg` Pool API it uses.
 */
let db: PGlite | undefined;

const MIGRATIONS_DIR = path.join(__dirname, "..", "..", "..", "db", "migrations");

export async function startDb(): Promise<PGlite> {
  if (db) return db;
  db = new PGlite();
  for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  return db;
}

export async function stopDb() {
  await db?.close();
  db = undefined;
}

function current(): PGlite {
  if (!db) throw new Error("Call startDb() in beforeAll first");
  return db;
}

/** Empties every table (keeps the schema). */
export async function resetDb() {
  const { rows } = await current().query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
  );
  if (rows.length === 0) return;
  await current().exec(
    `TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
  );
}

type Result = { rows: Record<string, unknown>[]; rowCount: number };

async function run(text: string, params?: unknown[]): Promise<Result> {
  const result = await current().query<Record<string, unknown>>(text, params as unknown[]);
  return { rows: result.rows, rowCount: Math.max(result.rows.length, result.affectedRows ?? 0) };
}

/** Raw SQL for arranging and checking test data. */
export async function sql<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]> {
  return (await run(text, params)).rows as T[];
}

/**
 * PGlite has one connection, so a transaction holds it until it ends:
 * `connect()` waits for the previous client to be released.
 */
let lock: Promise<void> = Promise.resolve();

const pool = {
  query: (text: string, params?: unknown[]) => run(text, params),
  async connect() {
    let release!: () => void;
    const previous = lock;
    lock = new Promise<void>((resolve) => (release = resolve));
    await previous;
    return { query: (text: string, params?: unknown[]) => run(text, params), release };
  },
  on() {},
};

export function fakeDatabaseModule() {
  return {
    getDatabasePool: () => pool,
    async withTransaction<T>(work: (client: unknown) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work(client);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

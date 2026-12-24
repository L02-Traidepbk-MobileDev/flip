import { Pool, type PoolClient } from "pg";

let pool: Pool | undefined;

export function getDatabasePool() {
  if (pool) {
    return pool;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to connect to PostgreSQL");
  }

  pool = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
  pool.on("error", (error) => {
    console.error("An idle PostgreSQL connection failed", error.message);
  });

  return pool;
}

/**
 * Runs `work` inside one transaction. Commits when it returns, rolls back when
 * it throws (and rethrows the error).
 */
export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getDatabasePool().connect();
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
}

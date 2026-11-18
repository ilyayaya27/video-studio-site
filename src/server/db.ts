import { Pool } from "pg";

// Keep one lazy pool per Node process, including across Next.js development reloads.
const runtime = globalThis as typeof globalThis & { studioDatabasePool?: Pool };

export function getPool(): Pool {
  if (!runtime.studioDatabasePool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not configured");
    runtime.studioDatabasePool = new Pool({
      connectionString,
      max: 5,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 10_000,
      application_name: "studio-private-test",
    });
    // A lost idle connection must not crash the application or expose connection data.
    runtime.studioDatabasePool.on("error", () => {
      console.error("studio_database_idle_connection_error");
    });
  }
  return runtime.studioDatabasePool;
}

export async function closePool(): Promise<void> {
  const pool = runtime.studioDatabasePool;
  runtime.studioDatabasePool = undefined;
  if (pool) await pool.end();
}

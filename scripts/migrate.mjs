import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";

const migrationsDirectory = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../migrations",
);

// Applied migration bytes are immutable. Add a new numbered SQL file for any later schema change.
export async function runMigrations(
  connectionString = process.env.DATABASE_URL,
) {
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const pool = new pg.Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 5000,
    application_name: "studio-migrate",
  });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    // One migrator can advance the schema at a time, and all pending migrations commit together.
    await client.query("SELECT pg_advisory_xact_lock($1)", [823713060]);
    await client.query(`CREATE TABLE IF NOT EXISTS studio_schema_migrations (
      version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const files = (await readdir(migrationsDirectory))
      .filter((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name))
      .sort();
    const applied = [];
    for (const file of files) {
      const sql = await readFile(resolve(migrationsDirectory, file), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previous = await client.query(
        "SELECT checksum FROM studio_schema_migrations WHERE version=$1",
        [file],
      );
      if (previous.rows[0]) {
        if (previous.rows[0].checksum !== checksum)
          throw new Error(`Migration checksum mismatch: ${file}`);
        continue;
      }
      await client.query(sql);
      await client.query(
        "INSERT INTO studio_schema_migrations(version,checksum) VALUES($1,$2)",
        [file, checksum],
      );
      applied.push(file);
    }
    await client.query("COMMIT");
    return { applied, total: files.length };
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client?.release();
    await pool.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  runMigrations()
    .then((result) => console.log(JSON.stringify({ ok: true, ...result })))
    .catch(() => {
      console.error(
        "Migration failed. Check database availability, permissions and migration checksums.",
      );
      process.exitCode = 1;
    });
}

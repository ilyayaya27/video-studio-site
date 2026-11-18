import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";

export async function seedTestData(
  connectionString = process.env.DATABASE_URL,
) {
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const pool = new pg.Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 5000,
    application_name: "studio-test-seed",
  });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    // Use the same lock as live calendar edits. Existing rows retain their admin settings.
    await client.query("SELECT pg_advisory_xact_lock($1)", [823713061]);
    const services = [
      [
        "blog",
        "Видео для блога",
        "Тестовая услуга: авторский выпуск, обзор или экспертное видео.",
      ],
      ["podcast", "Видеоподкаст", "Тестовая услуга: разговорный выпуск."],
      ["interview", "Интервью", "Тестовая услуга: ведущий и гость."],
      [
        "shorts",
        "Reels / Shorts",
        "Тестовая услуга: короткие вертикальные видео.",
      ],
    ];
    let createdServices = 0;
    for (const [id, name, description] of services) {
      const result = await client.query(
        `INSERT INTO studio_services
        (id,resource_id,name,description,active,price_rub,min_duration_minutes,max_duration_minutes,step_minutes,buffer_minutes)
        VALUES($1,'main',$2,$3,true,NULL,60,180,60,0) ON CONFLICT(id) DO NOTHING`,
        [id, name, description],
      );
      createdServices += result.rowCount ?? 0;
    }
    for (let day = 0; day < 7; day++) {
      await client.query(
        `INSERT INTO studio_weekly_hours(resource_id,weekday,opens_at,closes_at)
        VALUES('main',$1,$2,$3) ON CONFLICT(resource_id,weekday) DO NOTHING`,
        [
          day,
          day === 0 || day === 6 ? null : "10:00",
          day === 0 || day === 6 ? null : "20:00",
        ],
      );
    }
    await client.query("COMMIT");
    return { createdServices, isTest: true };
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
  if (
    !process.argv.includes("--test-data") &&
    process.env.STUDIO_ALLOW_TEST_SEED !== "1"
  ) {
    console.error(
      "Test seeding is opt-in. Pass --test-data or STUDIO_ALLOW_TEST_SEED=1.",
    );
    process.exitCode = 1;
  } else {
    seedTestData()
      .then((result) => console.log(JSON.stringify({ ok: true, ...result })))
      .catch(() => {
        console.error(
          "Test seed failed. Run migrations and check database availability.",
        );
        process.exitCode = 1;
      });
  }
}

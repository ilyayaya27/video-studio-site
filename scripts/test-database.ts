import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getPool, closePool } from "../src/server/db";
import {
  createBlock,
  createBooking,
  createService,
  cancelBooking,
  deleteBlock,
  getAvailability,
  getCatalog,
  getAdminSnapshot,
  updateHours,
  updateService,
  StoreError,
} from "../src/server/store";
import type { BookingInput, WeeklyHours } from "../src/lib/contracts";

const url = process.env.TEST_DATABASE_URL;
if (!url)
  throw new Error(
    "TEST_DATABASE_URL is required; no other database is touched",
  );
const databaseName = decodeURIComponent(new URL(url).pathname.slice(1));
if (!databaseName.endsWith("_test"))
  throw new Error("Dedicated test database name must end with _test");
process.env.DATABASE_URL = url;
const token = randomUUID();
const telegram = `test_${token.replaceAll("-", "").slice(0, 27)}`;
const serviceIds: string[] = [];
const blockIds: string[] = [];
let originalHours: WeeklyHours[] | undefined;

function input(
  serviceId: string,
  startsAt: string,
  durationMinutes = 60,
): BookingInput {
  return {
    serviceId,
    startsAt,
    durationMinutes,
    customerName: "Тестовый посетитель",
    customerPhone: "+7 000 000-00-00",
    customerTelegram: telegram,
    idempotencyKey: randomUUID(),
  };
}
async function expectStoreError(
  task: Promise<unknown>,
  status: number,
  code?: string,
) {
  await assert.rejects(
    task,
    (error: unknown) =>
      error instanceof StoreError &&
      error.status === status &&
      (!code || error.code === code),
  );
}
async function main() {
  const pool = getPool();
  // This runner never drops/truncates a database. Migrations run separately before it.
  const snapshot = await getAdminSnapshot();
  originalHours = snapshot.hours;
  const day = new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10);
  const at = (hour: number) =>
    new Date(
      `${day}T${String(hour).padStart(2, "0")}:00:00+03:00`,
    ).toISOString();
  const service = await createService({
    name: `Тест ${token}`,
    description: "Изолированные тестовые данные",
    active: true,
    priceRub: null,
    minDurationMinutes: 60,
    maxDurationMinutes: 180,
    stepMinutes: 60,
    bufferMinutes: 0,
  });
  serviceIds.push(service.id);
  await updateHours(
    Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      opensAt: "00:00",
      closesAt: "23:59",
    })),
  );

  const simultaneous = await Promise.allSettled([
    createBooking(input(service.id, at(10), 120)),
    createBooking(input(service.id, at(10), 120)),
  ]);
  assert.equal(
    simultaneous.filter((r) => r.status === "fulfilled").length,
    1,
    "Exactly one overlapping booking must commit",
  );
  const rejected = simultaneous.find(
    (r) => r.status === "rejected",
  ) as PromiseRejectedResult;
  assert.equal(rejected.reason.status, 409);
  const winner = (
    simultaneous.find(
      (r) => r.status === "fulfilled",
    ) as PromiseFulfilledResult<Awaited<ReturnType<typeof createBooking>>>
  ).value.booking;

  const adjacent = await createBooking(input(service.id, at(12)));
  assert.equal(
    adjacent.booking.status,
    "confirmed",
    "Adjacent [start,end) is allowed",
  );
  await expectStoreError(
    createBlock({ startsAt: at(11), endsAt: at(12), note: "test" }),
    409,
    "SLOT_UNAVAILABLE",
  );
  // Bypass application locking to verify that PostgreSQL itself rejects overlap.
  const directBlockId = randomUUID();
  blockIds.push(directBlockId);
  await assert.rejects(
    pool.query(
      `INSERT INTO studio_reservations(id,resource_id,kind,starts_at,ends_at,blocked_until,note)
     VALUES($1,'main','block',$2,$3,$3,'direct constraint test')`,
      [directBlockId, at(11), at(12)],
    ),
    (error: unknown) =>
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23P01",
  );
  await cancelBooking(winner.id);
  const released = await createBooking(input(service.id, at(10)));
  assert.equal(released.booking.status, "confirmed");

  const replayBody = input(service.id, at(14));
  const original = await createBooking(replayBody);
  const replay = await createBooking(replayBody);
  assert.equal(replay.replayed, true);
  assert.equal(replay.booking.id, original.booking.id);
  await expectStoreError(
    createBooking({ ...replayBody, customerName: "Другое имя" }),
    409,
    "IDEMPOTENCY_CONFLICT",
  );

  const block = await createBlock({
    startsAt: at(16),
    endsAt: at(17),
    note: `test ${token}`,
  });
  blockIds.push(block.id);
  await expectStoreError(
    createBooking(input(service.id, at(16))),
    409,
    "SLOT_UNAVAILABLE",
  );
  await deleteBlock(block.id);
  blockIds.splice(blockIds.indexOf(block.id), 1);
  await createBooking(input(service.id, at(16)));

  await expectStoreError(
    updateHours(
      Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        opensAt: null,
        closesAt: null,
      })),
    ),
    409,
    "SCHEDULE_CONFLICT",
  );
  await updateService(service.id, { active: false });
  await expectStoreError(
    createBooking(input(service.id, at(18))),
    409,
    "SERVICE_DISABLED",
  );
  assert(!(await getCatalog()).services.some((row) => row.id === service.id));
  // Old successful request replays even after disabling the service.
  assert.equal((await createBooking(replayBody)).replayed, true);
  await updateService(service.id, { active: true, bufferMinutes: 60 });
  const bufferBooking = await createBooking(input(service.id, at(18)));
  await expectStoreError(
    createBooking(input(service.id, at(19))),
    409,
    "SLOT_UNAVAILABLE",
  );
  const slots = await getAvailability({
    serviceId: service.id,
    date: day,
    durationMinutes: 60,
  });
  assert.equal(
    slots.slots.find((slot) => slot.startsAt === at(19))?.available,
    false,
  );
  await cancelBooking(bufferBooking.booking.id);
  console.log(
    "Database checks passed: concurrency, adjacency, cancellation, blocks, replay/mismatch, schedule protection, disabled services, buffers, direct SQL exclusion.",
  );
}

main()
  .finally(async () => {
    const pool = getPool();
    // Only delete rows created by this invocation, never unrelated test records.
    await pool.query(
      "DELETE FROM studio_reservations WHERE customer_telegram=$1 OR id::text=ANY($2::text[])",
      [telegram, blockIds],
    );
    await pool.query("DELETE FROM studio_services WHERE id=ANY($1::text[])", [
      serviceIds,
    ]);
    if (originalHours?.length === 7) await updateHours(originalHours);
    await closePool();
  })
  .catch((error: unknown) => {
    console.error(
      error instanceof StoreError
        ? `${error.code}: ${error.message}`
        : error instanceof Error
          ? error.message
          : "Database test failed",
    );
    process.exitCode = 1;
  });

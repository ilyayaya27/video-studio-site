import { createHash, randomUUID } from "node:crypto";
import type { PoolClient, QueryResultRow } from "pg";
import type {
  AdminSnapshot,
  Availability,
  BookingInput,
  BookingReceipt,
  Catalog,
  StudioBlock,
  StudioBooking,
  StudioService,
  WeeklyHours,
} from "../lib/contracts";
import { getPool } from "./db";
import {
  StoreError,
  bookingInput,
  calendarDay,
  identifier,
  instant,
  integer,
  invalid,
  object,
  onlyKeys,
  serviceInput,
  text,
  weeklyHours,
} from "./validation";

export { StoreError } from "./validation";
// All formats occupy the same physical room and therefore share one calendar.
const RESOURCE = "main";
const RESOURCE_LOCK = 823713061;
const MINUTE = 60_000;
const HORIZON = 60 * 86_400_000;

type DbService = QueryResultRow & {
  id: string;
  name: string;
  description: string;
  active: boolean;
  price_rub: number | null;
  min_duration_minutes: number;
  max_duration_minutes: number;
  step_minutes: number;
  buffer_minutes: number;
};
type DbReservation = QueryResultRow & {
  id: string;
  reference: string;
  service_id: string;
  service_name: string;
  customer_name: string;
  customer_phone: string | null;
  customer_telegram: string | null;
  starts_at: Date;
  ends_at: Date;
  blocked_until: Date;
  status: StudioBooking["status"];
  is_test: boolean;
  price_rub: number | null;
  created_at: Date;
  note: string;
  request_fingerprint: string;
};

function mapService(row: DbService): StudioService {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    active: row.active,
    priceRub: row.price_rub,
    minDurationMinutes: row.min_duration_minutes,
    maxDurationMinutes: row.max_duration_minutes,
    stepMinutes: row.step_minutes,
    bufferMinutes: row.buffer_minutes,
  };
}
function iso(value: Date | string): string {
  return new Date(value).toISOString();
}
function mapBooking(row: DbReservation): StudioBooking {
  return {
    id: row.id,
    reference: row.reference,
    serviceId: row.service_id,
    serviceName: row.service_name,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerTelegram: row.customer_telegram,
    startsAt: iso(row.starts_at),
    endsAt: iso(row.ends_at),
    status: row.status,
    priceRub: row.price_rub,
    createdAt: iso(row.created_at),
    isTest: row.is_test,
  };
}
// Keep the public receipt separate from the admin view, which includes contact details.
function receipt(row: DbReservation): BookingReceipt {
  const booking = mapBooking(row);
  return {
    id: booking.id,
    reference: booking.reference,
    serviceName: booking.serviceName,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    status: booking.status,
    isTest: booking.isTest,
  };
}
function mapBlock(row: DbReservation): StudioBlock {
  return {
    id: row.id,
    startsAt: iso(row.starts_at),
    endsAt: iso(row.ends_at),
    note: row.note,
  };
}
function safeError(error: unknown): never {
  if (error instanceof StoreError) throw error;
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "";
  if (code === "23P01")
    throw new StoreError(
      409,
      "SLOT_UNAVAILABLE",
      "Это время уже занято. Выберите другое.",
    );
  if (code === "23505")
    throw new StoreError(
      409,
      "CONFLICT",
      "Запись уже существует. Обновите данные и повторите запрос.",
    );
  throw new StoreError(
    503,
    "DATABASE_UNAVAILABLE",
    "Хранилище временно недоступно. Попробуйте позже.",
  );
}
async function read<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    return safeError(error);
  }
}
async function mutate<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  let client: PoolClient | undefined;
  try {
    client = await getPool().connect();
    await client.query("BEGIN");
    // Serialize changes to bookings, blocks, services and hours for this room.
    await client.query("SELECT pg_advisory_xact_lock($1)", [RESOURCE_LOCK]);
    const value = await fn(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => undefined);
    return safeError(error);
  } finally {
    client?.release();
  }
}
async function resourceLabel(
  client: Pick<PoolClient, "query"> = getPool(),
): Promise<string> {
  const { rows } = await client.query<{ label: string }>(
    "SELECT label FROM studio_resources WHERE id=$1",
    [RESOURCE],
  );
  if (!rows[0])
    throw new StoreError(
      503,
      "DATABASE_UNAVAILABLE",
      "Студия ещё не настроена.",
    );
  return rows[0].label;
}
async function hoursRows(
  client: Pick<PoolClient, "query"> = getPool(),
): Promise<WeeklyHours[]> {
  const { rows } = await client.query<{
    weekday: number;
    opens_at: string | null;
    closes_at: string | null;
  }>(
    "SELECT weekday, opens_at::text, closes_at::text FROM studio_weekly_hours WHERE resource_id=$1 ORDER BY weekday",
    [RESOURCE],
  );
  return rows.map((row) => ({
    weekday: row.weekday,
    opensAt: row.opens_at?.slice(0, 5) ?? null,
    closesAt: row.closes_at?.slice(0, 5) ?? null,
  }));
}
async function selectedService(
  id: string,
  client: Pick<PoolClient, "query"> = getPool(),
): Promise<StudioService> {
  const { rows } = await client.query<DbService>(
    "SELECT * FROM studio_services WHERE id=$1 AND resource_id=$2",
    [id, RESOURCE],
  );
  if (!rows[0])
    throw new StoreError(404, "SERVICE_NOT_FOUND", "Услуга не найдена.");
  return mapService(rows[0]);
}
function validDuration(service: StudioService, value: unknown): number {
  const duration = integer(value, 15, 720, "Некорректная длительность.");
  if (
    duration < service.minDurationMinutes ||
    duration > service.maxDurationMinutes ||
    (duration - service.minDurationMinutes) % service.stepMinutes !== 0
  )
    invalid("Выберите длительность из доступного диапазона услуги.");
  return duration;
}
function moscowDay(date: Date): string {
  return new Date(date.getTime() + 3 * 60 * MINUTE).toISOString().slice(0, 10);
}
function weekday(day: string): number {
  return new Date(`${day}T12:00:00Z`).getUTCDay();
}
// Weekly hours are entered in Moscow time. Slot comparisons use absolute timestamps.
function scheduleWindow(
  day: string,
  hours: WeeklyHours[],
): { opens: number; closes: number } | null {
  const row = hours.find((hour) => hour.weekday === weekday(day));
  if (!row?.opensAt || !row.closesAt) return null;
  return {
    opens: new Date(`${day}T${row.opensAt}:00+03:00`).getTime(),
    closes: new Date(`${day}T${row.closesAt}:00+03:00`).getTime(),
  };
}
function ensureBookable(service: StudioService): void {
  if (!service.active)
    throw new StoreError(
      409,
      "SERVICE_DISABLED",
      "Услуга сейчас недоступна. Выберите другую.",
    );
}

async function bookingSlot(
  client: PoolClient,
  service: StudioService,
  startsAt: Date,
  durationMinutes: number,
) {
  ensureBookable(service);
  const duration = validDuration(service, durationMinutes);
  const starts = startsAt.getTime();
  const now = Date.now();
  if (starts <= now || starts > now + HORIZON)
    invalid("Выберите будущее время в пределах 60 дней.");
  const endsAt = new Date(starts + duration * MINUTE);
  const blockedUntil = new Date(
    endsAt.getTime() + service.bufferMinutes * MINUTE,
  );
  const window = scheduleWindow(moscowDay(startsAt), await hoursRows(client));
  if (
    !window ||
    starts < window.opens ||
    blockedUntil.getTime() > window.closes ||
    (starts - window.opens) % (service.stepMinutes * MINUTE) !== 0
  )
    throw new StoreError(
      409,
      "SLOT_UNAVAILABLE",
      "Это время не соответствует расписанию. Выберите другой слот.",
    );
  return { endsAt, blockedUntil };
}

export async function getCatalog(): Promise<Catalog> {
  return read(async () => {
    const { rows } = await getPool().query<DbService>(
      "SELECT * FROM studio_services WHERE resource_id=$1 AND active=true ORDER BY created_at,id LIMIT 500",
      [RESOURCE],
    );
    return {
      services: rows.map(mapService),
      hours: await hoursRows(),
      resourceLabel: await resourceLabel(),
      timeZone: "Europe/Moscow",
      isTest: true,
    };
  });
}

export async function getAvailability(input: {
  serviceId: string;
  date: string;
  durationMinutes: number;
}): Promise<Availability> {
  const request = object(input);
  onlyKeys(request, ["serviceId", "date", "durationMinutes"]);
  const serviceId = identifier(request.serviceId);
  const day = calendarDay(request.date);
  return read(async () => {
    const service = await selectedService(serviceId);
    ensureBookable(service);
    const duration = validDuration(service, request.durationMinutes);
    const now = Date.now();
    const today = moscowDay(new Date(now));
    const lastDay = moscowDay(new Date(now + HORIZON));
    if (day < today || day > lastDay)
      invalid("Доступна запись на ближайшие 60 дней.");
    const window = scheduleWindow(day, await hoursRows());
    if (!window)
      return { date: day, timeZone: "Europe/Moscow", slots: [], isTest: true };
    const { rows } = await getPool().query<{
      starts_at: Date;
      blocked_until: Date;
    }>(
      `SELECT starts_at,blocked_until FROM studio_reservations WHERE resource_id=$1 AND status='confirmed'
       AND starts_at < $3 AND blocked_until > $2`,
      [RESOURCE, new Date(window.opens), new Date(window.closes)],
    );
    // Each slot includes the cleanup buffer when checking occupancy. Adjacent intervals can touch.
    const slots: Availability["slots"] = [];
    for (
      let starts = window.opens;
      starts + (duration + service.bufferMinutes) * MINUTE <= window.closes;
      starts += service.stepMinutes * MINUTE
    ) {
      const ends = starts + duration * MINUTE;
      const blockedUntil = ends + service.bufferMinutes * MINUTE;
      slots.push({
        startsAt: new Date(starts).toISOString(),
        endsAt: new Date(ends).toISOString(),
        available:
          starts > now &&
          starts <= now + HORIZON &&
          !rows.some(
            (row) =>
              starts < new Date(row.blocked_until).getTime() &&
              blockedUntil > new Date(row.starts_at).getTime(),
          ),
      });
    }
    return { date: day, timeZone: "Europe/Moscow", slots, isTest: true };
  });
}

export async function createBooking(
  value: unknown,
  mode: "private" | "public" | "preview" = "private",
): Promise<{ booking: BookingReceipt; replayed: boolean }> {
  const input = bookingInput(value);
  const isTest = mode !== "public";
  const pending = mode !== "private";
  // Hash normalized input so a formatted phone number or Telegram spelling can replay the same request.
  const fingerprint = createHash("sha256")
    .update(mode === "preview" ? "preview:" : "")
    .update(JSON.stringify(input))
    .digest("hex");
  return mutate(async (client) => {
    // Check for replay before reading service and hours so a successful retry still works after edits.
    const existing = await client.query<DbReservation>(
      "SELECT * FROM studio_reservations WHERE idempotency_key=$1",
      [input.idempotencyKey],
    );
    if (existing.rows[0]) {
      if (
        existing.rows[0].is_test !== isTest ||
        existing.rows[0].request_fingerprint !== fingerprint
      )
        throw new StoreError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Этот ключ запроса уже использован для другой записи. Повторите выбор.",
        );
      return { booking: receipt(existing.rows[0]), replayed: true };
    }
    const service = await selectedService(input.serviceId, client);
    const startsAt = instant(input.startsAt);
    const { endsAt, blockedUntil } = await bookingSlot(
      client,
      service,
      startsAt,
      input.durationMinutes,
    );
    if (pending) {
      // Pending requests don't occupy the slot, but a request for occupied time is rejected.
      const occupied = await client.query(
        `SELECT 1 FROM studio_reservations WHERE resource_id=$1 AND status='confirmed'
         AND starts_at < $3 AND blocked_until > $2 LIMIT 1`,
        [RESOURCE, startsAt, blockedUntil],
      );
      if (occupied.rows.length)
        throw new StoreError(409, "SLOT_UNAVAILABLE", "Это время уже занято.");
    }
    const id = randomUUID();
    const reference = `EYE-${randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
    // PostgreSQL's exclusion constraint has the final say on overlapping bookings and blocks.
    const { rows } = await client.query<DbReservation>(
      `INSERT INTO studio_reservations (id,resource_id,kind,reference,service_id,service_name,customer_name,customer_phone,customer_telegram,
        starts_at,ends_at,blocked_until,price_rub,idempotency_key,request_fingerprint,status,is_test)
       VALUES ($1,$2,'booking',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
      [
        id,
        RESOURCE,
        reference,
        service.id,
        service.name,
        input.customerName,
        input.customerPhone,
        input.customerTelegram,
        startsAt,
        endsAt,
        blockedUntil,
        service.priceRub,
        input.idempotencyKey,
        fingerprint,
        pending ? "pending" : "confirmed",
        isTest,
      ],
    );
    return { booking: receipt(rows[0]), replayed: false };
  });
}

export async function getAdminSnapshot(): Promise<AdminSnapshot> {
  return read(async () => {
    const services = await getPool().query<DbService>(
      "SELECT * FROM studio_services WHERE resource_id=$1 ORDER BY created_at,id LIMIT 500",
      [RESOURCE],
    );
    // Load a bounded list including upcoming reservations and recently created or scheduled bookings.
    const reservations = await getPool().query<
      DbReservation & { kind: "booking" | "block" }
    >(
      `SELECT * FROM studio_reservations WHERE resource_id=$1 AND
       ((kind='booking' AND (starts_at>=now()-interval '30 days' OR created_at>=now()-interval '30 days')) OR
        (kind='block' AND status='confirmed' AND blocked_until>=now()-interval '30 days'))
       ORDER BY starts_at DESC LIMIT 500`,
      [RESOURCE],
    );
    return {
      services: services.rows.map(mapService),
      hours: await hoursRows(),
      blocks: reservations.rows
        .filter((row) => row.kind === "block")
        .map(mapBlock),
      bookings: reservations.rows
        .filter((row) => row.kind === "booking")
        .map(mapBooking),
      resourceLabel: await resourceLabel(),
      isTest: true,
    };
  });
}

export async function createService(value: unknown): Promise<StudioService> {
  const input = serviceInput(value);
  return mutate(async (client) => {
    const { rows } = await client.query<DbService>(
      `INSERT INTO studio_services(id,resource_id,name,description,active,price_rub,min_duration_minutes,max_duration_minutes,step_minutes,buffer_minutes)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        randomUUID(),
        RESOURCE,
        input.name,
        input.description,
        input.active,
        input.priceRub,
        input.minDurationMinutes,
        input.maxDurationMinutes,
        input.stepMinutes,
        input.bufferMinutes,
      ],
    );
    return mapService(rows[0]);
  });
}

export async function updateService(
  idValue: string,
  value: unknown,
): Promise<StudioService> {
  const id = identifier(idValue);
  return mutate(async (client) => {
    const previous = await selectedService(id, client);
    const { id: _id, ...fields } = previous;
    const input = serviceInput(value, fields);
    const { rows } = await client.query<DbService>(
      `UPDATE studio_services SET name=$3,description=$4,active=$5,price_rub=$6,min_duration_minutes=$7,max_duration_minutes=$8,step_minutes=$9,buffer_minutes=$10
       WHERE id=$1 AND resource_id=$2 RETURNING *`,
      [
        id,
        RESOURCE,
        input.name,
        input.description,
        input.active,
        input.priceRub,
        input.minDurationMinutes,
        input.maxDurationMinutes,
        input.stepMinutes,
        input.bufferMinutes,
      ],
    );
    return mapService(rows[0]);
  });
}

export async function updateHours(value: unknown): Promise<WeeklyHours[]> {
  const hours = weeklyHours(value);
  return mutate(async (client) => {
    // Changes to weekly hours must still accommodate every confirmed booking and its buffer.
    const existing = await client.query<{
      starts_at: Date;
      blocked_until: Date;
    }>(
      `SELECT starts_at,blocked_until FROM studio_reservations WHERE resource_id=$1 AND kind='booking' AND status='confirmed' AND blocked_until>now()`,
      [RESOURCE],
    );
    for (const booking of existing.rows) {
      const starts = new Date(booking.starts_at);
      const window = scheduleWindow(moscowDay(starts), hours);
      if (
        !window ||
        starts.getTime() < window.opens ||
        new Date(booking.blocked_until).getTime() > window.closes
      ) {
        throw new StoreError(
          409,
          "SCHEDULE_CONFLICT",
          "Новое расписание затронет существующие записи. Сначала отмените или перенесите их.",
        );
      }
    }
    for (const row of hours)
      await client.query(
        `INSERT INTO studio_weekly_hours(resource_id,weekday,opens_at,closes_at) VALUES($1,$2,$3,$4)
       ON CONFLICT(resource_id,weekday) DO UPDATE SET opens_at=EXCLUDED.opens_at,closes_at=EXCLUDED.closes_at`,
        [RESOURCE, row.weekday, row.opensAt, row.closesAt],
      );
    return hours;
  });
}

export async function createBlock(value: unknown): Promise<StudioBlock> {
  const row = object(value);
  onlyKeys(row, ["startsAt", "endsAt", "note"]);
  const startsAt = instant(row.startsAt);
  const endsAt = instant(row.endsAt);
  const note = text(row.note, 0, 1_000);
  if (
    endsAt.getTime() <= startsAt.getTime() ||
    endsAt.getTime() - startsAt.getTime() > HORIZON
  )
    invalid("Некорректный интервал блокировки: максимум 60 дней.");
  return mutate(async (client) => {
    const { rows } = await client.query<DbReservation>(
      `INSERT INTO studio_reservations(id,resource_id,kind,starts_at,ends_at,blocked_until,note)
       VALUES($1,$2,'block',$3,$4,$4,$5) RETURNING *`,
      [randomUUID(), RESOURCE, startsAt, endsAt, note],
    );
    return mapBlock(rows[0]);
  });
}

export async function deleteBlock(idValue: string): Promise<void> {
  const id = identifier(idValue);
  return mutate(async (client) => {
    const result = await client.query(
      "DELETE FROM studio_reservations WHERE id::text=$1 AND resource_id=$2 AND kind='block'",
      [id, RESOURCE],
    );
    if (result.rowCount === 0)
      throw new StoreError(404, "NOT_FOUND", "Блокировка не найдена.");
  });
}

// The exclusion constraint ignores cancelled rows, so cancellation releases the slot and retains its history.
export async function cancelBooking(idValue: string): Promise<StudioBooking> {
  const id = identifier(idValue);
  return mutate(async (client) => {
    const { rows } = await client.query<DbReservation>(
      "UPDATE studio_reservations SET status='cancelled' WHERE id::text=$1 AND resource_id=$2 AND kind='booking' RETURNING *",
      [id, RESOURCE],
    );
    if (!rows[0]) throw new StoreError(404, "NOT_FOUND", "Запись не найдена.");
    return mapBooking(rows[0]);
  });
}

export async function confirmBooking(idValue: string): Promise<StudioBooking> {
  const id = identifier(idValue);
  return mutate(async (client) => {
    const result = await client.query<DbReservation>(
      "SELECT * FROM studio_reservations WHERE id::text=$1 AND resource_id=$2 AND kind='booking' FOR UPDATE",
      [id, RESOURCE],
    );
    const booking = result.rows[0];
    if (!booking) throw new StoreError(404, "NOT_FOUND", "Запись не найдена.");
    if (booking.status === "confirmed") return mapBooking(booking);
    if (booking.status === "cancelled")
      throw new StoreError(409, "BOOKING_CANCELLED", "Эта заявка уже отменена.");
    const service = await selectedService(booking.service_id, client);
    const startsAt = new Date(booking.starts_at);
    const duration =
      (new Date(booking.ends_at).getTime() - startsAt.getTime()) / MINUTE;
    const { blockedUntil } = await bookingSlot(
      client,
      service,
      startsAt,
      duration,
    );
    const { rows } = await client.query<DbReservation>(
      "UPDATE studio_reservations SET status='confirmed', blocked_until=$2 WHERE id=$1 RETURNING *",
      [booking.id, blockedUntil],
    );
    return mapBooking(rows[0]);
  });
}

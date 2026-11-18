import type {
  BookingInput,
  StudioService,
  WeeklyHours,
} from "../lib/contracts";

export class StoreError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "StoreError";
  }
}

export function invalid(message = "Проверьте введённые данные."): never {
  throw new StoreError(400, "INVALID_INPUT", message);
}

export function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    return invalid();
  return value as Record<string, unknown>;
}

export function onlyKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
): void {
  if (Object.keys(value).some((key) => !keys.includes(key)))
    invalid("Запрос содержит неизвестные поля.");
}

export function text(
  value: unknown,
  min: number,
  max: number,
  message?: string,
): string {
  if (typeof value !== "string") return invalid(message);
  const normalized = value.trim().normalize("NFC");
  if (
    normalized.length < min ||
    normalized.length > max ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(normalized)
  )
    return invalid(message);
  return normalized;
}

export function integer(
  value: unknown,
  min: number,
  max: number,
  message?: string,
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    return invalid(message);
  return value;
}

export function identifier(value: unknown): string {
  const id = text(value, 1, 80);
  if (!/^[A-Za-z0-9_-]+$/.test(id))
    return invalid("Некорректный идентификатор.");
  return id;
}

export function instant(value: unknown): Date {
  if (
    typeof value !== "string" ||
    value.length > 40 ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value,
    )
  )
    return invalid("Укажите дату и время с часовым поясом.");
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return invalid("Некорректная дата.");
  // JavaScript normalizes impossible dates such as February 30; reject them first.
  calendarDay(value.slice(0, 10));
  return date;
}

export function calendarDay(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return invalid("Укажите дату в формате ГГГГ-ММ-ДД.");
  const date = new Date(`${value}T12:00:00Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    return invalid("Некорректная дата.");
  return value;
}

const serviceKeys = [
  "name",
  "description",
  "active",
  "priceRub",
  "minDurationMinutes",
  "maxDurationMinutes",
  "stepMinutes",
  "bufferMinutes",
] as const;
export type ServiceInput = Omit<StudioService, "id">;

export function serviceInput(
  value: unknown,
  previous?: ServiceInput,
): ServiceInput {
  const input = object(value);
  onlyKeys(input, serviceKeys);
  if (previous && Object.keys(input).length === 0)
    invalid("Укажите хотя бы одно изменение.");
  const merged = { ...previous, ...input };
  const name = text(
    merged.name,
    1,
    120,
    "Название услуги: от 1 до 120 символов.",
  );
  const description = text(
    merged.description,
    0,
    2_000,
    "Описание слишком длинное.",
  );
  if (typeof merged.active !== "boolean")
    invalid("Укажите, доступна ли услуга.");
  const priceRub =
    merged.priceRub === null
      ? null
      : integer(
          merged.priceRub,
          0,
          10_000_000,
          "Некорректная тестовая стоимость.",
        );
  const minDurationMinutes = integer(merged.minDurationMinutes, 15, 720);
  const maxDurationMinutes = integer(merged.maxDurationMinutes, 15, 720);
  const stepMinutes = integer(merged.stepMinutes, 15, 240);
  const bufferMinutes = integer(merged.bufferMinutes, 0, 180);
  if (
    maxDurationMinutes < minDurationMinutes ||
    (maxDurationMinutes - minDurationMinutes) % stepMinutes !== 0
  )
    invalid("Диапазон длительности должен соответствовать шагу услуги.");
  return {
    name,
    description,
    active: merged.active as boolean,
    priceRub,
    minDurationMinutes,
    maxDurationMinutes,
    stepMinutes,
    bufferMinutes,
  };
}

export function weeklyHours(value: unknown): WeeklyHours[] {
  if (!Array.isArray(value) || value.length !== 7)
    return invalid("Нужно расписание всех семи дней недели.");
  const hours = value.map((item) => {
    const row = object(item);
    onlyKeys(row, ["weekday", "opensAt", "closesAt"]);
    const weekday = integer(row.weekday, 0, 6);
    if (row.opensAt === null && row.closesAt === null)
      return { weekday, opensAt: null, closesAt: null };
    for (const time of [row.opensAt, row.closesAt]) {
      if (typeof time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))
        invalid(
          "Время работы должно быть в формате ЧЧ:ММ или оба значения null.",
        );
    }
    const opensAt = row.opensAt as string;
    const closesAt = row.closesAt as string;
    if (closesAt <= opensAt)
      invalid("Закрытие должно быть позже открытия в тот же день.");
    return { weekday, opensAt, closesAt };
  });
  if (new Set(hours.map((row) => row.weekday)).size !== 7)
    invalid("Каждый день недели должен встречаться один раз.");
  return hours.sort((a, b) => a.weekday - b.weekday);
}

// Normalize Russian local forms to +7 and keep international input in +country-code form.
function bookingPhone(value: unknown): string {
  const message = "Укажите телефон с кодом страны, например +7 900 000-00-00.";
  const phone = text(value, 7, 40, message).replace(/[ .()\u00a0\u202f-]/g, "");
  if (/^[+]7\d{10}$/.test(phone)) return phone;
  if (/^[78]\d{10}$/.test(phone)) return "+7" + phone.slice(1);
  if (/^\d{10}$/.test(phone)) return "+7" + phone;
  if (/^[+][1-9]\d{6,14}$/.test(phone) && !phone.startsWith("+7")) return phone;
  return invalid(message);
}

// Store the case-insensitive username without its display prefix.
function bookingTelegram(value: unknown): string {
  const message = "Укажите ник в Telegram латиницей, например @test_author.";
  const username = text(value, 1, 33, message).replace(/^@/, "");
  if (!/^[a-zA-Z0-9_]{1,32}$/.test(username) || !/[a-zA-Z0-9]/.test(username))
    return invalid(message);
  return username.toLowerCase();
}

export function bookingInput(value: unknown): BookingInput {
  const row = object(value);
  onlyKeys(row, [
    "serviceId",
    "durationMinutes",
    "startsAt",
    "customerName",
    "customerPhone",
    "customerTelegram",
    "idempotencyKey",
  ]);
  const idempotencyKey = text(
    row.idempotencyKey,
    16,
    100,
    "Некорректный ключ запроса.",
  );
  if (!/^[A-Za-z0-9_-]+$/.test(idempotencyKey))
    invalid("Некорректный ключ запроса.");
  return {
    serviceId: identifier(row.serviceId),
    durationMinutes: integer(row.durationMinutes, 15, 720),
    startsAt: instant(row.startsAt).toISOString(),
    customerName: text(
      row.customerName,
      1,
      120,
      "Укажите имя до 120 символов.",
    ),
    customerPhone: bookingPhone(row.customerPhone),
    customerTelegram: bookingTelegram(row.customerTelegram),
    idempotencyKey,
  };
}

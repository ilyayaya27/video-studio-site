export const STUDIO_TIME_ZONE = "Europe/Moscow";
export const MAX_WEEK_OFFSET = 7;

/** The prototype uses this catalog. LiveBooking loads its services from /api/catalog. */
export const FORMATS = {
  blog: {
    name: "Видео для блога",
    hint: "Авторский выпуск, обзор или экспертное видео.",
  },
  podcast: {
    name: "Видеоподкаст",
    hint: "Разговорный выпуск. Число участников и расстановку согласуем заранее.",
  },
  interview: {
    name: "Интервью",
    hint: "Ведущий и гость: один разговор, разные точки зрения.",
  },
  shorts: {
    name: "Reels / Shorts",
    hint: "Вертикальные ролики и серии коротких видео.",
  },
} as const;

export type FormatId = keyof typeof FORMATS;
export type Duration = 1 | 2 | 3;

export function isFormatId(value: unknown): value is FormatId {
  return typeof value === "string" && Object.hasOwn(FORMATS, value);
}

/** Calendar-only dates use UTC noon; no browser timezone arithmetic is involved. */
export function calendarDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError("Expected a YYYY-MM-DD calendar date");
  }
  const date = new Date(`${value}T12:00:00Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new RangeError("Invalid calendar date");
  }
  return date;
}

export function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Use the studio's date when the browser and Moscow are on different calendar days. */
export function moscowToday(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: STUDIO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Preserve the prototype's next-week demonstration, including on Mondays. */
export function nextMonday(today: string): string {
  const date = calendarDate(today);
  const offset = (8 - date.getUTCDay()) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + offset);
  return dateKey(date);
}

export function weekDays(baseMonday: string, weekOffset: number): string[] {
  if (
    !Number.isInteger(weekOffset) ||
    weekOffset < 0 ||
    weekOffset > MAX_WEEK_OFFSET
  ) {
    throw new RangeError("Week offset is outside the demonstration range");
  }
  const start = calendarDate(baseMonday);
  return Array.from({ length: 5 }, (_, index) => {
    const day = new Date(start);
    day.setUTCDate(day.getUTCDate() + weekOffset * 7 + index);
    return dateKey(day);
  });
}

/** Invented demonstration occupancy, never a real studio availability source. */
export function demoSlots(day: string, duration: Duration) {
  const blocked =
    calendarDate(day).getUTCDate() % 2 === 0 ? [14, 15] : [12, 13];
  return [10, 12, 14, 16, 18].map((hour) => ({
    hour,
    available:
      hour + duration <= 20 &&
      !blocked.some(
        (occupiedHour) =>
          hour < occupiedHour + 1 && hour + duration > occupiedHour,
      ),
  }));
}

export function formatDay(day: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: STUDIO_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "long",
  }).format(calendarDate(day));
}

export function formatMonthRange(days: string[]): string {
  if (days.length === 0) return "";
  const formatter = new Intl.DateTimeFormat("ru-RU", {
    timeZone: STUDIO_TIME_ZONE,
    month: "long",
    year: "numeric",
  });
  return formatter.formatRange(
    calendarDate(days[0]),
    calendarDate(days[days.length - 1]),
  );
}

export function formatClock(hour: number): string {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(Date.UTC(2026, 0, 1, hour)));
}

export function formatDuration(duration: Duration): string {
  return new Intl.NumberFormat("ru-RU", {
    style: "unit",
    unit: "hour",
    unitDisplay: "long",
  }).format(duration);
}

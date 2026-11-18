export class AdminRequestError extends Error {
  constructor(
    public status: number,
    public code: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = "AdminRequestError";
  }
}

function safeMessage(status: number, code?: string): string {
  if (code === "INVALID_SETUP_TOKEN")
    return "Одноразовая ссылка недействительна или истекла. Нужна новая защищённая ссылка настройки.";
  if (code === "SETUP_UNAVAILABLE")
    return "Настройка администратора недоступна. Если доступ уже создан, перейди ко входу.";
  if (code === "DATABASE_UNAVAILABLE")
    return "Хранилище записей временно недоступно. Введённые данные остались в форме. Попробуй позже.";
  if (code === "INVALID_CREDENTIALS")
    return "Имя пользователя или пароль не подошли. Проверь данные и повтори.";
  if (status === 401)
    return "Сессия закончилась или данные для входа неверны. Войди ещё раз.";
  if (status === 403)
    return "Доступ не разрешён. Проверь адрес сайта и ссылку настройки.";
  if (status === 429)
    return "Слишком много попыток. Подожди немного и повтори.";
  if (status === 409)
    return "Данные уже изменились или время пересекается с записью. Обнови список и проверь выбор.";
  if (status === 410 || code === "SETUP_EXPIRED")
    return "Ссылка настройки истекла. Нужна новая защищённая ссылка.";
  if (status === 400 || status === 422)
    return "Проверь заполненные поля, длительность и границы времени.";
  if (status === 404) return "Запись больше не найдена. Обнови список.";
  return "Не удалось выполнить запрос. Изменения в форме сохранены — попробуй ещё раз.";
}

/**
 * Admin pages share a same-origin cookie session. Login and bootstrap opt out
 * of the default 401 redirect so they can display credential errors inline.
 */
export async function adminRequest<T>(
  url: string,
  init: RequestInit = {},
  redirectOnUnauthorized = true,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new AdminRequestError(
      0,
      undefined,
      "Нет связи с сервером. Проверь подключение и повтори — введённые данные остались в форме.",
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    const code =
      body &&
      typeof body === "object" &&
      "code" in body &&
      typeof body.code === "string"
        ? body.code
        : undefined;
    if (response.status === 401 && redirectOnUnauthorized)
      window.location.replace("/admin/login");
    throw new AdminRequestError(
      response.status,
      code,
      safeMessage(response.status, code),
    );
  }
  if (body === null)
    throw new AdminRequestError(
      0,
      undefined,
      "Сервер вернул неполный ответ. Попробуй обновить данные.",
    );
  return body as T;
}

export function requestMessage(error: unknown): string {
  return error instanceof AdminRequestError
    ? error.message
    : "Не удалось выполнить действие. Попробуй ещё раз.";
}

export function displayMoscow(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Дата не определена";
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** Interpret datetime-local fields as Moscow time and reject normalized invalid dates. */
export function moscowInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00+03:00`);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value;
  if (
    `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}` !==
    value
  )
    return null;
  return date.toISOString();
}

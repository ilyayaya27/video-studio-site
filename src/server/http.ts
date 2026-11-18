export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function appOrigin(): string {
  const value = process.env.APP_ORIGIN;
  if (!value)
    throw new ApiError(
      503,
      "NOT_CONFIGURED",
      "Адрес сайта ещё не настроен.",
    );
  try {
    const url = new URL(value);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== "/"
    )
      throw new Error();
    return url.origin;
  } catch {
    throw new ApiError(
      503,
      "NOT_CONFIGURED",
      "Адрес сайта ещё не настроен.",
    );
  }
}
// Use the configured public origin for writes because the reverse proxy forwards to loopback.
export function requireSameOrigin(request: Request, origin = appOrigin()) {
  if (request.headers.get("origin") !== origin)
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Открой форму на сайте и повтори действие.",
    );
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none")
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Открой форму на сайте и повтори действие.",
    );
}
export async function readJson(
  request: Request,
): Promise<Record<string, unknown>> {
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    throw new ApiError(415, "INVALID_INPUT", "Отправь форму в формате JSON.");
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "INVALID_INPUT", "Заполни форму.");
  // Enforce the limit as bytes arrive, even with no Content-Length header.
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 16384) {
      await reader.cancel();
      throw new ApiError(
        413,
        "INVALID_INPUT",
        "Слишком большой запрос. Сократи текст.",
      );
    }
    chunks.push(value);
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new ApiError(
      400,
      "INVALID_INPUT",
      "Не удалось прочитать форму. Проверь поля и повтори.",
    );
  }
}
// Store errors with these codes carry user-facing messages safe to return.
const SAFE_CODES = new Set([
  "CONFLICT",
  "INVALID_INPUT",
  "SERVICE_NOT_FOUND",
  "SERVICE_DISABLED",
  "SLOT_UNAVAILABLE",
  "IDEMPOTENCY_CONFLICT",
  "NOT_FOUND",
  "SCHEDULE_CONFLICT",
  "BOOKING_CANCELLED",
  "DATABASE_UNAVAILABLE",
]);
export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError)
    return Response.json(
      { error: error.message, code: error.code },
      { status: error.status, headers: { "Cache-Control": "no-store" } },
    );
  if (
    error instanceof Error &&
    "code" in error &&
    "status" in error &&
    SAFE_CODES.has(String(error.code))
  ) {
    return Response.json(
      { error: error.message, code: error.code },
      {
        status: Number(error.status),
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
  console.error(
    "eyecatcher request failed; details suppressed to protect credentials and customer input",
  );
  return Response.json(
    {
      error: "Не удалось выполнить запрос. Повтори немного позже.",
      code: "UNAVAILABLE",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
// A proxy must always fetch fresh availability and must never cache an admin response.
export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

import { rateLimit } from "@/server/auth";
import {
  ApiError,
  appOrigin,
  errorResponse,
  json,
  readJson,
  requireSameOrigin,
} from "@/server/http";
import { createBooking } from "@/server/store";

export async function POST(request: Request) {
  try {
    const origin = appOrigin();
    if (
      process.env.BOOKING_MODE !== "database" ||
      request.headers.get("host") !== new URL(origin).host
    )
      throw new ApiError(404, "NOT_FOUND", "Страница не найдена.");
    requireSameOrigin(request, origin);
    rateLimit("booking-preview", 30, 5 * 60 * 1000);
    const result = await createBooking(await readJson(request), "preview");
    return json({ booking: result.booking }, result.replayed ? 200 : 201);
  } catch (error) {
    return errorResponse(error);
  }
}

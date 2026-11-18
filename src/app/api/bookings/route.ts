import { createBooking } from "@/server/store";
import { rateLimit } from "@/server/auth";
import {
  json,
  errorResponse,
  readJson,
  requireSameOrigin,
} from "@/server/http";
// The same request key gets HTTP 200 on a successful replay. A new booking gets HTTP 201.
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    rateLimit("booking-global", 60, 10 * 60 * 1000);
    const input = await readJson(request);
    const result = await createBooking(input);
    return json({ booking: result.booking }, result.replayed ? 200 : 201);
  } catch (error) {
    return errorResponse(error);
  }
}

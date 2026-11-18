import { rateLimit } from "@/server/auth";
import { errorResponse, json, readJson, requireSameOrigin } from "@/server/http";
import { requirePublicBooking } from "@/server/public-booking";
import { createBooking } from "@/server/store";

export async function POST(request: Request) {
  try {
    const { origin } = requirePublicBooking();
    requireSameOrigin(request, origin);
    // Use a separate quota so public traffic cannot exhaust the private form's limit.
    rateLimit("public-booking-requests", 30, 5 * 60 * 1000);
    const input = await readJson(request);
    const result = await createBooking(input, "public");
    return json({ booking: result.booking }, result.replayed ? 200 : 201);
  } catch (error) {
    return errorResponse(error);
  }
}

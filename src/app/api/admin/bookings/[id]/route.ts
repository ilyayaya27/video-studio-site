import { requireAdmin } from "@/server/auth";
import { cancelBooking, confirmBooking } from "@/server/store";
import {
  json,
  errorResponse,
  readJson,
  requireSameOrigin,
  ApiError,
} from "@/server/http";
// Confirmation is serialized with other calendar writes. Cancellation keeps the history.
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    await requireAdmin();
    const body = await readJson(request);
    if (body.status !== "cancelled" && body.status !== "confirmed")
      throw new ApiError(
        400,
        "INVALID_INPUT",
        "Укажите, подтвердить или отменить запись.",
      );
    const { id } = await context.params;
    const update = body.status === "confirmed" ? confirmBooking : cancelBooking;
    return json({ booking: await update(id) });
  } catch (error) {
    return errorResponse(error);
  }
}

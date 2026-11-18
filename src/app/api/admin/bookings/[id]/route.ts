import { requireAdmin } from "@/server/auth";
import { cancelBooking } from "@/server/store";
import {
  json,
  errorResponse,
  readJson,
  requireSameOrigin,
  ApiError,
} from "@/server/http";
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    await requireAdmin();
    const body = await readJson(request);
    if (body.status !== "cancelled")
      throw new ApiError(
        400,
        "INVALID_INPUT",
        "Доступна только отмена записи.",
      );
    return json({ booking: await cancelBooking((await context.params).id) });
  } catch (error) {
    return errorResponse(error);
  }
}

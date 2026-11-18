import { requireAdmin } from "@/server/auth";
import { updateService } from "@/server/store";
import {
  json,
  errorResponse,
  readJson,
  requireSameOrigin,
} from "@/server/http";
// Send only changed fields. The store merges them with the current service and validates the result.
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    await requireAdmin();
    return json({
      service: await updateService(
        (await context.params).id,
        await readJson(request),
      ),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

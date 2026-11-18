import { requireAdmin } from "@/server/auth";
import { updateHours } from "@/server/store";
import {
  json,
  errorResponse,
  readJson,
  requireSameOrigin,
} from "@/server/http";
export async function PUT(request: Request) {
  try {
    requireSameOrigin(request);
    await requireAdmin();
    const body = await readJson(request);
    return json({ hours: await updateHours(body.hours) });
  } catch (error) {
    return errorResponse(error);
  }
}

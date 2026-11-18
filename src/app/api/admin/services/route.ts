import { requireAdmin } from "@/server/auth";
import { createService } from "@/server/store";
import {
  json,
  errorResponse,
  readJson,
  requireSameOrigin,
} from "@/server/http";
// Service edits apply to future bookings. Existing bookings keep the saved service name and price.
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await requireAdmin();
    return json({ service: await createService(await readJson(request)) }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

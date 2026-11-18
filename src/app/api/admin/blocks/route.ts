import { requireAdmin } from "@/server/auth";
import { createBlock } from "@/server/store";
import {
  json,
  errorResponse,
  readJson,
  requireSameOrigin,
} from "@/server/http";
// A maintenance block occupies the same room as a booking and uses the same overlap constraint.
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await requireAdmin();
    return json({ block: await createBlock(await readJson(request)) }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

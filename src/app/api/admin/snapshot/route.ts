import { requireAdmin } from "@/server/auth";
import { getAdminSnapshot } from "@/server/store";
import { json, errorResponse } from "@/server/http";
export const dynamic = "force-dynamic";
// This is the private read endpoint for booking contacts and calendar administration.
export async function GET() {
  try {
    await requireAdmin();
    return json(await getAdminSnapshot());
  } catch (error) {
    return errorResponse(error);
  }
}

import { currentAdmin, hasAdmin } from "@/server/auth";
import { json, errorResponse } from "@/server/http";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    return json({
      authenticated: !!(await currentAdmin()),
      setupRequired: !(await hasAdmin()),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

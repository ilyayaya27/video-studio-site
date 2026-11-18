import { currentAdmin, hasAdmin } from "@/server/auth";
import { json, errorResponse } from "@/server/http";
export const dynamic = "force-dynamic";
// Send only access flags before login. The dashboard loads its data from the protected snapshot.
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

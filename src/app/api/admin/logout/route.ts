import { logout } from "@/server/auth";
import { json, errorResponse, requireSameOrigin } from "@/server/http";
// Invalidate the stored session and expire its browser cookie.
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await logout();
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

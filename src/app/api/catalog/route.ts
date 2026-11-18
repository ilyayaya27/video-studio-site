import { getCatalog } from "@/server/store";
import { json, errorResponse } from "@/server/http";
export const dynamic = "force-dynamic";
// The storefront reads the active catalog so admin changes are visible without rebuilding.
export async function GET() {
  try {
    return json(await getCatalog());
  } catch (error) {
    return errorResponse(error);
  }
}

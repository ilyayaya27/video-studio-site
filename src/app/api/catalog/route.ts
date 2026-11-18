import { getCatalog } from "@/server/store";
import { json, errorResponse } from "@/server/http";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    return json(await getCatalog());
  } catch (error) {
    return errorResponse(error);
  }
}

import { getAvailability } from "@/server/store";
import { json, errorResponse } from "@/server/http";
export const dynamic = "force-dynamic";
// The date is a Moscow calendar day. The store returns UTC timestamps for each slot.
export async function GET(request: Request) {
  try {
    const p = new URL(request.url).searchParams;
    return json(
      await getAvailability({
        serviceId: p.get("serviceId") ?? "",
        date: p.get("date") ?? "",
        durationMinutes: Number(p.get("durationMinutes")),
      }),
    );
  } catch (error) {
    return errorResponse(error);
  }
}

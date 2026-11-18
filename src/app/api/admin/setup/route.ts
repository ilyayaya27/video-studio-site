import { setup } from "@/server/auth";
import {
  json,
  errorResponse,
  readJson,
  requireSameOrigin,
} from "@/server/http";
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await setup(await readJson(request));
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

import { requireAdmin } from "@/server/auth";
import { deleteBlock } from "@/server/store";
import { json, errorResponse, requireSameOrigin } from "@/server/http";
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    await requireAdmin();
    await deleteBlock((await context.params).id);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

import { assertSameOrigin, clientIp, errorResponse } from "@/lib/builder/server";
import { readClientOrder, transcribeAnswer } from "@/lib/builder/orders";
import { limitOrders } from "@/lib/builder/submissions";
import { readRecording } from "@/lib/builder/voice";

export const runtime = "nodejs";
export const maxDuration = 90;
// Voice answer in the order chat: WAV in, transcript out. Saved only when the client sends it.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const { id } = await params;
    const token = request.headers.get("x-order-token");
    await readClientOrder(id, token);
    await limitOrders(clientIp(request), "voice");
    const text = await transcribeAnswer(id, token, await readRecording(request));
    return Response.json({ text }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

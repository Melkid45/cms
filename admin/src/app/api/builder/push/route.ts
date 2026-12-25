import { pushAction, pushPublicKey, runPushAction } from "@/lib/builder/push";
import { authorizeWrite, errorResponse, readJson, StoreError } from "@/lib/builder/server";

export const runtime = "nodejs";
// Notifications of the phone app: every signed-in person switches their own devices.
export async function GET(request: Request) {
  try {
    await authorizeWrite(request);
    return Response.json({ key: await pushPublicKey() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const user = await authorizeWrite(request);
    const parsed = pushAction.safeParse(await readJson(request, 5000));
    if (!parsed.success) throw new StoreError("This browser cannot receive notifications.");
    await runPushAction(user, parsed.data);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

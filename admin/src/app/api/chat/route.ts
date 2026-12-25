import { after } from "next/server";
import { afterVisitorMessage, visitorInput, visitorMessages, visitorSend } from "@/lib/builder/chat";
import { clientIp, errorResponse, readJson, StoreError } from "@/lib/builder/server";

export const runtime = "nodejs";
// Public chat of a website (lib/builder/chat.ts). The visitor's key travels in a header, never in the address.
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const messages = await visitorMessages(params.get("site") || "", params.get("id") || "", request.headers.get("x-chat-key") || "");
    return Response.json({ messages }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).host !== (request.headers.get("host") || new URL(request.url).host)) throw new StoreError("Invalid origin.", 403);
    const parsed = visitorInput.safeParse(await readJson(request, 10000));
    if (!parsed.success) throw new StoreError("Check the message.");
    if (parsed.data.website) return Response.json({ ok: true });
    const { id, key, message, first } = await visitorSend(parsed.data, clientIp(request));
    // Copied: the request is over when this runs.
    const headers = new Headers(request.headers);
    if (id && message) after(() => afterVisitorMessage(parsed.data.site, id, message.id, first, headers));
    return Response.json({ ok: true, id, key });
  } catch (error) {
    return errorResponse(error);
  }
}

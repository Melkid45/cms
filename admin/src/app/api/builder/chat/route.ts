import { chatAction, chatOverview, runChatAction } from "@/lib/builder/chat";
import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";

// Chat of the selected website: super admin and the website's client (customer data: no designers).
async function access(request: Request) {
  const found = await authorizeSite(request);
  if (found.identity.role === "designer") throw new StoreError("The chat is answered by the website owner.", 403);
  return found;
}
export async function GET(request: Request) {
  try {
    const { site } = await access(request);
    return Response.json(await chatOverview(site.id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const { site } = await access(request);
    const parsed = chatAction.safeParse(await readJson(request, 10000));
    if (!parsed.success) throw new StoreError("Check the message.");
    await runChatAction(site.id, parsed.data);
    return Response.json(await chatOverview(site.id));
  } catch (error) {
    return errorResponse(error);
  }
}

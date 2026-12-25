import { after } from "next/server";
import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { flowAction, flowInput, knownSeller, orderLinkBase, readFlow, runFlow, saveFlow, tellBuyer, tellCouriers, withProducts } from "@/lib/builder/order-flow";
import { sharedToken } from "@/lib/builder/crm/telegram";
import { readPublicProject } from "@/lib/builder/products/public";
import { authorizeSite, readRegistry } from "@/lib/builder/sites";
import { mailConnection } from "@/lib/builder/smtp";

// Order steps of the selected shop: settings and what is done with an order. Super admin and the
// website's client; designers do not see customer data.
async function access(request: Request) {
  const found = await authorizeSite(request);
  if (found.identity.role === "designer") throw new StoreError("Orders are managed by the shop owner.", 403);
  return found;
}
async function mailReady(siteId: string) {
  try {
    const connection = await mailConnection(siteId);
    connection?.transport.close();
    return !!connection;
  } catch {
    return false;
  }
}
export async function GET(request: Request) {
  try {
    const { site } = await access(request);
    const project = await readPublicProject(site.id, site.key);
    return Response.json(
      {
        settings: await readFlow(site.id),
        known: knownSeller(project, (await readRegistry()).companies.find((c) => c.id === site.companyId)?.register),
        link: await orderLinkBase(site, request.headers),
        mail: await mailReady(site.id),
        telegram: !!sharedToken(),
        languages: project.languages?.enabled ?? [project.pages[0]?.locale ?? "en"],
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export async function PUT(request: Request) {
  try {
    const { site } = await access(request);
    const parsed = flowInput.safeParse(await readJson(request, 60000));
    if (!parsed.success) throw new StoreError("Check the fields.");
    return Response.json({ settings: await saveFlow(site.id, parsed.data) });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const { site, identity } = await access(request);
    const parsed = flowAction.safeParse(await readJson(request, 60000));
    if (!parsed.success) throw new StoreError("Check the fields.");
    const { order, changed } = await runFlow(site.id, parsed.data, identity);
    const headers = new Headers(request.headers);
    if (changed) after(() => Promise.all([tellBuyer(site, order, headers), tellCouriers(site.id, order)]));
    return Response.json((await withProducts(site.id, [order], "en"))[0]);
  } catch (error) {
    return errorResponse(error);
  }
}

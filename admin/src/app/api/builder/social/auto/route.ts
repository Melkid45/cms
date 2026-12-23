import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import { autoCommand, autoInput, autoOverview } from "@/lib/builder/social/auto";
export const runtime = "nodejs";
export const maxDuration = 120;
const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });

// Autoposting plan (BUILDER.md → Autoposting plan): every account with access to the website.
export async function GET(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    return json(await autoOverview(site, identity));
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    const { site, identity } = await authorizeSite(request);
    const body = autoInput.safeParse(await readJson(request, 20000));
    if (!body.success) throw new StoreError("Check the answers and try again.");
    return json({ plan: await autoCommand(site, identity, body.data) });
  } catch (e) {
    return errorResponse(e);
  }
}

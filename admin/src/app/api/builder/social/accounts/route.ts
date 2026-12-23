import { z } from "zod";
import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import {
  accountsOverview,
  chooseMetaPage,
  disconnect,
} from "@/lib/builder/social/accounts";
import { disconnectZernio } from "@/lib/builder/social/zernio";
import { NETWORKS } from "@/lib/builder/social/shared";

export const runtime = "nodejs";
// Connected social accounts of the selected website: everyone with access to it (no tokens in the answer).

export async function GET(request: Request) {
  try {
    const { site } = await authorizeSite(request);
    return Response.json(await accountsOverview(site.id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

const choice = z
  .object({ pageId: z.string().regex(/^\d{1,40}$/), instagram: z.boolean() })
  .strict();

export async function PATCH(request: Request) {
  try {
    const { site } = await authorizeSite(request);
    const parsed = choice.safeParse(await readJson(request, 1000));
    if (!parsed.success) throw new StoreError("Choose a Facebook Page.");
    await chooseMetaPage(site.id, parsed.data.pageId, parsed.data.instagram);
    return Response.json(await accountsOverview(site.id));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const { site } = await authorizeSite(request);
    const provider = new URL(request.url).searchParams.get("provider");
    const network = NETWORKS.find((n) => n === new URL(request.url).searchParams.get("network"));
    if (network) {
      await disconnectZernio(site.id, network);
      return Response.json(await accountsOverview(site.id));
    }
    if (provider !== "meta" && provider !== "tiktok")
      throw new StoreError("Unknown network.");
    await disconnect(site.id, provider);
    return Response.json(await accountsOverview(site.id));
  } catch (error) {
    return errorResponse(error);
  }
}

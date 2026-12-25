import { after } from "next/server";
import { readJson } from "@/lib/builder/server";
import type { TgUpdate } from "@/lib/builder/approvals/service";
import { checkSharedWebhook, handleShared } from "@/lib/builder/telegram-shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Telegram calls this address for the shared bot (lib/builder/telegram-shared.ts). The secret path
// and Telegram's X-Telegram-Bot-Api-Secret-Token header must both match (HMAC of CMS_AUTH_SECRET).
export async function POST(request: Request, { params }: { params: Promise<{ secret: string }> }) {
  if (!checkSharedWebhook((await params).secret, request.headers.get("x-telegram-bot-api-secret-token")))
    return new Response("Not found", { status: 404 });
  let update: TgUpdate;
  try {
    update = (await readJson(request, 64 * 1024)) as TgUpdate;
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (typeof update?.update_id !== "number") return new Response("Bad request", { status: 400 });
  after(() => handleShared(update).catch(() => "error"));
  return Response.json({ ok: true });
}

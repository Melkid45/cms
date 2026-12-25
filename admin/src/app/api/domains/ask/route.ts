import { matchHost } from "@/lib/builder/domains/lookup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Own server only (BUILDER.md → Own server): before the web server gets an HTTPS certificate for
// a host it asks here. 200 = a connected, verified domain (or its www), anything else = no
// certificate. Only for programs on the same machine: Next fills X-Forwarded-For with the
// caller's address, and the web server overwrites it with the visitor's.
const LOOPBACK = /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/;
export async function GET(request: Request) {
  const from = request.headers.get("x-forwarded-for");
  if (from && !LOOPBACK.test(from.trim())) return new Response(null, { status: 404 });
  const host = (new URL(request.url).searchParams.get("domain") || "").trim().toLowerCase();
  if (!host) return new Response(null, { status: 400 });
  const match = await matchHost(host);
  return new Response(null, { status: match.kind === "site" || match.kind === "redirect" ? 200 : 403 });
}

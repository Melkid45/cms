import { authorizeWrite, errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { findCompany } from "@/lib/builder/company-register";
import { addCompany, addWebsite, companyAction, moveWebsite } from "@/lib/builder/own-companies";

export const runtime = "nodejs";
// Register questions per account: 30 in ten minutes, in memory.
const asked = new Map<string, number[]>();
function mayAsk(id: string) {
  const since = Date.now() - 600_000, recent = (asked.get(id) ?? []).filter((at) => at > since);
  if (recent.length >= 30) throw new StoreError("Too many searches. Try again in ten minutes.", 429);
  asked.set(id, [...recent, Date.now()]);
}
// "My companies" of a client and of the super admin. Staff are stopped by staff-areas.ts.
export async function POST(request: Request) {
  try {
    const identity = await authorizeWrite(request);
    if (identity.role === "designer" || identity.areas) throw new StoreError("Companies are managed by their owner.", 403);
    const parsed = companyAction.safeParse(await readJson(request, 2000));
    if (!parsed.success) throw new StoreError("Enter a name, up to 100 characters.");
    const input = parsed.data;
    if (input.action === "find") {
      mayAsk(identity.id);
      return Response.json(await findCompany(input.number));
    }
    if (input.action === "add") return Response.json(await addCompany(identity, input), { status: 201 });
    if (input.action === "site") return Response.json(await addWebsite(identity, input), { status: 201 });
    return Response.json(await moveWebsite(identity, input));
  } catch (error) {
    return errorResponse(error);
  }
}

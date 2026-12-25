import { assertSameOrigin, clientIp, errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { findCompany } from "@/lib/builder/company-register";
import { readClientOrder, setOrderCompany } from "@/lib/builder/orders";
import { limitOrders } from "@/lib/builder/submissions";

export const runtime = "nodejs";
// The client's company from the public register, by its number. An empty number takes it off.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    await limitOrders(clientIp(request), "company");
    const { id } = await params;
    const token = request.headers.get("x-order-token");
    await readClientOrder(id, token);
    const body = (await readJson(request, 200)) as { number?: unknown } | null;
    if (typeof body?.number !== "string" || body.number.length > 20) throw new StoreError("Enter the registration number.");
    return Response.json(await setOrderCompany(id, token, body.number.trim() ? await findCompany(body.number) : undefined));
  } catch (error) {
    return errorResponse(error);
  }
}

import { errorResponse, readJson, StoreError } from "@/lib/builder/server";
import { authorizeSite } from "@/lib/builder/sites";
import { addStaff, changeStaff, deleteStaff, listStaff, newStaff, staffChange, staffRef } from "@/lib/builder/staff";

// Staff of the selected website: super admin and the website's client. Staff themselves are
// stopped earlier (staff-areas.ts has no rule for this address).
async function access(request: Request) {
  const { identity, site } = await authorizeSite(request);
  if (identity.role === "designer" || identity.areas) throw new StoreError("Staff is managed by the owner of the website.", 403);
  return site.id;
}
const answer = async (siteId: string) => Response.json(await listStaff(siteId), { headers: { "Cache-Control": "no-store" } });
export async function GET(request: Request) {
  try {
    return await answer(await access(request));
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const siteId = await access(request);
    const parsed = newStaff.safeParse(await readJson(request, 10000));
    if (!parsed.success) throw new StoreError("Enter a name, a valid email, a password of at least 12 characters, and choose what the person works with.");
    await addStaff(siteId, parsed.data);
    return await answer(siteId);
  } catch (error) {
    return errorResponse(error);
  }
}
export async function PATCH(request: Request) {
  try {
    const siteId = await access(request);
    const parsed = staffChange.safeParse(await readJson(request, 10000));
    if (!parsed.success) throw new StoreError("Check the fields: a password has at least 12 characters, and at least one part is chosen.");
    await changeStaff(siteId, parsed.data);
    return await answer(siteId);
  } catch (error) {
    return errorResponse(error);
  }
}
export async function DELETE(request: Request) {
  try {
    const siteId = await access(request);
    const parsed = staffRef.safeParse(await readJson(request, 1000));
    if (!parsed.success) throw new StoreError("Choose a person.");
    await deleteStaff(siteId, parsed.data.id);
    return await answer(siteId);
  } catch (error) {
    return errorResponse(error);
  }
}

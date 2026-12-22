import { errorResponse, readProject } from "@/lib/builder/server";
import { crmAccess } from "@/lib/builder/crm/access";
import { crmStore } from "@/lib/builder/crm/store";
import { readBookings } from "@/lib/builder/booking/store";
import { readCatalog } from "@/lib/builder/products/store";
import { onboardingStore } from "@/lib/builder/onboarding/store";
import { shopInUse } from "@/lib/builder/admin-navigation";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const { site } = await crmAccess(request);
    const [project, catalog, bookings, crm, onboarding] = await Promise.all([
      readProject(site.id),
      readCatalog(site.id),
      readBookings(site.id),
      crmStore(
        site.id,
        (data) =>
          !!(
            data.settings.autoDeal ||
            data.contacts.length ||
            data.deals.length ||
            data.tasks.length
          ),
        false,
      ),
      onboardingStore(
        (data) => data.items.some((item) => item.siteId === site.id),
        false,
      ),
    ]);
    return Response.json(
      {
        shop: shopInUse(project, catalog.products.length),
        bookings: bookings.settings.enabled || bookings.items.length > 0,
        crm,
        onboarding,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

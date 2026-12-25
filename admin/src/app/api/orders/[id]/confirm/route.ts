import {
  assertSameOrigin,
  errorResponse,
  readJson,
  StoreError,
} from "@/lib/builder/server";
import {
  clientView,
  readClientOrder,
  confirmClientOrder,
  confirmInput,
  linkOrder,
} from "@/lib/builder/orders";
import { accountIdentity, emailFree, saveAccount } from "@/lib/builder/accounts";
import { createSession, sessionCookie, sessionSeconds } from "@/lib/builder/auth";
import { siteCookie } from "@/lib/builder/site-links";
import { createCompany, createSite } from "@/lib/builder/sites";
import { publicPrices, startBilling } from "@/lib/builder/billing";
import { notifyTeam } from "@/lib/builder/notifications";
import { startForOrder } from "@/lib/builder/onboarding/actions";
export const runtime = "nodejs";
// Client confirms the brief and plan: the order goes to the team, a company and a
// draft website are created from the sample site, and billing starts.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { id } = await params;
    const parsed = confirmInput.safeParse(await readJson(request, 2000));
    if (!parsed.success) throw new StoreError("Choose a plan and a password of at least 12 characters.");
    const token = request.headers.get("x-order-token");
    const { password } = parsed.data;
    // Before anything is made: the order must not be confirmed without the account.
    if (password && !(await emailFree((await readClientOrder(id, token)).contact.email)))
      throw new StoreError("This email already has an account. Sign in and add the website there: the circle at the bottom on a phone, or the company name in the menu.", 409);
    const prices = await publicPrices();
    const order = await confirmClientOrder(
      id,
      token,
      parsed.data.plan,
      parsed.data.pack,
      prices[parsed.data.pack].hours,
    );
    const business = (order.answers.business || "New client").slice(0, 100);
    const company = await createCompany({ name: business }, { register: order.register });
    const site = await createSite({ companyId: company.id, name: business }, { draft: true });
    await startBilling({
      siteId: site.id,
      companyId: company.id,
      orderId: order.id,
      email: order.contact.email,
      plan: parsed.data.plan,
      pack: parsed.data.pack,
      business,
    });
    let linked = await linkOrder(
      order.id,
      { companyId: company.id, siteId: site.id },
      `Draft website created: /site/${site.key}`,
    );
    // Onboarding autopilot: the client continues with the AI consultation on the order page.
    const onboarding = await startForOrder({
      id: order.id,
      siteId: site.id,
      companyId: company.id,
      business,
      answers: order.answers,
    }).catch(() => undefined);
    const headers = new Headers({ "Cache-Control": "no-store" });
    if (password) {
      const account = await saveAccount({ name: order.contact.name, email: order.contact.email, password, role: "client", scope: { companies: [company.id], sites: [] } });
      linked = await linkOrder(order.id, { accountId: account.id }, "The client made their login");
      const identity = await accountIdentity(account.id, account.version);
      if (identity) {
        const seconds = sessionSeconds(request, identity);
        headers.append("Set-Cookie", sessionCookie(request, createSession(Date.now(), identity, seconds), seconds));
        headers.append("Set-Cookie", `${siteCookie}=${site.id}; Path=/; Max-Age=31536000; SameSite=Lax`);
      }
    }
    await notifyTeam({
      kind: "order-confirmed",
      title: `Order #${order.number} confirmed`,
      text: `${business} confirmed the brief: ${parsed.data.pack} pack, ${parsed.data.plan} hosting. A draft website is ready. ${password ? "The client has a login. " : ""}${order.needsAction}`,
      href: `/dashboard/orders/${order.id}`,
    });
    return Response.json({ ...clientView(linked), onboarding: onboarding?.id }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

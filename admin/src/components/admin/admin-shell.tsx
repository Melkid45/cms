"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bell,
  Building2,
  CalendarDays,
  ChartLine,
  CheckCheck,
  ChevronDown,
  ClipboardList,
  Contact,
  FileText,
  Gauge,
  ImageIcon,
  Inbox,
  Layers,
  Wallet,
  LogOut,
  Megaphone,
  MessageCircle,
  LayoutGrid,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  PanelsTopLeft,
  Receipt,
  Search,
  Settings,
  Smartphone,
  ShoppingCart,
  Truck,
  ListChecks,
  Users,
  Wand2,
  Sparkles,
} from "lucide-react";
import { BrandLogo } from "./brand-logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { resetProject, useProject } from "@/lib/builder/client";
import type { Project } from "@/lib/builder/types";
import { confirmEditorLeave } from "@/components/builder/use-page-draft";
import { AccessContext } from "./access-context";
import {
  clientRoute,
  designerRoute,
  type Identity,
  type Role,
} from "@/lib/builder/access";
import { staffHome, staffRoute } from "@/lib/builder/staff-areas";
import { CompaniesDialog } from "./companies-dialog";
import { PhoneBar, usePhoneMenu, type Tab } from "./phone-nav";
import { PullRefresh } from "./pull-refresh";
import { LockOffer } from "./lock-offer";
import { NotificationsPanel, useNotifications } from "./notifications-panel";
import { currentPush, turnOffPush } from "@/lib/builder/push-client";
import { appHasPush } from "./phone-bridge";
import { useCrmBadge } from "./crm/use-crm-badge";
import { setCurrentSite } from "@/lib/builder/site-client";
import { sitePath } from "@/lib/builder/site-links";
import { SiteContext, type Workspace } from "./site-context";
import { euro } from "@/lib/builder/packs-shared";
import { useWalletBalance } from "./wallet-balance";
import { useAiPhotos } from "./catalog/ai-photos";
import { SitePicker, exitClient, initialsOf } from "./site-switcher";

type NavLink = {
  label: string;
  href: string;
  icon: typeof Gauge;
  exact?: boolean;
  // Roles that see the link in the menu.
  roles: Role[];
  staffOnly?: boolean;
};
// Studio items work across all clients; website items need a selected website. The owner
// sees one or the other (studio mode = no website selected); clients and designers
// always have a website, so they see every group their role allows.
type NavGroup = {
  title?: string;
  scope: "studio" | "website";
  items: NavLink[];
};
// Generated photos; the link is shown only when the website is connected to the photo service.
const PHOTOS = "/dashboard/photos";
const everyone: Role[] = ["super-admin", "designer", "client"];
const team: Role[] = ["super-admin", "designer"];
const ownerOnly: Role[] = ["super-admin"];
const navGroups: NavGroup[] = [
  {
    title: "Studio",
    scope: "studio",
    items: [
      {
        // Owner start page: needs attention + companies → websites → client logins.
        label: "Clients",
        href: "/dashboard/clients",
        icon: Building2,
        roles: ownerOnly,
      },
      {
        label: "Orders",
        href: "/dashboard/orders",
        icon: ClipboardList,
        roles: team,
      },
      {
        // Onboarding autopilot across all new websites (lib/builder/onboarding).
        label: "Onboarding",
        href: "/dashboard/onboarding",
        icon: Wand2,
        roles: ownerOnly,
      },
      {
        label: "Billing",
        href: "/dashboard/billing",
        icon: Receipt,
        roles: ownerOnly,
      },
      { label: "Team", href: "/dashboard/team", icon: Users, roles: ownerOnly },
      { label: "Phone app", href: "/dashboard/app", icon: Smartphone, roles: ownerOnly },
    ],
  },
  {
    scope: "website",
    items: [
      {
        label: "Overview",
        href: "/dashboard",
        icon: Gauge,
        exact: true,
        roles: ["client"],
      },
    ],
  },
  {
    title: "Website",
    scope: "website",
    items: [
      {
        // Owner inside a client: rename, websites (Test / Live), client logins, invoices.
        label: "Client",
        href: "/dashboard/client",
        icon: Building2,
        exact: true,
        roles: ownerOnly,
      },
      {
        // Owner: overview of the open website (his /dashboard is the studio).
        label: "Overview",
        href: "/dashboard/website",
        icon: Gauge,
        roles: ownerOnly,
      },
      {
        label: "Pages",
        href: "/dashboard/pages",
        icon: LayoutGrid,
        roles: everyone,
      },
      {
        label: "Layout",
        href: "/dashboard/layout",
        icon: PanelsTopLeft,
        roles: team,
      },
      {
        label: "Section library",
        href: "/dashboard/content",
        icon: FileText,
        roles: team,
      },
      {
        label: "Media library",
        href: "/dashboard/media",
        icon: ImageIcon,
        roles: team,
      },
      {
        // Clients and designers follow their own website's consultation/review.
        label: "Onboarding",
        href: "/dashboard/onboarding",
        icon: Wand2,
        roles: ["designer", "client"],
      },
      {
        // Website settings (domain, forms, backups, style...); account settings = bottom gear.
        label: "Website settings",
        href: "/dashboard/settings",
        icon: Settings,
        roles: everyone,
      },
      {
        // People of the client: who works with what (lib/builder/staff-areas.ts).
        label: "Staff",
        href: "/dashboard/staff",
        icon: Users,
        roles: ["super-admin", "client"],
      },
      {
        label: "Phone app",
        href: "/dashboard/app",
        icon: Smartphone,
        roles: ["designer", "client"],
      },
    ],
  },
  {
    title: "Sales",
    scope: "website",
    items: [
      {
        label: "Inbox",
        href: "/dashboard/submissions",
        icon: Inbox,
        roles: ["super-admin", "client"],
      },
      {
        // Orders from a shop website's checkout (not the Harbstone website orders).
        label: "Shop orders",
        href: "/dashboard/shop-orders",
        icon: ShoppingCart,
        roles: ["super-admin", "client"],
      },
      {
        // Delivery zones, prices and terms of a shop website (lib/builder/shop-delivery.ts).
        label: "Delivery",
        href: "/dashboard/shop-delivery",
        icon: Truck,
        roles: ["super-admin", "client"],
      },
      {
        // Steps, the buyer's order page, courier, signature, documents (lib/builder/order-flow.ts).
        label: "Order steps",
        href: "/dashboard/order-steps",
        icon: ListChecks,
        roles: ["super-admin", "client"],
      },
      {
        // The courier's screen; the client works with the same orders in Shop orders.
        label: "Deliveries",
        href: "/dashboard/deliveries",
        icon: Truck,
        roles: ["client"],
        staffOnly: true,
      },
      {
        // Products of a shop website: product pages, catalogue grid and cards (lib/builder/products).
        label: "Catalog",
        href: "/dashboard/catalog",
        icon: Package,
        roles: everyone,
      },
      {
        // CRM: contacts, deals, tasks of the website (badge = overdue tasks).
        label: "CRM",
        href: "/dashboard/crm",
        icon: Contact,
        roles: ["super-admin", "client"],
      },
      {
        // Online bookings of the website: calendar, services, staff, hours (lib/builder/booking).
        label: "Bookings",
        href: "/dashboard/bookings",
        icon: CalendarDays,
        roles: ["super-admin", "client"],
      },
    ],
  },
  {
    title: "Marketing",
    scope: "website",
    items: [
      {
        // SEO of the selected website: page checks, business data, redirects (lib/builder/seo).
        label: "SEO",
        href: "/dashboard/seo",
        icon: Search,
        roles: team,
      },
      {
        // SEO Pro: search phrases to agree on; for clients the only SEO screen.
        label: "SEO plan",
        href: "/dashboard/seo/plan",
        icon: Search,
        roles: ["client"],
      },
      {
        label: "Analytics",
        href: "/dashboard/analytics",
        icon: ChartLine,
        roles: everyone,
      },
      {
        // Everything made with AI and paid for; only for websites connected to the photo service.
        label: "AI content",
        href: PHOTOS,
        icon: Sparkles,
        roles: ["super-admin", "client"],
      },
      {
        label: "Wallet",
        href: "/dashboard/wallet",
        icon: Wallet,
        roles: ["client"],
      },
      {
        // Paid packages of the website, for its client.
        label: "Plans",
        href: "/dashboard/plans",
        icon: Layers,
        roles: ["client"],
      },
      {
        label: "Social posts",
        href: "/dashboard/social",
        icon: Megaphone,
        roles: everyone,
      },
      {
        // Approve / Skip / Edit of what the system prepared (lib/builder/approvals).
        label: "Approvals",
        href: "/dashboard/approvals",
        icon: CheckCheck,
        roles: ["super-admin", "client"],
      },
    ],
  },
];
// The client's menu (Vova, 2026-12-23): only what this website needs, under three headings.
// One is open at a time: the one with the current page, or the one pressed last.
// Items with a second screen: SEO (plan and texts), messages (forms and chat).
const onScreen = (href: string, pathname: string) =>
  (pathname.startsWith(href === "/dashboard/seo/plan" ? "/dashboard/seo" : href) && !(href === "/dashboard/settings" && pathname === "/dashboard/settings/crm")) ||
  (href === "/dashboard/crm" && pathname === "/dashboard/settings/crm") ||
  (href === "/dashboard/submissions" && pathname === "/dashboard/chat");
const FOLDED = ["Main", "Promotion", "Settings"];
const CLIENT_LABELS: Record<string, string> = {
  "/dashboard/pages": "My website",
  "/dashboard/submissions": "Messages",
  "/dashboard/shop-orders": "Orders",
  "/dashboard/crm": "Customers",
  "/dashboard/seo/plan": "SEO",
};
function sells(project: Project | null) {
  const live = project?.pages.filter((p) => !p.deletedAt).flatMap((p) => p.sections) || [];
  return {
    shop: !!project && (project.store?.checkout === "popup" || live.some((s) => !s.hidden && s.variant === "pricing-v24")),
    booking: live.some((s) => !s.hidden && s.variant === "contact-v60"),
  };
}
// The bar at the bottom of a phone: start, daily work, messages. Only what the person may open.
function phoneTabs(items: NavLink[], project: Project | null, pathname: string): Tab[] {
  const { shop, booking } = sells(project);
  const taken = new Set<string>();
  const first = (hrefs: string[]) => {
    const item = hrefs.map((href) => items.find((i) => i.href === href)).find((i) => i && !taken.has(i.href));
    if (item) taken.add(item.href);
    return item;
  };
  const messages = first(["/dashboard/submissions"]);
  const home = first(["/dashboard", "/dashboard/website", "/dashboard/clients", "/dashboard/deliveries", "/dashboard/shop-orders", "/dashboard/bookings", "/dashboard/pages", "/dashboard/crm", "/dashboard/catalog"]);
  const work = first([...(shop ? ["/dashboard/shop-orders"] : []), ...(booking ? ["/dashboard/bookings"] : []), "/dashboard/deliveries", "/dashboard/orders", "/dashboard/pages", "/dashboard/crm", "/dashboard/catalog", "/dashboard/analytics"]);
  return [home, work, messages].flatMap((item) =>
    item ? [{ href: item.href, label: item.label, icon: item.href === "/dashboard/submissions" ? MessageCircle : item.icon, active: item.exact ? pathname === item.href : onScreen(item.href, pathname) }] : [],
  );
}
function clientGroups(items: NavLink[], project: Project | null): NavGroup[] {
  const { shop, booking } = sells(project);
  const pick = (hrefs: string[]) =>
    hrefs.flatMap((href) =>
      items.filter((item) => item.href === href).map((item) => ({ ...item, label: CLIENT_LABELS[href] ?? item.label })),
    );
  return [
    {
      title: "Main",
      scope: "website",
      items: pick([
        "/dashboard",
        ...(shop ? ["/dashboard/shop-orders"] : []),
        ...(booking ? ["/dashboard/bookings"] : []),
        "/dashboard/submissions",
        "/dashboard/crm",
        ...(shop ? ["/dashboard/catalog"] : []),
        "/dashboard/pages",
      ]),
    },
    {
      title: "Promotion",
      scope: "website",
      items: pick(["/dashboard/social", PHOTOS, "/dashboard/approvals", "/dashboard/seo/plan", "/dashboard/analytics"]),
    },
    {
      title: "Settings",
      scope: "website",
      items: pick([...(shop ? ["/dashboard/shop-delivery", "/dashboard/order-steps"] : []), "/dashboard/settings", "/dashboard/staff", "/dashboard/app"]),
    },
    // Shown as its own block under the menu (WalletCard).
    { title: "Wallet", scope: "website", items: pick(["/dashboard/wallet", "/dashboard/plans"]) },
  ];
}
// Page editor, layout editor and section library keep their panel separator lines.
const editorRoute = (path: string) =>
  path.startsWith("/dashboard/pages/") ||
  path === "/dashboard/layout" ||
  path === "/dashboard/content";
// Owner in studio mode: screens that do not need a selected website.
const studioRoute = (path: string) =>
  path === "/dashboard" ||
  path === "/dashboard/clients" ||
  path.startsWith("/dashboard/orders") ||
  path.startsWith("/dashboard/onboarding") ||
  path === "/dashboard/billing" ||
  path === "/dashboard/team" ||
  path === "/dashboard/app" ||
  path === "/dashboard/settings/profile";
const roleTitle: Record<Role, string> = {
  "super-admin": "Super admin",
  designer: "Designer",
  client: "Client",
};

const pageNames: Record<string, string> = {
  "/dashboard": "Overview",
  "/dashboard/orders": "Orders",
  "/dashboard/onboarding": "Onboarding",
  "/dashboard/clients": "Clients",
  "/dashboard/client": "Client",
  "/dashboard/website": "Website overview",
  "/dashboard/billing": "Billing",
  "/dashboard/team": "Team",
  "/dashboard/settings/style": "Website style",
  "/dashboard/settings/cart": "Shop cart",
  "/dashboard/pages": "Pages",
  "/dashboard/pages/new": "Create a page",
  "/dashboard/layout": "Layout",
  "/dashboard/content": "Section library",
  "/dashboard/media": "Media library",
  "/dashboard/submissions": "Inbox",
  "/dashboard/shop-orders": "Shop orders",
  "/dashboard/shop-delivery": "Delivery",
  "/dashboard/order-steps": "Order steps",
  "/dashboard/deliveries": "Deliveries",
  "/dashboard/staff": "Staff",
  "/dashboard/chat": "Chat",
  "/dashboard/app": "Phone app",
  "/dashboard/catalog": "Catalog",
  "/dashboard/catalog/new": "New product",
  "/dashboard/analytics": "Analytics",
  "/dashboard/social": "Social posts",
  "/dashboard/social/auto": "Social posts",
  "/dashboard/approvals": "Approvals",
  "/dashboard/seo/assistant": "SEO assistant",
  "/dashboard/seo/plan": "SEO",
  "/dashboard/seo/texts": "SEO",
  [PHOTOS]: "AI content",
  "/dashboard/plans": "Plans",
  "/dashboard/plans/autopost": "Autoposting",
  "/dashboard/wallet": "Wallet",
  "/dashboard/bookings": "Bookings",
  "/dashboard/crm": "Customers",
  "/dashboard/crm/pipeline": "Deals",
  "/dashboard/crm/tasks": "Tasks",
  "/dashboard/settings/crm": "CRM settings",
  "/dashboard/settings/shared": "On every page", // shared-blocks.tsx
  "/dashboard/settings/social": "Social accounts",
  "/dashboard/settings/forms": "Forms & hosting",
  "/dashboard/settings": "Settings",
  "/dashboard/settings/profile": "Profile",
  "/dashboard/settings/setup": "Brand setup",
  "/dashboard/settings/project": "Project settings",
  "/dashboard/settings/client": "Website settings",
  "/dashboard/settings/backups": "Backups",
  "/dashboard/settings/domain": "Domain",
};

// Sidebar layout follows the Harbstone product design (logo + collapse, project card,
// menu groups with plain headings, icon row at the bottom); link typography stays the CMS one.
function NavItem({
  item,
  collapsed,
  replace,
  badge = 0,
}: {
  item: NavLink;
  collapsed: boolean;
  replace: boolean;
  badge?: number;
}) {
  const pathname = usePathname();
  const active = item.exact
    ? pathname === item.href
    : onScreen(item.href, pathname);
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      replace={replace}
      title={collapsed ? item.label : undefined}
      className={cn(
        "flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors max-lg:h-12 max-lg:gap-4 max-lg:rounded-xl max-lg:text-base max-lg:font-medium max-lg:text-black",
        collapsed && "justify-center px-0",
        active
          ? "bg-neutral-100 font-medium text-black"
          : "text-neutral-600 hover:bg-neutral-100 hover:text-black",
      )}
    >
      <span className="relative">
        <Icon className="size-[18px] shrink-0 max-lg:size-5" strokeWidth={1.8} />
        {collapsed && badge > 0 && (
          <span className="absolute -right-1.5 -top-1.5 size-2.5 rounded-full bg-red-600 ring-2 ring-white" />
        )}
      </span>
      {!collapsed && <span className="flex-1">{item.label}</span>}
      {!collapsed && badge > 0 && (
        <span
          className="rounded-full bg-red-600 px-1.5 text-[11px] font-semibold leading-[18px] text-white"
          aria-label={`${badge} overdue tasks`}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </Link>
  );
}

// What the wallet is for is said right on it: it pays for the packages, not for the website.
function WalletCard({ balance, pathname, replace }: { balance: number | null; pathname: string; replace: boolean }) {
  const link = (active: boolean) =>
    cn("flex h-9 flex-1 items-center justify-center rounded-lg bg-white text-[13px] font-medium hover:bg-neutral-50", active && "shadow-[0_0_0_2px_#2f5bd3]");
  return (
    <section aria-label="Wallet" className="mx-3 mb-3 shrink-0 rounded-2xl bg-[#e8eefc] p-4">
      <p className="flex items-center justify-between text-sm font-medium">
        <span className="flex items-center gap-2">
          <Wallet className="size-[18px]" strokeWidth={1.8} /> Wallet
        </span>
        <span className="text-lg font-semibold tabular-nums">{balance === null ? "" : euro(balance)}</span>
      </p>
      <p className="mt-1 text-xs leading-5 text-neutral-600">Pays for SEO Pro and Autoposting</p>
      <div className="mt-3 flex gap-2">
        <Link href="/dashboard/wallet" replace={replace} className={link(pathname === "/dashboard/wallet")}>
          Add money
        </Link>
        <Link href="/dashboard/plans" replace={replace} className={link(pathname.startsWith("/dashboard/plans"))}>
          Plans
        </Link>
      </div>
    </section>
  );
}

// Collapsed menu state is a per-browser convenience (localStorage), read without hydration mismatch.
const collapsedKey = "cms-sidebar-collapsed";
const collapsedEvent = "cms-sidebar-collapsed-change";
function readCollapsed() {
  try {
    return localStorage.getItem(collapsedKey) === "1";
  } catch {
    return false;
  }
}
function writeCollapsed(value: boolean) {
  try {
    localStorage.setItem(collapsedKey, value ? "1" : "0");
  } catch {}
  window.dispatchEvent(new Event(collapsedEvent));
}
function subscribeCollapsed(onChange: () => void) {
  window.addEventListener(collapsedEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(collapsedEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const iconButton = (active = false) =>
  cn(
    "relative grid size-10 max-lg:size-11 shrink-0 place-items-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-black",
    active && "bg-neutral-100 text-black",
  );

export function AdminShell({
  children,
  identity,
  workspace,
}: {
  children: React.ReactNode;
  identity: Identity;
  workspace: Workspace;
}) {
  const site = workspace.site;
  const router = useRouter();
  // The website this tab works on. Runs before child effects, so the first data requests
  // already carry ?site=. If another tab switches the remembered website, this tab takes
  // its own website back instead of sending loaded data to the other one.
  const pinned = useRef("");
  useLayoutEffect(() => {
    if (!site) return;
    if (pinned.current && pinned.current !== site.id) {
      if (workspace.sites.some((item) => item.id === pinned.current)) {
        setCurrentSite(pinned.current);
        router.refresh();
        return;
      }
      resetProject();
    }
    pinned.current = site.id;
    setCurrentSite(site.id);
  }, [site, workspace.sites, router]);
  const { project } = useProject();
  const [showSites, setShowSites] = useState(false);
  const pathname = usePathname();
  const currentPage =
    pageNames[pathname] ??
    (pathname.startsWith("/dashboard/pages/")
      ? "Edit page"
      : pathname.startsWith("/dashboard/catalog/")
        ? "Product"
      : pathname.startsWith("/dashboard/orders/")
        ? "Order"
        : pathname.startsWith("/dashboard/crm/")
          ? "Contact"
          : "Harbstone");
  const [showNotifications, setShowNotifications] = useState(false);
  const remembered = useSyncExternalStore(
    subscribeCollapsed,
    readCollapsed,
    () => false,
  );
  const isClient = identity.role === "client";
  const areas = identity.areas;
  const balance = useWalletBalance(isClient && !areas);
  const photos = useAiPhotos(!areas);
  // The simple page editor starts with a narrow menu: the page itself needs the space.
  const editing =
    (isClient && pathname.startsWith("/dashboard/pages")) ||
    (/^\/dashboard\/pages\/[^/]+$/.test(pathname) && pathname !== "/dashboard/pages/new");
  const [wideInEditor, setWideInEditor] = useState(false);
  const [openGroup, setOpenGroup] = useState({ path: "", title: "" });
  const menu = usePhoneMenu();
  const picker = usePhoneMenu();
  // `narrow` = the desktop menu; the menu of a phone is never collapsed.
  const narrow = editing ? !wideInEditor : remembered;
  const collapsed = narrow && !menu.open;
  const toggleCollapsed = () =>
    editing ? setWideInEditor(!wideInEditor) : writeCollapsed(!narrow);
  const initials = identity.name
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("");
  const projectName = site?.name || project?.brand.name || "Harbstone website";
  const companyName =
    workspace.companies.find((company) => company.id === site?.companyId)
      ?.name || "";
  const websiteHref = sitePath(
    site?.key,
    project?.pages.find((p) => p.id === project.layout.homePageId)?.slug ||
      "home",
  );
  const isOwner = identity.role === "super-admin";
  // Owner without a selected website = studio mode: studio items only, no website card.
  const studio = isOwner && !site;
  const roleGroups = navGroups
    .filter(
      (group) =>
        !isOwner || group.scope === (studio ? "studio" : "website"),
    )
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.roles.includes(identity.role) && (item.href !== PHOTOS || !!photos) && (areas ? staffRoute(item.href, areas) : !item.staffOnly)),
    }))
    .filter((group) => group.items.length > 0);
  // Staff have few items: one plain list without headings.
  const groups = areas
    ? [{ scope: "website" as const, items: roleGroups.flatMap((group) => group.items).sort((a, b) => Number(a.href === "/dashboard/app") - Number(b.href === "/dashboard/app")).map((item) => ({ ...item, label: CLIENT_LABELS[item.href] ?? item.label })) }]
    : isClient
    ? clientGroups(roleGroups.flatMap((group) => group.items), project)
    : roleGroups;
  const tabs = phoneTabs(groups.flatMap((group) => group.items), project, pathname);
  const folds = (group: NavGroup) => isClient && !!group.title && FOLDED.includes(group.title);
  const pageGroup =
    groups.find((group) => group.items.some((item) => item.href !== "/dashboard" && onScreen(item.href, pathname)))?.title;
  const openTitle =
    openGroup.path === pathname ? openGroup.title : pageGroup && FOLDED.includes(pageGroup) ? pageGroup : "Main";
  const unfolded = (group: NavGroup) => collapsed || !folds(group) || openTitle === group.title;
  // Websites in the card's switcher: the open client's websites for the owner,
  // all own websites for clients and designers.
  const switchable = workspace.sites.filter(
    (item) => !isOwner || item.companyId === site?.companyId,
  );
  const allowed = studio
    ? studioRoute(pathname)
    : isOwner ||
      (identity.role === "designer"
        ? designerRoute(pathname)
        : areas
          ? staffRoute(pathname, areas)
          : clientRoute(pathname));
  // Website screens opened in studio mode go to the clients table instead of
  // silently using the first website.
  useEffect(() => {
    if (studio && !studioRoute(pathname)) router.replace("/dashboard/clients");
  }, [studio, pathname, router]);
  // The start page of staff is their first screen (the page's own redirect is not rendered here).
  useEffect(() => {
    if (areas && pathname === "/dashboard") router.replace(staffHome(areas));
  }, [areas, pathname, router]);
  // The Android app: a changed Firebase address of this phone goes to the server.
  useEffect(() => {
    if (appHasPush()) void currentPush().catch(() => {});
  }, []);
  // Owner and designers get team notifications; owner and clients also get CRM
  // notifications of their websites (new enquiry, shop order, task due).
  const notifications = useNotifications(true);
  const crmBadge = useCrmBadge(!!site && identity.role !== "designer" && (!areas || areas.includes("customers")));
  return (
    <AccessContext.Provider value={identity}>
      <SiteContext.Provider value={workspace}>
        <div className="min-h-screen bg-[#f0f0f0]">
          <div
            aria-hidden
            onClick={menu.hide}
            className={cn("fixed inset-0 z-40 bg-black/60 transition-opacity duration-200 lg:hidden", !menu.open && "pointer-events-none opacity-0")}
          />
          <aside
            {...menu.swipe}
            // Any link closes the menu of a phone.
            onClick={(event) => menu.open && (event.target as HTMLElement).closest("a") && menu.followed()}
            className={cn(
              "fixed inset-y-0 left-0 flex flex-col bg-white max-lg:z-50 max-lg:w-[min(80vw,320px)] max-lg:pb-[env(safe-area-inset-bottom)] max-lg:transition-[translate,visibility] max-lg:duration-200 lg:z-30 lg:transition-[width]",
              !menu.open && "max-lg:invisible max-lg:-translate-x-full",
              collapsed ? "lg:w-[72px]" : "lg:w-64",
            )}
          >
            <div className="flex h-16 shrink-0 items-center px-3">
              {collapsed ? (
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label="Expand menu"
                  title="Expand menu"
                  className="group/logo mx-auto grid size-10 place-items-center rounded-lg text-black transition-colors hover:bg-neutral-100"
                >
                  <BrandLogo
                    mark
                    className="h-5 w-auto group-hover/logo:hidden"
                  />
                  <PanelLeftOpen className="hidden size-4 group-hover/logo:block" />
                </button>
              ) : (
                <div className="flex w-full items-center gap-1">
                  <Link
                    href="/dashboard"
                    replace={menu.open}
                    aria-label="Harbstone"
                    className="flex min-w-0 flex-1 items-center px-2 text-black"
                  >
                    <BrandLogo className="h-6 w-auto max-w-full" />
                  </Link>
                  <button
                    type="button"
                    onClick={toggleCollapsed}
                    aria-label="Collapse menu"
                    title="Collapse menu"
                    className="hidden size-8 shrink-0 place-items-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-black lg:grid"
                  >
                    <PanelLeftClose className="size-4" />
                  </button>
                </div>
              )}
            </div>

            {site && (
              <div className="px-3 pb-2">
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => exitClient()}
                    title={collapsed ? "All clients" : undefined}
                    aria-label="All clients"
                    className={cn(
                      "mb-1 flex h-8 max-lg:h-11 items-center gap-2 rounded-lg px-2 text-sm text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-black",
                      collapsed ? "mx-auto w-10 justify-center px-0" : "w-full",
                    )}
                  >
                    <ArrowLeft className="size-4 shrink-0" />
                    {!collapsed && "All clients"}
                  </button>
                )}
                <div className={cn(!collapsed && "flex gap-2")}>
                  <button
                    type="button"
                    disabled={!menu.open && switchable.length < 2}
                    onClick={() => {
                      if (menu.open) {
                        menu.followed();
                        picker.take();
                        return;
                      }
                      if (collapsed) toggleCollapsed();
                      setShowSites(collapsed || !showSites);
                    }}
                    aria-expanded={switchable.length > 1 ? showSites : undefined}
                    title={
                      collapsed
                        ? [companyName, projectName].filter(Boolean).join(" · ")
                        : undefined
                    }
                    className={cn(
                      "flex min-w-0 items-center gap-3 rounded-xl bg-neutral-100 text-left transition-colors enabled:hover:bg-neutral-200/70",
                      collapsed
                        ? "mx-auto size-12 justify-center"
                        : "h-12 flex-1 px-3",
                    )}
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white text-[11px] font-semibold text-black">
                      {initialsOf(companyName || projectName)}
                    </span>
                    {!collapsed && (
                      <>
                        <span className="min-w-0 flex-1">
                          {companyName && (
                            <span className="block truncate text-[11px] leading-4 text-neutral-500">
                              {companyName}
                            </span>
                          )}
                          <span className="block truncate text-sm font-semibold leading-5">
                            {projectName}
                          </span>
                        </span>
                        {(menu.open || switchable.length > 1) && (
                          <ChevronDown
                            className={cn(
                              "size-4 shrink-0 text-neutral-500 transition-transform",
                              showSites && "rotate-180",
                            )}
                          />
                        )}
                      </>
                    )}
                  </button>
                </div>
                {showSites && !collapsed && switchable.length > 1 && (
                  <SitePicker
                    sites={switchable}
                    companies={new Set(switchable.map((item) => item.companyId)).size > 1 ? workspace.companies : undefined}
                    current={site.id}
                    pathname={pathname}
                    onClose={() => setShowSites(false)}
                  />
                )}
              </div>
            )}

            <nav className={cn("flex-1 overflow-y-auto px-3 pt-2", isClient ? "pb-1" : "pb-4")}>
              {groups.filter((group) => collapsed || group.title !== "Wallet").map((group, index) => (
                <div
                  key={group.title ?? group.items[0].href}
                  className={cn(
                    "space-y-1",
                    index > 0 && (collapsed ? "mt-3" : isClient ? "mt-1" : "mt-5"),
                  )}
                >
                  {folds(group) && !collapsed ? (
                    <button
                      type="button"
                      aria-expanded={unfolded(group)}
                      onClick={() => setOpenGroup({ path: pathname, title: openTitle === group.title ? "Main" : group.title! })}
                      className="flex h-9 w-full items-center justify-between rounded-lg px-3 text-sm font-medium text-neutral-500 hover:text-black"
                    >
                      {group.title}
                      <ChevronDown className={cn("size-4 transition-transform", unfolded(group) && "rotate-180")} />
                    </button>
                  ) : group.title && !collapsed && (
                    <p className="px-3 pb-1 text-[13px] font-medium text-neutral-400">
                      {group.title}
                    </p>
                  )}
                  {(unfolded(group) ? group.items : []).map((item) => (
                    <NavItem
                      key={item.href}
                      item={item}
                      collapsed={collapsed}
                      replace={menu.open}
                      badge={item.href === "/dashboard/crm" ? crmBadge : 0}
                    />
                  ))}
                </div>
              ))}
            </nav>
            {isClient && !areas && !collapsed && <WalletCard balance={balance} pathname={pathname} replace={menu.open} />}

            <div
              className={cn(
                "shrink-0 border-t border-neutral-200 bg-white px-3 py-2",
                collapsed
                  ? "grid grid-cols-1 place-items-center gap-1"
                  : "flex items-center justify-around",
              )}
            >
              <Link
                href={
                  isOwner
                    ? "/dashboard/settings/profile"
                    : "/dashboard/app"
                }
                replace={menu.open}
                aria-label={`${identity.name} · Profile`}
                title={`${identity.name} · ${roleTitle[identity.role]}`}
                className={iconButton(
                  pathname === "/dashboard/settings/profile",
                )}
              >
                <Avatar className="size-8">
                  <AvatarFallback className="bg-black text-[11px] font-semibold text-white">
                    {initials}
                  </AvatarFallback>
                </Avatar>
              </Link>
                <button
                  type="button"
                  aria-label={
                    notifications.unread
                      ? `Notifications, ${notifications.unread} unread`
                      : "Notifications"
                  }
                  title="Notifications"
                  onClick={() => {
                    if (menu.open) menu.hide();
                    setShowNotifications(!showNotifications);
                  }}
                  className={iconButton(showNotifications)}
                >
                  <Bell className="size-[18px]" />
                  <UnreadBadge count={notifications.unread} />
                </button>
              {!areas && (
                <Link
                  href={isOwner ? "/dashboard/settings/profile" : "/dashboard/settings"}
                  replace={menu.open}
                  aria-label={isOwner ? "Account settings" : "Website settings"}
                  title={isOwner ? "Account settings" : "Website settings"}
                  className={iconButton(
                    pathname === (isOwner ? "/dashboard/settings/profile" : "/dashboard/settings"),
                  )}
                >
                  <Settings className="size-[18px]" />
                </Link>
              )}
              <SignOut />
            </div>
          </aside>

          <div className={cn("max-lg:pb-[calc(64px+env(safe-area-inset-bottom))]", narrow ? "lg:pl-[72px]" : "lg:pl-64")}>
            {/* No top bar (Vova, 2026-11-17: redundant); phones have the bar at the bottom. The name of
                a screen that is not on the bar is written above it. */}
            {!tabs.some((item) => item.active) && !editorRoute(pathname) && (
              <p aria-hidden className="truncate px-4 pt-5 text-xl font-semibold tracking-tight sm:px-5 lg:hidden">{currentPage}</p>
            )}

            <main
              className={cn(
                "admin-surface mx-auto w-full p-4 sm:p-5",
                // Soft row dividers in lists; editors keep their own structural lines.
                !editorRoute(pathname) && "admin-soft-lines",
              )}
            >
              {!site && !isOwner ? (
                <p>
                  No website is assigned to your account yet. Ask your super
                  admin for access.
                </p>
              ) : allowed ? (
                children
              ) : studio ? null : (
                <p>{areas && pathname === "/dashboard" ? "" : areas ? "Your account does not include this part of the website." : "This section is managed by your super admin."}</p>
              )}
            </main>
          </div>
        </div>
        {/* Not in the page editors: unsaved work, and the finger moves blocks there. */}
        {!editing && !editorRoute(pathname) && <PullRefresh page={pathname} />}
        <LockOffer />
        <PhoneBar
          tabs={tabs}
          site={{ name: site ? projectName : "all clients", initials: site ? initialsOf(projectName) : "H", onOpen: picker.show }}
          unread={notifications.unread}
          onNotifications={() => setShowNotifications(true)}
          menuOpen={menu.open}
          onMenu={menu.show}
        />
        {picker.open && (
          <CompaniesDialog companies={workspace.companies} sites={workspace.sites} current={site?.id} owner={isOwner} manage={isOwner || (isClient && !areas)} pathname={pathname} websiteHref={websiteHref} onClose={picker.hide} />
        )}
        {showNotifications && (
          <NotificationsPanel
            state={notifications}
            onClose={() => setShowNotifications(false)}
          />
        )}
      </SiteContext.Provider>
    </AccessContext.Provider>
  );
}
function UnreadBadge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-white">
      {count > 9 ? "9+" : count}
    </span>
  );
}
function SignOut() {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label="Sign out"
      title="Sign out"
      className={cn(iconButton(), "hover:bg-red-500/10 hover:text-red-600")}
      onClick={async () => {
        if (!confirmEditorLeave()) return;
        // This device gets no more notifications after signing out.
        await turnOffPush().catch(() => {});
        const response = await fetch("/api/builder/session", {
          method: "DELETE",
        });
        if (response.ok) {
          router.push("/login");
          router.refresh();
        }
      }}
    >
      <LogOut className="size-[18px]" />
    </button>
  );
}

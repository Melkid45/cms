"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ShoppingCart } from "lucide-react";
import { withSite } from "@/lib/builder/site-client";
import { useProject } from "@/lib/builder/client";
import type { ShopOrder, ShopStatus } from "@/lib/builder/shop";
import { useAccess } from "@/components/admin/access-context";
import { OrderWork } from "@/components/admin/order-work";
import { flowCall, type FlowInfo } from "@/components/admin/order-steps";
import { AdminPanel, SearchField, rowLine, Segmented, subPanel } from "@/components/admin/admin-panel";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

// Orders of the website's shop: a short list, an order opens in place (Vova's reference:
// the admin of the first Zcena website, 2026-12-23). Prices were recomputed by the server from
// the published pages when the order was placed.
const BLUE = "bg-[#e8eefc] text-[#1f49b6]";
const AMBER = "bg-[#fdf0de] text-[#9a5200]";
const STATUSES: { value: ShopStatus; label: string; color: string }[] = [
  { value: "new", label: "New", color: BLUE },
  { value: "confirmed", label: "Confirmed, building", color: AMBER },
  { value: "ready", label: "Ready", color: AMBER },
  { value: "shipped", label: "On the way", color: AMBER },
  { value: "done", label: "Delivered", color: "bg-[#e4f6ea] text-[#17703a]" },
  { value: "cancelled", label: "Cancelled", color: "bg-neutral-200/70 text-neutral-600" },
];
const statusOf = (value: ShopStatus) => STATUSES.find((s) => s.value === value)!;
type Tab = "new" | "work" | "done" | "all";
const tabOf = (order: ShopOrder): Tab =>
  order.status === "new" ? "new" : order.status === "done" ? "done" : order.status === "cancelled" ? "all" : "work";
const digits = (value: string) => value.replace(/\D/g, "");
const money = (n: number, currency: string) =>
  `${n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).replace(/,/g, " ")} ${currency}`;

function matches(order: ShopOrder, query: string) {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return true;
  const { name, email, phone, company } = order.customer;
  const words = [String(order.number), name, email, company?.name ?? "", ...order.items.map((i) => i.name)].join(" ").toLowerCase();
  const number = digits(wanted);
  return words.includes(wanted.replace(/^#/, "")) || (number.length > 2 && digits(phone).includes(number));
}

function Photo({ src, large }: { src?: string; large?: boolean }) {
  return (
    <span className={cn("relative grid shrink-0 place-items-center overflow-hidden rounded-2xl", large ? "size-24 bg-white" : "size-14 bg-[#f5f5f5] sm:size-16")}>
      {src ? <img src={src} alt="" className="absolute inset-0 size-full object-contain p-1.5 mix-blend-multiply" /> : <ShoppingCart className="size-5 text-neutral-400" />}
    </span>
  );
}
function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-neutral-500">{name}</dt>
      <dd className="mt-0.5 text-sm font-medium [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
function Line({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-0.5 sm:grid-cols-[7rem_1fr]">
      <dt className="text-neutral-500">{name}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function StatusMenu({ order, disabled, onChange }: { order: ShopOrder; disabled: boolean; onChange: (status: ShopStatus) => void }) {
  const now = statusOf(order.status);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Status of order ${order.number}: ${now.label}`}
        disabled={disabled}
        className={cn("inline-flex h-9 items-center gap-1 rounded-full px-3.5 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-[#2f5bd3] disabled:opacity-60", now.color)}
      >
        {now.label} <ChevronDown className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-2xl p-1.5">
        {STATUSES.map((s) => (
          <DropdownMenuItem key={s.value} className={cn("rounded-xl px-2 py-1.5", s.value === order.status && "bg-[#f5f5f5]")} onClick={() => s.value !== order.status && onChange(s.value)}>
            <span className={cn("rounded-full px-3 py-1 text-sm font-medium", s.color)}>{s.label}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Details({ order, zone, busy, onNote, onDelete }: { order: ShopOrder; zone: string; busy: boolean; onNote: (note: string) => Promise<boolean>; onDelete?: () => void }) {
  const [note, setNote] = useState(order.note);
  const { customer, delivery } = order;
  const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: zone });
  return (
    <div className="grid gap-3 pb-5 lg:grid-cols-2">
      <div className={cn(subPanel, "min-w-0 space-y-5 p-4 sm:p-5")}>
        {order.items.map((item, index) => (
          <div key={index} className="flex gap-4 max-sm:flex-col">
            <Photo src={item.image} large />
            <div className="min-w-0 flex-1">
              {(order.items.length > 1 || !item.specs?.length) && (
                <p className="mb-3 text-sm font-semibold">
                  {item.name}
                  {item.qty > 1 && ` × ${item.qty}`}
                </p>
              )}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                {item.specs?.map((s) => (
                  <Fact key={s.key} name={s.key}>
                    {s.value}
                  </Fact>
                ))}
                {item.options.map((option) => {
                  const cut = option.indexOf(": ");
                  return (
                    <Fact key={option} name={cut > 0 ? option.slice(0, cut) : "Chosen"}>
                      {cut > 0 ? option.slice(cut + 2) : option}
                    </Fact>
                  );
                })}
                {order.items.length === 1 && item.qty > 1 && <Fact name="Quantity">{item.qty}</Fact>}
                <Fact name="Price">{money(item.total, order.currency)}</Fact>
              </dl>
            </div>
          </div>
        ))}
        <div>
          <label className="text-xs text-neutral-500" htmlFor={`note-${order.id}`}>
            Note for your team, the buyer does not see it
          </label>
          <Textarea id={`note-${order.id}`} className="mt-1.5" rows={2} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
          {note !== order.note && (
            <Button size="sm" className="mt-2" disabled={busy} onClick={() => void onNote(note)}>
              Save note
            </Button>
          )}
        </div>
      </div>
      <div className={cn(subPanel, "min-w-0 p-4 sm:p-5")}>
        <p className="text-xs text-neutral-500">{customer.type === "company" || customer.company ? "Company" : "Buyer"}</p>
        <p className="mt-0.5 text-base font-semibold [overflow-wrap:anywhere]">{customer.company?.name || customer.name}</p>
        <dl className="mt-4 space-y-2.5 text-sm">
          {customer.company && (
            <>
              <Line name="Reg. No.">
                {customer.company.reg}
                {!customer.company.name && " (not checked in the register)"}
              </Line>
              {customer.company.address && <Line name="Legal address">{customer.company.address}</Line>}
              <Line name="Contact">{customer.name}</Line>
            </>
          )}
          <Line name="Phone">
            <a className="hover:underline" href={`tel:${customer.phone.replace(/[^+\d]/g, "")}`}>
              {customer.phone}
            </a>
          </Line>
          {customer.email && (
            <Line name="Email">
              <a className="hover:underline" href={`mailto:${customer.email}`}>
                {customer.email}
              </a>
            </Line>
          )}
          <Line name={delivery.method === "pickup" ? "Receives" : "Delivery"}>
            {delivery.method === "pickup" ? (
              ["Picks it up", delivery.address].filter(Boolean).join(", ")
            ) : (
              <>
                {[delivery.address, delivery.flat].filter(Boolean).join(", ")}
                {delivery.point && (
                  <>
                    {" "}
                    <a className="text-[#2f5bd3] hover:underline" href={`https://www.google.com/maps?q=${delivery.point.lat},${delivery.point.lon}`} target="_blank" rel="noreferrer">
                      Map
                    </a>
                  </>
                )}
                <span className="block text-neutral-500">{[delivery.zone, delivery.price ? money(delivery.price, order.currency) : "free"].filter(Boolean).join(", ")}</span>
              </>
            )}
          </Line>
          {order.notify && <Line name="Wants updates">{order.notify === "whatsapp" ? "WhatsApp" : "Telegram"}</Line>}
          {order.comment && (
            <Line name="Comment">
              <span className="whitespace-pre-wrap">{order.comment}</span>
            </Line>
          )}
          {order.consents.length > 0 && <Line name="Ticked">{order.consents.join(" · ")}</Line>}
          {order.flow?.messages?.some((m) => m.state === "failed") && (
            <Line name="Messages">
              <span className="text-amber-700">Not every message to the buyer was sent. Send it by WhatsApp.</span>
            </Line>
          )}
          <Line name="History">
            {order.history.map((h, index) => (
              <span key={index} className="block">
                {statusOf(h.status).label} <span className="text-neutral-500">{when(h.at)}</span>
              </span>
            ))}
          </Line>
          {(order.email === "failed" || order.buyerEmail === "failed") && (
            <Line name="Emails">
              <span className="text-amber-700">{order.email === "failed" ? "The email to the shop was not sent." : "The confirmation to the buyer was not sent."}</span>
            </Line>
          )}
        </dl>
        {onDelete && (
          <Button variant="ghost" size="sm" className="mt-4 -ml-2.5 text-red-700" disabled={busy} onClick={onDelete}>
            Delete order
          </Button>
        )}
      </div>
    </div>
  );
}

export function ShopOrdersScreen() {
  const { isOwner } = useAccess();
  const { project } = useProject();
  const [orders, setOrders] = useState<ShopOrder[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [tab, setTab] = useState<Tab | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState("");
  const [flow, setFlow] = useState<FlowInfo | null>(null);
  useEffect(() => {
    // Without the order flow the screen works as a plain list.
    flowCall<FlowInfo>().then(setFlow, () => {});
  }, []);
  const zone = project?.website?.timeZone && project.website.timeZone !== "UTC" ? project.website.timeZone : "Europe/Riga";

  const call = useCallback(async <T,>(method?: string, body?: unknown): Promise<T> => {
    const response = await fetch(withSite("/api/builder/shop-orders"), {
      cache: "no-store",
      ...(method ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "This did not work. Please try again.");
    return data as T;
  }, []);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "This did not work. Please try again.");
  useEffect(() => {
    const load = () => call<ShopOrder[]>().then(setOrders, fail);
    void load();
    // New orders appear when the shop owner comes back to this tab.
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [call]);

  async function patch(order: ShopOrder, change: { status?: ShopStatus; note?: string }) {
    setBusy(order.id);
    setError("");
    try {
      const saved = await call<ShopOrder>("PATCH", { id: order.id, revision: order.revision, ...change });
      setOrders((all) => all && all.map((o) => (o.id === saved.id ? saved : o)));
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setBusy("");
    }
  }
  async function remove(order: ShopOrder) {
    if (!confirm(`Delete order ${order.number} permanently?`)) return;
    setBusy(order.id);
    setError("");
    try {
      await call("DELETE", { ids: [order.id] });
      setOrders((all) => all && all.filter((o) => o.id !== order.id));
    } catch (e) {
      fail(e);
    }
    setBusy("");
  }

  if (!orders) return <p role="status">{error || "Loading orders…"}</p>;
  const count = (id: Tab) => (id === "all" ? orders.length : orders.filter((o) => tabOf(o) === id).length);
  // New orders first; without any the whole list. A search looks through all orders.
  const at = tab ?? (count("new") ? "new" : "all");
  const shown = orders.filter((o) => (query.trim() ? matches(o, query) : at === "all" || tabOf(o) === at || o.id === open));
  const label = (text: string, id: Tab) => (
    <>
      {text} <span className="ml-1.5 font-normal text-neutral-500">{count(id)}</span>
    </>
  );
  return (
    <AdminPanel
      title="Shop orders"
      toolbar={
        <>
          <Segmented
            className="max-sm:w-full max-sm:overflow-x-auto"
            active={query.trim() ? "all" : at}
            onSelect={(id) => {
              setTab(id as Tab);
              setQuery("");
              setOpen("");
            }}
            items={[
              ["new", label("New", "new")],
              ["work", label("In work", "work")],
              ["done", label("Delivered", "done")],
              ["all", label("All", "all")],
            ]}
          />
          <SearchField label="Find an order" placeholder="Number, name or phone" value={query} onChange={setQuery} />
        </>
      }
    >
      {error && (
        <p role="alert" className="mb-4 text-sm text-red-700">
          {error}
        </p>
      )}
      <ul>
        {shown.map((order) => {
          const expanded = open === order.id;
          const first = order.items[0];
          const toggle = () => setOpen(expanded ? "" : order.id);
          return (
            <li key={order.id} className={rowLine}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
                <button type="button" aria-expanded={expanded} onClick={toggle} className="flex min-w-0 flex-1 basis-64 items-center gap-4 text-left">
                  <Photo src={order.items.find((i) => i.image)?.image} />
                  <span className="min-w-0">
                    <span className="block text-base font-semibold [overflow-wrap:anywhere]">
                      {first?.name}
                      {order.items.length > 1 && ` + ${order.items.length - 1} more`}
                    </span>
                    <span className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-neutral-500">
                      <span className="font-medium text-black">{order.number}</span>
                      <span>{new Date(order.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: zone })}</span>
                      <span className="text-black">{order.customer.company?.name || order.customer.name}</span>
                    </span>
                  </span>
                </button>
                <div className="flex items-center gap-x-3 gap-y-2 max-sm:w-full max-sm:flex-wrap max-sm:pl-[4.5rem]">
                  <span className="text-lg font-semibold whitespace-nowrap tabular-nums sm:mr-3">{money(order.total ?? order.subtotal, order.currency)}</span>
                  <span className="max-sm:ml-auto">
                    <StatusMenu order={order} disabled={busy === order.id} onChange={(status) => void patch(order, { status }).then((ok) => ok && setOpen(order.id))} />
                  </span>
                  <button type="button" aria-label={expanded ? "Close" : "Open"} onClick={toggle} className="grid size-9 place-items-center rounded-full text-neutral-500 hover:bg-[#f5f5f5] max-sm:hidden">
                    <ChevronDown className={cn("size-5 transition-transform", expanded && "rotate-180")} />
                  </button>
                </div>
              </div>
              {expanded && flow?.settings.on && (
                <OrderWork order={order} info={flow} onError={setError} onChange={(next) => setOrders((all) => all && all.map((o) => (o.id === next.id ? next : o)))} />
              )}
              {expanded && <Details order={order} zone={zone} busy={busy === order.id} onNote={(note) => patch(order, { note })} onDelete={isOwner ? () => void remove(order) : undefined} />}
            </li>
          );
        })}
      </ul>
      {!shown.length && (
        <p className="py-16 text-center text-base text-neutral-500">
          {!orders.length ? "Orders from your website will appear here." : query.trim() ? "Nothing found." : "No orders here."}
        </p>
      )}
    </AdminPanel>
  );
}

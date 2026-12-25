"use client";
import { useCallback, useEffect, useState } from "react";
import { MessageCircle, Navigation, Phone } from "lucide-react";
import type { Deliveries } from "@/lib/builder/deliveries";
import { withSite } from "@/lib/builder/site-client";
import { AdminPanel, Segmented, subPanel } from "@/components/admin/admin-panel";
import { Courier, Signature } from "@/components/admin/order-work";
import { waNumber } from "@/lib/builder/order-flow-shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// The courier's screen on a phone: what to deliver, one button for the next step, own history.
type Order = Deliveries["now"][number];
async function call<T>(body?: unknown): Promise<T> {
  const response = await fetch(withSite("/api/builder/deliveries"), {
    cache: "no-store",
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}
const money = (value: number, currency: string) =>
  `${value.toLocaleString("en-GB", { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 }).replace(/,/g, " ")} ${currency}`;
const day = (value: string) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
const time = (value: string) => new Date(value).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const action = "inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#fff] px-3 text-sm font-medium hover:shadow-[0_2px_8px_rgb(0_0_0/0.08)]";

function Card({ order, data, busy, onRun, onSign }: { order: Order; data: Deliveries; busy: boolean; onRun: (body: Record<string, unknown>) => void; onSign: () => void }) {
  const place = order.point ? `${order.point.lat},${order.point.lon}` : encodeURIComponent(order.address);
  const take = data.take && !order.driving;
  return (
    <li className={cn(subPanel, "p-4 sm:p-5")}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-neutral-600">Order {order.number}</p>
        {order.due && (
          <p className="text-sm font-medium">
            {day(order.due.date)}
            {order.due.from && `, ${order.due.from}${order.due.to ? `–${order.due.to}` : ""}`}
          </p>
        )}
      </div>
      <p className="mt-1 text-lg leading-snug font-semibold [overflow-wrap:anywhere]">{order.address || "The address is not written"}</p>
      {order.flat && <p className="text-base">{order.flat}</p>}
      <p className="mt-2 text-sm">{order.name}</p>
      <p className="mt-1 text-sm text-neutral-600">{order.items.map((i) => (i.qty > 1 ? `${i.name} × ${i.qty}` : i.name)).join(", ")}</p>
      <p className="mt-1 text-sm">Total {money(order.total, order.currency)}</p>
      {order.comment && <p className="mt-2 text-sm whitespace-pre-line">Comment: {order.comment}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <a className={action} href={`tel:${order.phone.replace(/[^+\d]/g, "")}`}>
          <Phone className="size-4" /> Call
        </a>
        <a className={action} href={`https://wa.me/${waNumber(order.phone)}${order.message ? `?text=${encodeURIComponent(order.message)}` : ""}`} target="_blank" rel="noreferrer">
          <MessageCircle className="size-4" /> WhatsApp
        </a>
        {order.address && (
          <a className={action} href={`https://www.google.com/maps/dir/?api=1&destination=${place}`} target="_blank" rel="noreferrer">
            <Navigation className="size-4" /> Navigate
          </a>
        )}
      </div>
      {order.driving && data.map && <Courier id={order.id} api="deliveries" send={(lat, lon) => call({ action: "position", id: order.id, lat, lon })} />}
      <Button className="mt-3 h-12 w-full text-base" disabled={busy} onClick={() => (take ? onRun({ action: "take", id: order.id, revision: order.revision }) : data.sign ? onSign() : onRun({ action: "done", id: order.id, revision: order.revision }))}>
        {take ? "I am on my way" : "Handed over"}
      </Button>
    </li>
  );
}

export function DeliveriesScreen() {
  const [data, setData] = useState<Deliveries | null>(null);
  const [tab, setTab] = useState("now");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [signing, setSigning] = useState<Order | null>(null);
  const load = useCallback(() => {
    if (document.hidden) return;
    call<Deliveries>().then(setData, (e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [load]);
  async function run(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      setData(await call<Deliveries>(body));
      setSigning(null);
    } catch (e) {
      setSigning(null);
      load();
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    }
    setBusy(false);
  }
  const days = [...new Set(data?.past.map((o) => day(o.at)))];
  return (
    <AdminPanel
      title="Deliveries"
      className="mx-auto max-w-3xl"
      toolbar={
        <Segmented
          className="w-full"
          items={[
            ["now", `To deliver${data?.now.length ? ` ${data.now.length}` : ""}`],
            ["past", "Delivered"],
          ]}
          active={tab}
          onSelect={setTab}
        />
      }
    >
      {error && (
        <p role="alert" className="mb-4 text-sm text-red-700">
          {error}
        </p>
      )}
      {data && !data.on && <p className="text-sm text-neutral-600">Order steps are switched off for this shop. The owner switches them on in Order steps.</p>}
      {data?.on && tab === "now" && !data.now.length && <p className="text-sm text-neutral-600">Nothing to deliver now. A new order appears here when it is ready.</p>}
      {data?.on && tab === "past" && !data.past.length && <p className="text-sm text-neutral-600">Nothing delivered yet.</p>}
      {tab === "now" && (
        <ul className="grid gap-3">
          {data?.now.map((order) => (
            <Card key={order.id} order={order} data={data} busy={busy} onRun={(body) => void run(body)} onSign={() => setSigning(order)} />
          ))}
        </ul>
      )}
      {tab === "past" &&
        days.map((name) => {
          const list = data!.past.filter((o) => day(o.at) === name);
          return (
            <section key={name} className="mb-5">
              <h2 className="mb-2 text-sm font-semibold">
                {name}: {list.length}
              </h2>
              <ul className={cn(subPanel, "grid gap-3 p-4")}>
                {list.map((o) => (
                  <li key={o.id} className="flex items-start justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      <span className="block font-medium [overflow-wrap:anywhere]">{o.address || o.name}</span>
                      <span className="block text-neutral-600">
                        Order {o.number}, {o.name}
                        {o.driver && `, ${o.driver}`}
                        {o.signed && ", signed"}
                      </span>
                    </span>
                    <span className="shrink-0 text-neutral-600">{time(o.at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      {signing && <Signature name={signing.name} busy={busy} onClose={() => setSigning(null)} onDone={(sign) => void run({ action: "done", id: signing.id, revision: signing.revision, ...(sign ? { sign } : {}) })} />}
    </AdminPanel>
  );
}

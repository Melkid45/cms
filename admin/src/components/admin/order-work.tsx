"use client";
import { useEffect, useRef, useState } from "react";
import { Copy, FileText, MapPin, MessageCircle, Navigation, Phone, Plus, Trash2 } from "lucide-react";
import type { ShopOrder } from "@/lib/builder/shop";
import { nextStep, stepMessage, waNumber, warrantyRows, type FlowStep, type WarrantyRow } from "@/lib/builder/order-flow-shared";
import { flowCall, type FlowInfo } from "@/components/admin/order-steps";
import { inPhoneApp, startAppPosition, stopAppPosition, watchAppPosition, type AppPosition } from "@/components/admin/phone-bridge";
import { SmallDialog } from "@/components/admin/small-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Work on one order: the next step with one button, contact, delivery time, signature, documents.
// Made for a phone: the same person builds, drives and hands over.
const NEXT: Record<FlowStep, string> = {
  new: "",
  confirmed: "Buyer confirmed, start",
  ready: "It is ready",
  shipped: "I am on my way",
  done: "Handed over",
};
const action = "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#fff] px-4 text-sm font-medium hover:shadow-[0_2px_8px_rgb(0_0_0/0.08)]";

export function Signature({ name, busy, onClose, onDone }: { name: string; busy: boolean; onClose: () => void; onDone: (path?: string) => void }) {
  const pad = useRef<SVGSVGElement>(null);
  const [path, setPath] = useState("");
  const drawing = useRef(false);
  const at = (e: React.PointerEvent) => {
    const box = pad.current!.getBoundingClientRect();
    return `${Math.round(((e.clientX - box.left) / box.width) * 600)} ${Math.round(((e.clientY - box.top) / box.height) * 230)}`;
  };
  return (
    <SmallDialog title="Signature of the buyer" onClose={onClose}>
      <p className="text-sm text-neutral-600">{name}, please sign with your finger: the order is received and checked.</p>
      <svg
        ref={pad}
        viewBox="0 0 600 230"
        role="img"
        aria-label="Field for the signature"
        className="mt-4 aspect-[600/230] w-full touch-none rounded-2xl bg-[#f5f5f5]"
        fill="none"
        stroke="#111317"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        onPointerDown={(e) => {
          drawing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const point = at(e);
          setPath((p) => `${p}M${point}L${point}`);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const point = at(e);
          setPath((p) => (p.length < 19000 ? `${p}L${point}` : p));
        }}
        onPointerUp={() => (drawing.current = false)}
        onPointerCancel={() => (drawing.current = false)}
      >
        <path d={path || undefined} />
      </svg>
      <div className="mt-4 flex gap-2">
        <Button variant="outline" className="h-11 flex-1" disabled={!path || busy} onClick={() => setPath("")}>
          Clear
        </Button>
        <Button className="h-11 flex-1" disabled={path.length < 40 || busy} onClick={() => onDone(path)}>
          Received
        </Button>
      </div>
      <Button variant="ghost" className="mt-2 h-11 w-full text-neutral-600" disabled={busy} onClick={() => onDone()}>
        Hand over without a signature
      </Button>
    </SmallDialog>
  );
}

// Sends the position while the order is on the way and this screen is open.
type CourierProps = { id: string; api: "deliveries" | "order-flow"; send: (lat: number, lon: number) => Promise<unknown> };
const clock = (at: number | Date) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const courierCard = "mt-3 rounded-2xl bg-[#fff] p-4 text-sm";
const ShowMe = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="flex min-h-11 w-full items-center gap-2 text-left font-medium" onClick={onClick}>
    <MapPin className="size-5 shrink-0" /> Show the buyer where I am
  </button>
);
export const Courier = (props: CourierProps) => (inPhoneApp() ? <AppCourier {...props} /> : <WebCourier {...props} />);
// In the phone app: goes on with the screen off and in other apps.
function AppCourier({ id, api }: CourierProps) {
  const [state, setState] = useState<AppPosition>({ state: "off", at: 0 });
  useEffect(() => watchAppPosition(id, setState), [id]);
  return (
    <div className={courierCard}>
      {state.state === "on" || state.state === "sent" ? (
        <div className="flex items-center justify-between gap-3">
          <p>
            <b className="font-semibold">The buyer sees you on the map.</b> {state.at > 0 && `Sent at ${clock(state.at)}. `}You can switch the screen off.
          </p>
          <Button variant="outline" className="h-11 shrink-0" onClick={() => stopAppPosition(id)}>
            Stop
          </Button>
        </div>
      ) : (
        <>
          <ShowMe onClick={() => startAppPosition(id, api)} />
          {state.state === "blocked" && <p className="mt-2">The phone does not allow the position. Allow “Location” for Harbstone in the phone settings, then press again.</p>}
        </>
      )}
    </div>
  );
}
function WebCourier({ id, send }: CourierProps) {
  const [state, setState] = useState<"ask" | "on" | "blocked">("ask");
  const [last, setLast] = useState("");
  const key = `courier:${id}`;
  const stop = useRef<(() => void) | null>(null);
  const start = useRef(() => {
    if (stop.current || !("geolocation" in navigator)) return;
    let sent = 0;
    let lock: { release(): Promise<void> } | null = null;
    // The phone keeps the screen on, otherwise the browser stops giving the position.
    const awake = () => {
      const wake = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock;
      if (!document.hidden) wake?.request("screen").then((l) => (lock = l), () => {});
    };
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        setState("on");
        localStorage.setItem(key, "1");
        if (Date.now() - sent < 45_000) return;
        sent = Date.now();
        send(coords.latitude, coords.longitude).then(
          () => setLast(clock(new Date())),
          () => {
            sent = 0;
          },
        );
      },
      (problem) => {
        if (problem.code === problem.PERMISSION_DENIED) setState("blocked");
      },
      { enableHighAccuracy: true, maximumAge: 20_000, timeout: 60_000 },
    );
    awake();
    document.addEventListener("visibilitychange", awake);
    stop.current = () => {
      navigator.geolocation.clearWatch(watch);
      document.removeEventListener("visibilitychange", awake);
      void lock?.release().catch(() => {});
      stop.current = null;
    };
  });
  useEffect(() => {
    // It was on before this screen was closed: goes on by itself.
    if (localStorage.getItem(key)) start.current();
    return () => stop.current?.();
  }, [key]);
  return (
    <div className={courierCard}>
      {state === "on" ? (
        <p>
          <b className="font-semibold">The buyer sees you on the map.</b> {last && `Sent at ${last}. `}Keep this screen open: when it is closed, the position is not sent.
        </p>
      ) : state === "blocked" ? (
        <p>The phone does not allow the position. Allow “Location” for this website in the phone settings and open the order again.</p>
      ) : (
        <ShowMe onClick={() => start.current()} />
      )}
    </div>
  );
}

function Rows({ order, months, busy, onSave, onClose }: { order: ShopOrder; months: FlowInfo["settings"]["months"]; busy: boolean; onSave: (rows: WarrantyRow[]) => void; onClose: () => void }) {
  const [rows, setRows] = useState<WarrantyRow[]>(order.flow?.rows ?? warrantyRows(order, { months }));
  const set = (index: number, patch: Partial<WarrantyRow>) => setRows(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  return (
    <SmallDialog title="Warranty certificate" onClose={onClose}>
      <ul className="-mx-1 max-h-[55vh] space-y-3 overflow-y-auto px-1">
        {rows.map((row, index) => (
          <li key={index} className="rounded-2xl bg-[#f5f5f5] p-3">
            <div className="flex gap-2">
              <Input aria-label="Part or product" className="h-10 bg-[#fff]" maxLength={200} value={row.name} onChange={(e) => set(index, { name: e.target.value })} />
              <button type="button" aria-label="Remove this line" className="grid size-10 shrink-0 place-items-center rounded-xl text-neutral-500 hover:text-black" onClick={() => setRows(rows.filter((_, i) => i !== index))}>
                <Trash2 className="size-4" />
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <Input aria-label="Serial number" placeholder="Serial number" className="h-10 bg-[#fff]" maxLength={80} value={row.sn} onChange={(e) => set(index, { sn: e.target.value })} />
              <Input aria-label="Months" className="h-10 w-16 shrink-0 bg-[#fff] text-center" inputMode="numeric" value={row.months} onChange={(e) => set(index, { months: Math.min(120, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
              <span className="text-sm text-neutral-500">months</span>
            </div>
          </li>
        ))}
      </ul>
      <Button variant="ghost" className="mt-3 h-11" onClick={() => setRows([...rows, { name: "", sn: "", months: months.private }])}>
        <Plus className="size-4" /> Add a line
      </Button>
      <Button className="mt-2 h-11 w-full" disabled={busy} onClick={() => onSave(rows.filter((r) => r.name.trim()))}>
        Save
      </Button>
    </SmallDialog>
  );
}

export function OrderWork({ order, info, onChange, onError }: { order: ShopOrder; info: FlowInfo; onChange: (order: ShopOrder) => void; onError: (message: string) => void }) {
  const { settings } = info;
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"" | "sign" | "rows">("");
  const [copied, setCopied] = useState(false);
  const saved = order.flow?.due ?? { date: "", from: "", to: "" };
  const [due, setDue] = useState(saved);
  const next = nextStep(settings, order);
  const link = order.flow ? `${info.link}${order.number}-${order.flow.key}` : "";
  const { delivery, customer } = order;
  const phone = customer.phone.replace(/[^+\d]/g, "");
  async function run(body: Record<string, unknown>) {
    setBusy(true);
    onError("");
    try {
      onChange(await flowCall<ShopOrder>("POST", { id: order.id, revision: order.revision, ...body }));
      setDialog("");
    } catch (e) {
      onError(e instanceof Error ? e.message : "This did not work. Please try again.");
    }
    setBusy(false);
  }
  const go = () => {
    if (!next) return;
    if (next === "done" && settings.sign) setDialog("sign");
    else void run({ action: "next", step: next });
  };
  const place = delivery.point ? `${delivery.point.lat},${delivery.point.lon}` : encodeURIComponent(delivery.address);
  const changed = due.date !== saved.date || due.from !== saved.from || due.to !== saved.to;
  return (
    <div className="mb-3 rounded-2xl bg-[#f5f5f5] p-4 sm:p-5">
      {next && (
        <Button className="h-12 w-full text-base" disabled={busy} onClick={go}>
          {NEXT[next]}
        </Button>
      )}
      <div className={cn("flex flex-wrap gap-2", next && "mt-3")}>
        <a className={action} href={`tel:${phone}`}>
          <Phone className="size-4" /> Call
        </a>
        <a className={action} href={`https://wa.me/${waNumber(customer.phone)}${link ? `?text=${encodeURIComponent(stepMessage(order, link))}` : ""}`} target="_blank" rel="noreferrer">
          <MessageCircle className="size-4" /> WhatsApp
        </a>
        {delivery.method === "delivery" && delivery.address && (
          <a className={action} href={`https://www.google.com/maps/dir/?api=1&destination=${place}`} target="_blank" rel="noreferrer">
            <Navigation className="size-4" /> Navigate
          </a>
        )}
        {link && (
          <button
            type="button"
            className={action}
            onClick={() =>
              void navigator.clipboard.writeText(link).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              })
            }
          >
            <Copy className="size-4" /> {copied ? "Copied" : "Link for the buyer"}
          </button>
        )}
        {settings.warranty && (
          <button type="button" className={action} onClick={() => setDialog("rows")}>
            <FileText className="size-4" /> Warranty
          </button>
        )}
        {settings.warranty && order.status === "done" && (
          <a className={action} href={`${link}/warranty`} target="_blank" rel="noreferrer">
            Print warranty
          </a>
        )}
        {settings.invoice &&
          (order.flow?.invoice ? (
            <a className={action} href={`${link}/invoice`} target="_blank" rel="noreferrer">
              <FileText className="size-4" /> Invoice {order.flow.invoice.number}
            </a>
          ) : (
            order.status !== "cancelled" && (
              <button type="button" className={action} disabled={busy} onClick={() => void run({ action: "invoice" })}>
                <FileText className="size-4" /> Make an invoice
              </button>
            )
          ))}
      </div>
      {order.status === "shipped" && settings.map && <Courier key={order.id} id={order.id} api="order-flow" send={(lat, lon) => flowCall("POST", { action: "position", id: order.id, lat, lon })} />}
      {order.status !== "done" && order.status !== "cancelled" && (
        <div className="mt-4">
          <p className="text-sm text-neutral-600">{delivery.method === "pickup" ? "When the buyer can come" : "When you deliver"}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Input type="date" aria-label="Date" className="h-11 w-40 bg-[#fff]" value={due.date} onChange={(e) => setDue({ ...due, date: e.target.value })} />
            <Input type="time" aria-label="From" className="h-11 w-28 bg-[#fff]" value={due.from} onChange={(e) => setDue({ ...due, from: e.target.value })} />
            <Input type="time" aria-label="To" className="h-11 w-28 bg-[#fff]" value={due.to} onChange={(e) => setDue({ ...due, to: e.target.value })} />
            {changed && (
              <Button className="h-11" disabled={busy} onClick={() => void run({ action: "due", ...due })}>
                Save
              </Button>
            )}
          </div>
        </div>
      )}
      {dialog === "sign" && <Signature name={customer.name} busy={busy} onClose={() => setDialog("")} onDone={(sign) => void run({ action: "next", step: "done", ...(sign ? { sign, name: customer.name } : {}) })} />}
      {dialog === "rows" && <Rows order={order} months={settings.months} busy={busy} onClose={() => setDialog("")} onSave={(rows) => void run({ action: "rows", rows })} />}
    </div>
  );
}

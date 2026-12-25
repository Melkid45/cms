"use client";
import { useEffect, useState } from "react";
import { withSite } from "@/lib/builder/site-client";
import { FLOW_LOCALES, FLOW_STEPS, flowDefaults, STEP_NAMES, type FlowLocale, type FlowSettings, type FlowStep, type Seller } from "@/lib/builder/order-flow-shared";
import { LOCALE_NAMES } from "@/lib/builder/i18n";
import { AdminPanel, Segmented, subPanel } from "@/components/admin/admin-panel";
import { WhatsAppConnect } from "@/components/admin/whatsapp-connect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

// What a shop does with an order after it came in (BUILDER.md → Order flow). Every part has its own switch.
export interface FlowInfo {
  settings: FlowSettings;
  known: Partial<Seller>;
  link: string;
  mail: boolean;
  telegram: boolean;
  languages: string[];
}
export async function flowCall<T>(method?: string, body?: unknown): Promise<T> {
  const response = await fetch(withSite("/api/builder/order-flow"), {
    cache: "no-store",
    ...(method ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "This did not work. Please try again.");
  return data as T;
}
type Part = "on" | "ready" | "shipped" | "map" | "sign" | "warranty" | "invoice" | "messages";
const FIELDS: [keyof Seller, string][] = [
  ["name", "Company name"],
  ["reg", "Registration number"],
  ["vat", "VAT number"],
  ["address", "Legal address"],
  ["phone", "Phone"],
  ["email", "Email"],
  ["bank", "Bank"],
  ["iban", "Account (IBAN)"],
];

function Part({ title, text, checked, onChange, disabled, children }: { title: string; text: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; children?: React.ReactNode }) {
  return (
    <section className={cn(subPanel, "min-w-0 p-5", disabled && "opacity-60")}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-neutral-600">{text}</p>
        </div>
        <Switch checked={checked} disabled={disabled} onCheckedChange={(on: boolean) => onChange(on)} aria-label={title} />
      </div>
      {checked && children && <div className="mt-4 space-y-4">{children}</div>}
    </section>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="text-sm text-neutral-600">{label}</span>
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

export function OrderSteps() {
  const [info, setInfo] = useState<FlowInfo | null>(null);
  const [draft, setDraft] = useState<FlowSettings>(flowDefaults);
  const [locale, setLocale] = useState<FlowLocale>("en");
  const [vat, setVat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    flowCall<FlowInfo>().then(
      (next) => {
        // Details the website already knows are filled in, the shop only checks them.
        const seller = { ...next.settings.seller };
        for (const [key] of FIELDS) seller[key] ||= next.known[key] ?? "";
        setInfo(next);
        setDraft({ ...next.settings, seller });
        setVat(next.settings.vat === null ? "" : String(next.settings.vat));
        setLocale(FLOW_LOCALES.find((l) => l === next.languages[0]) ?? "en");
      },
      (e: Error) => setError(e.message),
    );
  }, []);
  if (!info) return <p role="status">{error || "Loading…"}</p>;
  const change = (patch: Partial<FlowSettings>) => {
    setSaved(false);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const toggle = (part: Part) => (on: boolean) => change({ [part]: on });
  const languages = FLOW_LOCALES.filter((l) => info.languages.includes(l));
  const steps = FLOW_STEPS.filter((s) => (s === "ready" ? draft.ready : s === "shipped" ? draft.shipped : true));
  const rename = (step: FlowStep, name: string) => change({ names: { ...draft.names, [step]: { ...draft.names[step], [locale]: name } } });
  const whole = (text: string, max: number) => Math.min(max, Number(text.replace(/\D/g, "")) || 0);
  async function save() {
    setError("");
    const rate = vat.trim() === "" ? null : Number(vat.replace(",", "."));
    if (rate !== null && !(rate >= 0 && rate <= 50)) return setError("Check the VAT rate.");
    setBusy(true);
    try {
      const { settings } = await flowCall<{ settings: FlowSettings }>("PUT", { ...draft, vat: rate });
      setDraft(settings);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "This did not work. Please try again.");
    }
    setBusy(false);
  }
  const off = !draft.on;
  return (
    <AdminPanel
      title="Order steps"
      toolbar={
        <>
          <p className="min-w-0 flex-1 basis-60 text-base text-neutral-600">What happens after somebody orders, and what the buyer sees.</p>
          {languages.length > 1 && <Segmented active={locale} onSelect={(id) => setLocale(id as FlowLocale)} items={languages.map((l) => [l, LOCALE_NAMES[l]])} />}
        </>
      }
    >
      <fieldset disabled={busy} className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 gap-4">
          <Part title="Order page for the buyer" text="A personal link without a password: the steps, the delivery time, the documents." checked={draft.on} onChange={toggle("on")}>
            <div className="space-y-2.5">
              {steps.map((step) => (
                <Input
                  key={step}
                  aria-label={`Name of the step “${STEP_NAMES.en[step]}”`}
                  className="h-11 bg-white"
                  maxLength={40}
                  placeholder={STEP_NAMES[locale][step]}
                  value={draft.names[step]?.[locale] ?? ""}
                  onChange={(e) => rename(step, e.target.value)}
                />
              ))}
            </div>
            <p className="text-sm text-neutral-600">Write your own name for a step or leave the usual one.</p>
          </Part>
          <Part title="Step “Ready”" text="The order is made or packed and waits for the delivery or the buyer." checked={draft.ready} disabled={off} onChange={toggle("ready")} />
          <Part title="Step “On the way”" text="For your own delivery or a courier. Pickup orders skip it." checked={draft.shipped} disabled={off} onChange={toggle("shipped")} />
          <Part title="Courier on the map" text="The phone of the person who drives shows the buyer where the order is. Only while it is on the way." checked={draft.map && draft.shipped} disabled={off || !draft.shipped} onChange={toggle("map")} />
          <Part title="Signature on delivery" text="The buyer signs with a finger on your phone." checked={draft.sign} disabled={off} onChange={toggle("sign")} />
          <Part
            title="Message at every step"
            text={`${info.telegram ? "In Telegram, free: the buyer chooses it in the checkout and presses Start." : "Telegram is not available here."} ${!info.mail ? "Email is not connected for this website yet." : draft.on ? "By email with the link to the order page." : "By email only together with the order page."}`}
            checked={draft.messages}
            onChange={toggle("messages")}
          />
          <WhatsAppConnect />
        </div>
        <div className="grid min-w-0 gap-4">
          <section className={cn(subPanel, "min-w-0 p-5")}>
            <h2 className="text-base font-semibold">Your company</h2>
            <p className="mt-1 text-sm text-neutral-600">Stands on the warranty certificate and the invoice.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {FIELDS.map(([key, label]) => (
                <Field key={key} label={label}>
                  <Input className="h-11 bg-white" maxLength={key === "address" ? 240 : 120} value={draft.seller[key]} onChange={(e) => change({ seller: { ...draft.seller, [key]: e.target.value } })} />
                </Field>
              ))}
            </div>
          </section>
          <Part title="Warranty certificate" text="Appears for the buyer after the delivery, with the signature. You fill in serial numbers in the order." checked={draft.warranty} disabled={off} onChange={toggle("warranty")}>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Months, private buyer">
                <Input className="h-11 bg-white" inputMode="numeric" value={draft.months.private} onChange={(e) => change({ months: { ...draft.months, private: whole(e.target.value, 120) } })} />
              </Field>
              <Field label="Months, company">
                <Input className="h-11 bg-white" inputMode="numeric" value={draft.months.company} onChange={(e) => change({ months: { ...draft.months, company: whole(e.target.value, 120) } })} />
              </Field>
            </div>
            <Field label={`Warranty terms, ${LOCALE_NAMES[locale]}`}>
              <Textarea className="bg-white" rows={8} maxLength={6000} value={draft.terms[locale] ?? ""} onChange={(e) => change({ terms: { ...draft.terms, [locale]: e.target.value } })} />
            </Field>
          </Part>
          <Part title="Invoice" text="You make it in the order with one button, the buyer opens it on the order page." checked={draft.invoice} disabled={off} onChange={toggle("invoice")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="VAT in your prices, %">
                <Input className="h-11 bg-white" inputMode="decimal" placeholder="21, or 0 without VAT" value={vat} onChange={(e) => { setSaved(false); setVat(e.target.value); }} />
              </Field>
              <Field label="Days to pay">
                <Input className="h-11 bg-white" inputMode="numeric" value={draft.invoiceDays} onChange={(e) => change({ invoiceDays: whole(e.target.value, 180) })} />
              </Field>
              <Field label="Letters before the number">
                <Input className="h-11 bg-white" maxLength={12} placeholder="For example ZC-" value={draft.invoicePrefix} onChange={(e) => change({ invoicePrefix: e.target.value })} />
              </Field>
              <Field label="Next number">
                <Input className="h-11 bg-white" inputMode="numeric" value={draft.nextInvoice} onChange={(e) => change({ nextInvoice: Math.max(1, whole(e.target.value, 9999999)) })} />
              </Field>
            </div>
          </Part>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button className="h-11 px-6 text-base" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save"}
        </Button>
        {saved && (
          <p role="status" className="text-sm text-emerald-700">
            Saved.
          </p>
        )}
      </div>
    </AdminPanel>
  );
}

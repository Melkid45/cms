"use client";
import { useState } from "react";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import type { Company, Site } from "@/lib/builder/sites";
import { setCurrentSite } from "@/lib/builder/site-client";
import { confirmEditorLeave } from "@/components/builder/use-page-draft";
import { cn } from "@/lib/utils";

export type CompanyStep = { kind: "company" } | { kind: "website"; companyId?: string } | { kind: "move" };
type Found = { name: string; number: string; address: string };

async function send<T>(body: object): Promise<T> {
  const response = await fetch("/api/builder/companies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw new Error("No connection. Try again.");
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Could not save.");
  return data;
}
const field = "h-12 w-full min-w-0 rounded-2xl bg-[#f5f5f5] px-4 text-base outline-none focus:shadow-[0_0_0_2px_#2f5bd3]";
const main = "flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-black text-base font-medium text-white disabled:opacity-50";

function Choice({ name, chosen, onChoose, title, text }: { name: string; chosen: boolean; onChoose: () => void; title: string; text?: string }) {
  return (
    <label className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl bg-[#f5f5f5] px-4 py-2.5", chosen && "shadow-[inset_0_0_0_2px_#111]")}>
      <input type="radio" name={name} checked={chosen} onChange={onChoose} className="sr-only" />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-medium">{title}</span>
        {text && <span className="block text-sm text-neutral-500">{text}</span>}
      </span>
      {chosen && <Check className="size-5 shrink-0" />}
    </label>
  );
}

// Forms of "My companies": a company by its register number, a new website, moving a website.
export function CompanyForms({ step, companies, sites, current, onBack }: { step: CompanyStep; companies: Company[]; sites: Site[]; current?: string; onBack: () => void }) {
  const here = sites.find((site) => site.id === current);
  const targets = step.kind === "move" ? companies.filter((company) => company.id !== here?.companyId) : companies;
  const [number, setNumber] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [name, setName] = useState("");
  // Website of a new company: "new", "later" or the id of an own website that moves there.
  const [website, setWebsite] = useState("new");
  const [companyId, setCompanyId] = useState((step.kind === "website" && step.companyId) || (step.kind === "website" ? here?.companyId : "") || (targets.length === 1 ? targets[0].id : ""));
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  // Made already when the second step failed: a retry must not add it twice.
  const [made, setMade] = useState("");
  async function run(label: string, work: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
      setBusy("");
    }
  }
  const find = (value: string) =>
    run("find", async () => {
      const company = await send<Found>({ action: "find", number: value });
      setFound(company);
      setName(company.name);
      setBusy("");
    });
  const typed = (value: string) => {
    setNumber(value);
    setFound(null);
    setError("");
    const digits = value.replace(/\D/g, "");
    if (digits.length === 11) void find(digits);
  };
  // Everything on the screen starts from the new data.
  const open = (siteId: string, path: string) => {
    setCurrentSite(siteId);
    window.location.assign(path);
  };
  const newWebsite = async (company: string, title: string) => {
    const { site, onboarding } = await send<{ site: Site; onboarding: string }>({ action: "site", companyId: company, name: title });
    open(site.id, `/dashboard/onboarding/${onboarding}`);
  };
  const submit = () => {
    if (!confirmEditorLeave()) return;
    void run("save", async () => {
      if (step.kind === "website") return newWebsite(companyId, name.trim());
      if (step.kind === "move") {
        await send({ action: "move", companyId, siteId: current });
        return window.location.reload();
      }
      const id = made || (await send<Company>({ action: "add", name: name.trim(), ...(found ? { number: found.number } : {}) })).id;
      setMade(id);
      if (website === "new") return newWebsite(id, name.trim());
      if (website === "later") return window.location.reload();
      await send({ action: "move", companyId: id, siteId: website });
      open(website, "/dashboard");
    });
  };
  const ready = step.kind === "move" ? !!companyId : !!name.trim() && (step.kind === "company" || !!companyId);
  const title = step.kind === "company" ? "Add company" : step.kind === "website" ? "Add website" : `Move ${here?.name}`;
  // A long list of websites is for the menu; here the open one is enough.
  const movable = sites.length > 6 ? (here ? [here] : []) : sites;
  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="mb-3 flex items-center gap-1">
        <button type="button" aria-label="Back" onClick={onBack} className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full">
          <ArrowLeft className="size-5" />
        </button>
        <h2 className="truncate text-xl font-semibold">{title}</h2>
      </div>
      <div className="-mx-1 space-y-4 overflow-y-auto overscroll-contain px-1 pb-1">
        {step.kind === "company" && (
          <div>
            <label htmlFor="company-number" className="mb-1.5 block text-sm font-medium">Registration number</label>
            <div className="flex gap-2">
              <input id="company-number" className={field} value={number} onChange={(e) => typed(e.target.value)} inputMode="numeric" autoComplete="off" maxLength={20} disabled={!!made} autoFocus />
              <button type="button" className="h-12 shrink-0 rounded-2xl bg-[#f5f5f5] px-5 text-base font-medium disabled:opacity-50" disabled={!!busy || !!made || number.replace(/\D/g, "").length < 8} onClick={() => void find(number)}>
                {busy === "find" ? <Loader2 className="size-5 animate-spin" /> : "Find"}
              </button>
            </div>
            {found ? (
              <p role="status" className="mt-2.5 rounded-2xl bg-[#e8eefc] px-4 py-3 text-base">
                <b className="block font-semibold">{found.name}</b>
                <span className="text-sm">{found.address}</span>
              </p>
            ) : (
              <p className="mt-1.5 text-sm text-neutral-500">Latvia and Estonia: we fill in the name and address. For another country enter only the name.</p>
            )}
          </div>
        )}
        {step.kind !== "move" && (
          <div>
            <label htmlFor="company-name" className="mb-1.5 block text-sm font-medium">{step.kind === "company" ? "Company name" : "Website name"}</label>
            <input id="company-name" className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="off" disabled={!!made} autoFocus={step.kind === "website"} />
          </div>
        )}
        {step.kind === "company" ? (
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium">Its website</legend>
            <Choice name="website" chosen={website === "new"} onChoose={() => setWebsite("new")} title="New website" text="A few questions, and we prepare a draft" />
            {movable.map((site) => (
              <Choice key={site.id} name="website" chosen={website === site.id} onChoose={() => setWebsite(site.id)} title={`Move ${site.name} here`} text={`Now: ${companies.find((c) => c.id === site.companyId)?.name ?? ""}`} />
            ))}
            <Choice name="website" chosen={website === "later"} onChoose={() => setWebsite("later")} title="Later" />
          </fieldset>
        ) : (
          (step.kind === "move" || companies.length > 1) && (
            <fieldset className="space-y-2">
              <legend className="mb-1.5 text-sm font-medium">{step.kind === "move" ? "To the company" : "Company"}</legend>
              {targets.map((company) => (
                <Choice key={company.id} name="company" chosen={companyId === company.id} onChoose={() => setCompanyId(company.id)} title={company.name} />
              ))}
            </fieldset>
          )
        )}
        {(step.kind === "move" || (step.kind === "company" && website !== "new" && website !== "later")) && (
          <p className="text-sm text-neutral-500">Orders, products, customers and the website address stay as they are. The next payments for this website belong to the new company.</p>
        )}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      <button className={cn(main, "mt-4 shrink-0")} disabled={!ready || !!busy}>
        {busy === "save" && <Loader2 className="size-5 animate-spin" />}
        {step.kind === "move" ? "Move" : "Add"}
      </button>
    </form>
  );
}

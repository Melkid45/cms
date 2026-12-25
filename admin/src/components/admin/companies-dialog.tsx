"use client";
import { useState } from "react";
import { ArrowLeft, ArrowRightLeft, Check, ExternalLink, Plus, Search, X } from "lucide-react";
import type { Company, Site } from "@/lib/builder/sites";
import { cn } from "@/lib/utils";
import { CompanyForms, type CompanyStep } from "./add-company";
import { exitClient, initialsOf, switchSite } from "./site-switcher";

const button = "flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-base font-medium";

// "My companies" (Vova, 2026-12-24): one person may have several companies, and a company several
// websites. Opened by the circle on the phone bar and by the card in the phone menu.
export function CompaniesDialog({ companies, sites, current, owner, manage, pathname, websiteHref, onClose }: {
  companies: Company[];
  sites: Site[];
  current?: string;
  owner: boolean;
  // Clients and the super admin add companies and websites; designers and staff only switch.
  manage: boolean;
  pathname: string;
  websiteHref: string;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [step, setStep] = useState<CompanyStep | null>(null);
  const here = sites.find((site) => site.id === current);
  const words = query.trim().toLowerCase();
  const groups = companies
    .map((company) => ({ company, sites: sites.filter((site) => site.companyId === company.id) }))
    .filter((group) => group.sites.length || (manage && !owner))
    .map((group) => ({ ...group, sites: !words || group.company.name.toLowerCase().includes(words) ? group.sites : group.sites.filter((site) => site.name.toLowerCase().includes(words)) }))
    .filter((group) => group.sites.length || !words);
  const row = (site: Site, name: string, text: string, inner: boolean) => (
    <button
      key={site.id}
      type="button"
      aria-current={site.id === current || undefined}
      onClick={() => (site.id === current ? onClose() : switchSite(site.id, pathname))}
      className={cn("flex min-h-16 w-full items-center gap-3.5 rounded-2xl px-4 py-2.5 text-left", inner ? "bg-[#fff]" : "bg-[#f5f5f5]")}
    >
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold", inner ? "bg-[#f5f5f5]" : "bg-[#fff]")}>{initialsOf(name)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-medium">{name}</span>
        {text && <span className="block truncate text-sm text-neutral-500">{text}</span>}
      </span>
      {site.id === current && <Check className="size-5 shrink-0" />}
    </button>
  );
  return (
    <div className="fixed inset-0 z-50 grid grid-cols-[minmax(0,1fr)] place-items-center bg-black/25 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={owner ? "Companies" : "My companies"} onClick={(event) => event.stopPropagation()} className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-[24px] bg-white p-5 shadow-[0_20px_60px_rgb(0_0_0/0.18)]">
        {step ? (
          <CompanyForms step={step} companies={companies} sites={sites} current={current} onBack={() => setStep(null)} />
        ) : (
          <>
        <div className="mb-3 flex items-center justify-between gap-3 pl-1">
          <h2 className="text-xl font-semibold">{owner ? "Companies" : "My companies"}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-11 place-items-center rounded-full">
            <X className="size-5" />
          </button>
        </div>
        {sites.length > 7 && (
          <label className="mb-3 flex h-12 shrink-0 items-center gap-3 rounded-2xl bg-[#f5f5f5] px-4">
            <Search className="size-5 shrink-0 text-neutral-500" />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Company or website" aria-label="Company or website" className="w-full min-w-0 bg-transparent text-base outline-none" />
          </label>
        )}
        <div className="-mx-1 space-y-2.5 overflow-y-auto overscroll-contain px-1">
          {groups.map(({ company, sites: own }) =>
            !own.length ? (
              <button key={company.id} type="button" onClick={() => setStep({ kind: "website", companyId: company.id })} className="flex min-h-16 w-full items-center gap-3.5 rounded-2xl bg-[#f5f5f5] px-4 py-2.5 text-left">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#fff] text-sm font-semibold">{initialsOf(company.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-medium">{company.name}</span>
                  <span className="block truncate text-sm text-neutral-500">No website yet: add one</span>
                </span>
                <Plus className="size-5 shrink-0" />
              </button>
            ) : own.length === 1 ? (
              row(own[0], company.name, own[0].name === company.name ? "" : own[0].name, false)
            ) : (
              <section key={company.id} aria-label={company.name} className="space-y-2 rounded-2xl bg-[#f5f5f5] p-2.5">
                <h3 className="truncate px-1.5 pt-1 text-base font-semibold">{company.name}</h3>
                {own.map((site) => row(site, site.name, "", true))}
              </section>
            ),
          )}
          {!groups.length && <p className="px-1 py-4 text-base text-neutral-500">Nothing found.</p>}
        </div>
        {(current || owner || manage) && (
          <div className="mt-4 shrink-0 space-y-2.5">
            {manage && (
              <div className="grid grid-cols-2 gap-2.5">
                <button type="button" onClick={() => setStep({ kind: "company" })} className={cn(button, "bg-[#f5f5f5]")}>
                  <Plus className="size-5" /> Company
                </button>
                <button type="button" onClick={() => setStep({ kind: "website" })} className={cn(button, "bg-[#f5f5f5]")}>
                  <Plus className="size-5" /> Website
                </button>
              </div>
            )}
            {manage && here && companies.length > 1 && (
              <button type="button" onClick={() => setStep({ kind: "move" })} className={cn(button, "bg-[#f5f5f5] px-4")}>
                <ArrowRightLeft className="size-5 shrink-0" /> <span className="truncate">Move to another company</span>
              </button>
            )}
            {current && (
              <a href={websiteHref} target="_blank" rel="noreferrer" onClick={onClose} className={cn(button, "bg-black text-white")}>
                <ExternalLink className="size-5" /> Open website
              </a>
            )}
            {owner && current && (
              <button type="button" onClick={() => exitClient()} className={cn(button, "bg-[#f5f5f5]")}>
                <ArrowLeft className="size-5" /> All clients
              </button>
            )}
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}

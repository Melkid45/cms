"use client";
import { useEffect, useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { LOCALE_NAMES } from "@/lib/builder/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SearchField, Segmented } from "@/components/admin/admin-panel";
import { cn } from "@/lib/utils";
import { Alert } from "./flow";
import { message, send } from "./wallet-balance";
// Free on every website: the title and description of each page in Google, edited by hand.
interface Row {
  id: string;
  name: string;
  locale: string;
  href: string;
  title: string;
  description: string;
  hidden: boolean;
  locked: boolean;
}
export function SeoTabs({ at }: { at: "plan" | "texts" }) {
  return (
    <Segmented
      onGrey
      className="mb-3 w-fit"
      active={at}
      items={[
        ["plan", "Done for you", "/dashboard/seo/plan"],
        ["texts", "Edit it yourself", "/dashboard/seo/texts"],
      ]}
    />
  );
}
const size = (value: string, from: number, to: number) => (value.length < from ? "a bit short" : value.length > to ? "too long, Google will cut it" : "good length");

function PageRow({ row, onSaved }: { row: Row; onSaved: (row: Row) => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(row.title);
  const [description, setDescription] = useState(row.description);
  const [state, setState] = useState<"" | "saving" | "saved">("");
  const [error, setError] = useState("");
  const changed = title.trim() !== row.title || description.trim() !== row.description;
  return (
    <li className="rounded-2xl bg-[#f5f5f5]">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-4 px-5 py-4 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold break-words">{row.name}</span>
          <span className="mt-0.5 block truncate text-sm text-neutral-500">{row.title || "No title yet"}</span>
        </span>
        <ChevronDown className={cn("size-5 shrink-0 text-neutral-500 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <form
          className="space-y-4 px-5 pb-5"
          onSubmit={async (event) => {
            event.preventDefault();
            setState("saving");
            setError("");
            try {
              await send("/api/builder/seo/meta", { pageId: row.id, title: title.trim(), description: description.trim() });
              onSaved({ ...row, title: title.trim(), description: description.trim() });
              setState("saved");
            } catch (e) {
              setError(message(e));
              setState("");
            }
          }}
        >
          <div className="rounded-2xl bg-white p-4" aria-label="How it looks in Google">
            <p className="truncate text-lg text-[#1a0dab]">{title || row.name}</p>
            <p className="mt-1 line-clamp-2 text-sm leading-6 text-neutral-600">{description || "Google will take a random text from the page."}</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`t-${row.id}`}>
              Title <span className="font-normal text-neutral-500">{title.length} characters, {size(title, 30, 60)}</span>
            </Label>
            <Input id={`t-${row.id}`} className="h-11 bg-white text-base" value={title} maxLength={120} disabled={row.locked} onChange={(e) => { setTitle(e.target.value); setState(""); }} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`d-${row.id}`}>
              Description <span className="font-normal text-neutral-500">{description.length} characters, {size(description, 70, 160)}</span>
            </Label>
            <Textarea id={`d-${row.id}`} rows={3} className="bg-white text-base" value={description} maxLength={320} disabled={row.locked} onChange={(e) => { setDescription(e.target.value); setState(""); }} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {row.locked ? (
              <p className="text-sm text-neutral-500">Our team manages this page. Write to us to change it.</p>
            ) : (
              <Button type="submit" className="h-11 px-6" disabled={!changed || !title.trim() || state === "saving"}>
                {state === "saving" ? "Saving…" : "Save"}
              </Button>
            )}
            {state === "saved" && <p role="status" className="text-sm text-emerald-700">Saved, it is on your website now.</p>}
            <a href={row.href} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-black">
              Open the page <ExternalLink className="size-3.5" />
            </a>
          </div>
          <Alert text={error} />
        </form>
      )}
    </li>
  );
}

export function SeoTexts() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [locale, setLocale] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    let live = true;
    send<{ pages: Row[] }>("/api/builder/seo/meta").then(
      (d) => live && setRows(d.pages),
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  if (!rows) return <p role="status">{error || "Loading…"}</p>;
  const locales = [...new Set(rows.map((r) => r.locale))];
  const shown = locales.includes(locale) ? locale : locales[0];
  const wanted = query.trim().toLowerCase();
  const list = rows.filter((r) => r.locale === shown && (!wanted || `${r.name} ${r.title}`.toLowerCase().includes(wanted)));
  return (
    <>
      <SeoTabs at="texts" />
      <div className="w-full">
        <section className="rounded-[20px] bg-white p-6 sm:p-10">
          <h1 className="text-2xl font-semibold tracking-tight">Your pages in Google</h1>
          <p className="mt-2 text-base leading-7 text-neutral-600">Change how each page looks in the search results. This is free and always yours to edit.</p>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            {locales.length > 1 && <Segmented className="max-w-full overflow-x-auto" active={shown} onSelect={(id) => setLocale(id as typeof shown)} items={locales.map((l) => [l, LOCALE_NAMES[l] || l])} />}
            <SearchField label="Find a page" placeholder="Find a page" value={query} onChange={setQuery} />
          </div>
          <ul className="mt-5 space-y-2">
            {list.map((row) => (
              <PageRow key={row.id} row={row} onSaved={(next) => setRows((all) => all && all.map((r) => (r.id === next.id ? next : r)))} />
            ))}
          </ul>
          {!list.length && <p className="mt-5 text-sm text-neutral-500">No pages found.</p>}
        </section>
      </div>
    </>
  );
}

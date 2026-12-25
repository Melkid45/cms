"use client";
import { useMemo, useRef, useState } from "react";
import { ChevronDown, Download, ListChecks, Merge, MoreHorizontal, Plus, SlidersHorizontal, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminPanel, iconButton, rowLine, SearchField, subPanel } from "@/components/admin/admin-panel";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { withSite } from "@/lib/builder/site-client";
import { useWorkspace } from "@/components/admin/site-context";
import {
  CONTACT_STATUSES,
  SOURCE_KINDS,
  SOURCE_LABELS,
  STATUS_LABELS,
  money,
  overdue,
  type ContactRow,
} from "@/lib/builder/crm/shared";
import { ContactBody } from "./contact-card";
import { CrmTabs, Dialog, ErrorLine, StatusPill, field } from "./crm-ui";
import { ContactForm } from "./contact-form";
import { formatDate, useCrm } from "./use-crm";

// Minimal CSV reader: quotes, doubled quotes, comma or semicolon (picked from the header).
function parseCsv(text: string) {
  const clean = text.replace(/^﻿/, "");
  const first = clean.split(/\r?\n/, 1)[0] || "";
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.some((c) => c.trim()));
}
const COLUMN_NAMES: Record<string, string[]> = {
  name: ["name", "full name", "contact", "имя", "vārds"],
  email: ["email", "e-mail", "mail", "почта", "e-pasts"],
  phone: ["phone", "tel", "telephone", "mobile", "телефон", "tālrunis"],
  company: ["company", "organisation", "organization", "компания", "uzņēmums"],
  language: ["language", "lang", "язык", "valoda"],
  status: ["status", "статус"],
  tags: ["tags", "tag", "теги"],
  note: ["note", "notes", "comment", "заметка"],
};
function csvToRows(text: string) {
  const [header, ...body] = parseCsv(text);
  if (!header) return [];
  const index: Record<string, number> = {};
  header.forEach((h, i) => {
    const key = Object.entries(COLUMN_NAMES).find(([, names]) => names.includes(h.trim().toLowerCase()))?.[0];
    if (key && index[key] === undefined) index[key] = i;
  });
  return body.map((cells) =>
    Object.fromEntries(
      Object.keys(COLUMN_NAMES).map((key) => [
        key,
        index[key] === undefined ? "" : (cells[index[key]] || "").replace(/^'(?=[=+\-@])/, "").trim().slice(0, key === "note" ? 2000 : key === "tags" ? 400 : 200),
      ]),
    ),
  );
}

export function Contacts() {
  const workspace = useWorkspace();
  const { data, error, busy, act } = useCrm();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [tag, setTag] = useState("");
  const [source, setSource] = useState("");
  const [orders, setOrders] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [open, setOpen] = useState("");
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState<Record<string, string>[] | null>(null);
  const [importResult, setImportResult] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const contacts = useMemo(() => data?.contacts ?? [], [data]);
  const tags = useMemo(() => [...new Set(contacts.flatMap((c) => c.tags))].sort(), [contacts]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return contacts.filter(
      (c) =>
        (!q ||
          [c.name, c.email, c.company, ...c.tags].some((v) => v.toLowerCase().includes(q)) ||
          (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits))) &&
        (!status || c.status === status) &&
        (!tag || c.tags.includes(tag)) &&
        (!source || c.source.kind === source) &&
        (!orders || (orders === "yes" ? c.orders > 0 : c.orders === 0)),
    );
  }, [contacts, query, status, tag, source, orders]);
  const late = data?.tasks.filter((t) => overdue(t)).length ?? 0;
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  async function merge() {
    const chosen = contacts.filter((c) => selected.includes(c.id));
    // Keep the oldest contact; the others are merged into it.
    const [target, ...rest] = [...chosen].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (!target || !rest.length) return;
    if (!confirm(`Merge ${chosen.length} contacts into “${target.name || target.email || target.phone}”? Enquiries, orders, deals, tasks and notes are kept.`)) return;
    if (await act({ action: "contact.merge", id: target.id, revision: target.revision, sourceIds: rest.map((c) => c.id) })) setSelected([]);
  }
  async function remove() {
    if (!confirm(`Delete ${selected.length} customer(s) with their deals? Messages and orders stay.`)) return;
    if (await act({ action: "contact.delete", ids: selected })) setSelected([]);
  }
  return (
    <AdminPanel
      title="Contacts"
      toolbar={
        <>
          <CrmTabs overdue={late} />
          <SearchField label="Find a customer" placeholder="Name, phone or email" value={query} onChange={setQuery} />
          <button type="button" aria-label="Filters" title="Filters" aria-expanded={filtering} onClick={() => { if (filtering) { setStatus(""); setTag(""); setSource(""); setOrders(""); } setFiltering(!filtering); }} className={cn(iconButton, filtering && "bg-black text-white hover:bg-black hover:text-white")}>
            <SlidersHorizontal className="size-4" />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="More actions" className={iconButton}>
              <MoreHorizontal className="size-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => file.current?.click()}>
                <Upload /> Import from a file
              </DropdownMenuItem>
              <DropdownMenuItem render={<a href={withSite("/api/builder/crm/export", workspace?.site?.id)} />}>
                <Download /> Export to a file
              </DropdownMenuItem>
              {contacts.length > 1 && (
                <DropdownMenuItem onClick={() => setSelecting(true)}>
                  <ListChecks /> Select several
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button className="h-11 px-5" onClick={() => setAdding(true)}>
            <Plus /> Add
          </Button>
        </>
      }
    >
      <input
        ref={file}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (f.size > 1_000_000) return alert("The file is larger than 1 MB.");
          setImportResult("");
          setImporting(csvToRows(await f.text()).slice(0, 2000));
        }}
      />
      <ErrorLine error={error} />
      {filtering && (
      <div className="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <select aria-label="Status" className={field} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          {CONTACT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <select aria-label="Tag" className={field} value={tag} onChange={(e) => setTag(e.target.value)}>
          <option value="">Any tag</option>
          {tags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select aria-label="Source" className={field} value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Any source</option>
          {SOURCE_KINDS.map((s) => (
            <option key={s} value={s}>
              {SOURCE_LABELS[s]}
            </option>
          ))}
        </select>
        <select aria-label="Orders" className={field} value={orders} onChange={(e) => setOrders(e.target.value)}>
          <option value="">Orders: any</option>
          <option value="yes">Has orders</option>
          <option value="no">No orders</option>
        </select>
      </div>
      )}
      {selecting && (
        <div className={cn(subPanel, "mb-4 flex flex-wrap items-center gap-2 px-5 py-3 text-base")}>
          <span className="flex-1">{selected.length ? `${selected.length} selected` : "Tick the customers"}</span>
          <Button variant="outline" className="h-10 bg-[#fff]" disabled={busy || selected.length < 2} onClick={() => void merge()}>
            <Merge /> Merge into one
          </Button>
          <Button variant="outline" className="h-10 bg-[#fff]" disabled={busy || !selected.length} onClick={() => void remove()}>
            <Trash2 /> Delete
          </Button>
          <Button variant="ghost" className="h-10" onClick={() => { setSelected([]); setSelecting(false); }}>
            Done
          </Button>
        </div>
      )}
      {!data && !error && <p className="text-sm text-neutral-500">Loading contacts…</p>}
      {data && (
        <>
          <ul>
            {shown.map((c) => (
              <Row
                key={c.id}
                contact={c}
                timeZone={data.timeZone}
                open={open === c.id}
                onOpen={() => setOpen(open === c.id ? "" : c.id)}
                checked={selecting ? selected.includes(c.id) : undefined}
                onToggle={() => toggle(c.id)}
              />
            ))}
          </ul>
          {!shown.length && (
            <p className="py-16 text-center text-base text-neutral-500">
              {contacts.length ? "Nobody matches." : "Customers appear here with the first message or order. You can also add or import them."}
            </p>
          )}
        </>
      )}
      {adding && (
        <ContactForm
          busy={busy}
          onClose={() => setAdding(false)}
          onSave={async (contact) => !!(await act({ action: "contact.create", contact }))}
        />
      )}
      {importing && (
        <Dialog title="Import contacts" onClose={() => setImporting(null)}>
          {importResult ? (
            <p className="text-sm">{importResult}</p>
          ) : (
            <>
              <p className="mb-3 text-sm text-neutral-600">
                {importing.length} rows found. Columns used: name, email, phone, company, language, status, tags, note. Rows with the e-mail or phone of an
                existing contact update that contact (empty fields only, tags are added).
              </p>
              <div className="mb-4 max-h-48 overflow-auto rounded-lg bg-neutral-50 p-2 text-xs">
                {importing.slice(0, 8).map((r, i) => (
                  <div key={i} className="truncate py-0.5">
                    {[r.name, r.email, r.phone, r.company].filter(Boolean).join(" · ") || "(empty row)"}
                  </div>
                ))}
                {importing.length > 8 && <div className="py-0.5 text-neutral-400">… {importing.length - 8} more</div>}
              </div>
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setImporting(null)}>
              {importResult ? "Close" : "Cancel"}
            </Button>
            {!importResult && (
              <Button
                disabled={busy || !importing.length}
                onClick={async () => {
                  const r = await act<{ created: number; updated: number; skipped: number }>({ action: "contact.import", rows: importing });
                  if (r) setImportResult(`Added ${r.created}, updated ${r.updated}, skipped ${r.skipped} (no name, e-mail or phone).`);
                }}
              >
                Import {importing.length}
              </Button>
            )}
          </div>
        </Dialog>
      )}
    </AdminPanel>
  );
}

function Row({ contact: c, open, onOpen, checked, onToggle, timeZone }: { contact: ContactRow; open: boolean; onOpen: () => void; checked?: boolean; onToggle: () => void; timeZone: string }) {
  const name = c.name || c.email || c.phone || "No name";
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  return (
    <li className={rowLine}>
      <div className="flex items-center gap-3">
        {checked !== undefined && <input type="checkbox" aria-label={`Select ${name}`} checked={checked} onChange={onToggle} className="size-5 shrink-0 accent-black" />}
        <button type="button" aria-expanded={open} onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-4 py-4 text-left">
          <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[#f5f5f5] text-base font-semibold text-neutral-600 sm:size-16">
            {initials}
          </span>
          <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-6">
            <span className="block min-w-0 flex-1">
              <span className="block truncate text-base font-semibold">
                {name}
                {c.test && <span className="ml-2 text-xs font-normal text-amber-700">TEST</span>}
              </span>
              <span className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-neutral-500">
                {[c.company, c.phone, c.name && c.email].filter(Boolean).map((x) => (
                  <span key={x} className="max-w-full truncate">
                    {x}
                  </span>
                ))}
              </span>
            </span>
            <span className="mt-1 block sm:mt-0 sm:w-36 sm:text-right">
              {c.orders > 0 && <span className="block text-base font-semibold sm:text-lg">{money(c.revenue, c.currency)}</span>}
              <span className="block text-sm text-neutral-500">
                {c.orders > 0 ? `${c.orders} order${c.orders > 1 ? "s" : ""}` : c.enquiries ? `${c.enquiries} message${c.enquiries > 1 ? "s" : ""}` : formatDate(c.lastActivity, timeZone)}
              </span>
            </span>
            <span className="mt-1.5 block sm:mt-0 sm:w-24 sm:text-right">
              <StatusPill status={c.status} />
            </span>
          </span>
          <ChevronDown className={cn("size-5 shrink-0 text-neutral-500 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      {open && (
        <div className="pb-5">
          <ContactBody id={c.id} />
        </div>
      )}
    </li>
  );
}

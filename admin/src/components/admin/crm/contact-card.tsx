"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Merge, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  SOURCE_LABELS,
  money,
  overdue,
  type ContactDetail,
} from "@/lib/builder/crm/shared";
import { AdminPanel, subPanel } from "@/components/admin/admin-panel";
import { CrmTabs, ErrorLine, StatusPill, Tag } from "./crm-ui";
import { ContactForm } from "./contact-form";
import { DealForm } from "./deal-form";
import { TaskForm } from "./task-form";
import { CRM_CHANGED, crmRequest, formatDate, personName, useCrm } from "./use-crm";
import { cn } from "@/lib/utils";

const kindTone: Record<string, string> = {
  enquiry: "bg-sky-500",
  order: "bg-emerald-500",
  deal: "bg-violet-500",
  task: "bg-amber-500",
  event: "bg-neutral-300",
};

// A link to one customer (from messages, tasks and Telegram).
export function ContactCard({ id }: { id: string }) {
  const router = useRouter();
  const { data } = useCrm();
  return (
    <AdminPanel title="Customer" toolbar={<CrmTabs overdue={data?.tasks.filter((t) => overdue(t)).length ?? 0} />}>
      <ContactBody id={id} heading onDeleted={() => router.push("/dashboard/crm")} />
    </AdminPanel>
  );
}

// heading: the name on top, when the row of the list does not show it.
export function ContactBody({ id, heading, onDeleted }: { id: string; heading?: boolean; onDeleted?: () => void }) {
  const crm = useCrm();
  const { data, busy, act } = crm;
  const [detail, setDetail] = useState<ContactDetail | null>(null);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [dealOpen, setDealOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const load = useCallback(async () => {
    try {
      setDetail(await crmRequest<ContactDetail>(`/api/builder/crm/contact?id=${encodeURIComponent(id)}`));
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load the contact.");
    }
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
    const reload = () => void load();
    window.addEventListener(CRM_CHANGED, reload);
    return () => window.removeEventListener(CRM_CHANGED, reload);
  }, [load]);
  const c = detail?.contact;
  const zone = data?.timeZone || "UTC";
  const deals = data?.deals.filter((d) => d.contactId === id) ?? [];
  const tasks = data?.tasks.filter((t) => t.contactId === id) ?? [];
  const stage = (sid: string) => data?.stages.find((s) => s.id === sid);
  return (
    <div>
      <ErrorLine error={loadError || crm.error} />
      {!c && !loadError && <p className="text-sm text-neutral-500">Loading…</p>}
      {c && (
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="min-w-0 space-y-3">
            <section className={cn(subPanel, "min-w-0 p-5")}>
              {heading && (
                <h2 className="mb-3 text-xl font-semibold break-words">
                  {c.name || c.email || c.phone || "No name"}
                  {c.test && <span className="ml-2 align-middle text-xs font-normal text-amber-700">TEST</span>}
                </h2>
              )}
              {(heading || c.tags.length > 0) && (
                <div className="mb-4 flex flex-wrap items-center gap-1.5">
                  {heading && <StatusPill status={c.status} />}
                  {c.tags.map((t) => (
                    <Tag key={t}>{t}</Tag>
                  ))}
                </div>
              )}
              <dl className="space-y-2.5 text-base">
                {c.phone && <Fact label="Phone" value={<a href={`tel:${c.phone.replace(/[^+\d]/g, "")}`} className="hover:underline">{c.phone}</a>} />}
                {c.email && <Fact label="Email" value={<a href={`mailto:${c.email}`} className="break-all hover:underline">{c.email}</a>} />}
                {c.company && <Fact label="Company" value={c.company} />}
                {c.language && <Fact label="Language" value={new Intl.DisplayNames(["en"], { type: "language" }).of(c.language) ?? c.language} />}
                <Fact label="Came from" value={`${SOURCE_LABELS[c.source.kind]}${c.source.page ? ` · ${c.source.page}` : ""}`} />
                {c.source.utm && (
                  <Fact label="Campaign (UTM)" value={[c.source.utm.source, c.source.utm.medium, c.source.utm.campaign].filter(Boolean).join(" / ")} />
                )}
                {c.enquiries > 0 && <Fact label="Messages" value={String(c.enquiries)} />}
                {c.orders > 0 && <Fact label="Orders" value={`${c.orders}, ${money(c.revenue, c.currency)}`} />}
                {c.customerAccount && <Fact label="Account" value="Registered on the website" />}
                <Fact label="Added" value={formatDate(c.createdAt, zone)} />
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="outline" className="h-10 bg-[#fff]" onClick={() => setEditing(true)}>
                  <Pencil /> Edit
                </Button>
                <Button
                  variant="ghost"
                  className="h-10 text-neutral-600 hover:text-red-700"
                  disabled={busy}
                  onClick={async () => {
                    if (!confirm("Delete this customer and the deals? Messages and orders stay.")) return;
                    if (await act({ action: "contact.delete", ids: [c.id] })) onDeleted?.();
                  }}
                >
                  <Trash2 /> Delete
                </Button>
              </div>
            </section>

            <section className={cn(subPanel, "min-w-0 p-5")}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-semibold">Deals</h2>
                <Button size="sm" variant="ghost" onClick={() => setDealOpen(true)}>
                  <Plus /> Deal
                </Button>
              </div>
              {!deals.length && <p className="text-sm text-neutral-500">No deals yet.</p>}
              <div className="space-y-2">
                {deals.map((d) => (
                  <Link key={d.id} href="/dashboard/crm/pipeline" className="block rounded-xl bg-[#fff] p-3 text-base hover:bg-[#fafafa]">
                    <span className="block font-medium">{d.title}</span>
                    <span className="text-sm text-neutral-500">
                      {stage(d.stageId)?.name} · {money(d.value, d.currency)}
                      {d.expectedDate && ` · ${formatDate(d.expectedDate, zone)}`}
                    </span>
                  </Link>
                ))}
              </div>
            </section>

            <section className={cn(subPanel, "min-w-0 p-5")}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-semibold">Tasks</h2>
                <Button size="sm" variant="ghost" onClick={() => setTaskOpen(true)}>
                  <Plus /> Task
                </Button>
              </div>
              {!tasks.length && <p className="text-sm text-neutral-500">No tasks.</p>}
              <div className="space-y-1">
                {tasks.map((t) => (
                  <div key={t.id} className="flex items-start gap-2 rounded-lg py-2 text-base">
                    <button
                      type="button"
                      aria-label={t.done ? "Mark as not done" : "Mark as done"}
                      onClick={() => void act({ action: "task.update", id: t.id, revision: t.revision, task: { done: !t.done } })}
                      className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded", t.done ? "bg-black text-white" : "bg-neutral-200")}
                    >
                      {t.done && <Check className="size-3" />}
                    </button>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block", t.done && "text-neutral-400 line-through")}>{t.title}</span>
                      <span className={cn("text-sm", overdue(t) ? "text-red-600" : "text-neutral-500")}>
                        {t.due ? formatDate(t.due, zone, true) : "No due date"} · {personName(data, t.assigneeId)}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {detail.duplicates.length > 0 && (
              <section className={cn(subPanel, "min-w-0 p-5")}>
                <h2 className="mb-1 text-base font-semibold">Possible duplicates</h2>
                <p className="mb-3 text-sm text-neutral-500">Merging keeps all enquiries, orders, deals, tasks and notes on this contact.</p>
                <div className="space-y-2">
                  {detail.duplicates.map((d) => (
                    <div key={d.id} className="flex items-center gap-2 rounded-xl bg-[#fff] p-3 text-base">
                      <Link href={`/dashboard/crm/${d.id}`} className="min-w-0 flex-1 hover:underline">
                        <span className="block truncate">{d.name || d.email || d.phone}</span>
                        <span className="block truncate text-sm text-neutral-500">{d.reason}</span>
                      </Link>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          if (confirm(`Merge “${d.name || d.email || d.phone}” into this contact?`))
                            void act({ action: "contact.merge", id: c.id, revision: c.revision, sourceIds: [d.id] });
                        }}
                      >
                        <Merge /> Merge
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <section className={cn(subPanel, "min-w-0 p-5")}>
            <h2 className="mb-3 text-base font-semibold">History</h2>
            <form
              className="mb-6 space-y-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (note.trim() && (await act({ action: "contact.note", id: c.id, text: note.trim() }))) setNote("");
              }}
            >
              <Textarea aria-label="Note" className="bg-[#fff]" rows={2} maxLength={4000} placeholder="Add a note: a call, an agreement, what to remember" value={note} onChange={(e) => setNote(e.target.value)} />
              <Button className="h-10" type="submit" disabled={busy || !note.trim()}>
                Add note
              </Button>
            </form>
            <ol className="space-y-4">
              {detail.timeline.map((item, i) => (
                <li key={i} className="grid grid-cols-[12px_minmax(0,1fr)] gap-3">
                  <span className={cn("mt-1.5 size-2.5 rounded-full", kindTone[item.kind])} />
                  <div className="min-w-0">
                    <p className="text-base">
                      {item.href ? (
                        <Link href={item.href} className="font-medium hover:underline">
                          {item.title}
                        </Link>
                      ) : (
                        <span className="font-medium">{item.title}</span>
                      )}
                    </p>
                    {item.text && <p className="mt-1 whitespace-pre-wrap break-words rounded-xl bg-[#fff] p-3 text-sm leading-6 text-neutral-700">{item.text}</p>}
                    <p className="mt-1 text-sm text-neutral-500">
                      {formatDate(item.at, zone, true)}
                      {item.by && ` · ${item.by}`}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
      {editing && c && (
        <ContactForm
          contact={c}
          busy={busy}
          onClose={() => setEditing(false)}
          onSave={async (contact) => !!(await act({ action: "contact.update", id: c.id, revision: c.revision, contact }))}
        />
      )}
      {dealOpen && data && c && (
        <DealForm data={data} contactId={c.id} busy={busy} onClose={() => setDealOpen(false)} onSave={async (deal) => !!(await act({ action: "deal.create", deal }))} />
      )}
      {taskOpen && data && c && (
        <TaskForm data={data} contactId={c.id} busy={busy} onClose={() => setTaskOpen(false)} onSave={async (task) => !!(await act({ action: "task.create", task }))} />
      )}
    </div>
  );
}
function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-28 shrink-0 text-sm leading-6 text-neutral-500">{label}</dt>
      <dd className="min-w-0 break-words">{value}</dd>
    </div>
  );
}

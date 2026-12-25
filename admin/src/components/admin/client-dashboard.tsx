"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useProject } from "@/lib/builder/client";
import { withSite } from "@/lib/builder/site-client";
import type { AnalyticsReport } from "@/lib/builder/analytics";
import type { Submission } from "@/lib/builder/submissions";
import type { Step } from "@/lib/builder/onboarding/shared";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "./site-context";
import { FinanceCard } from "./finance-card";
import { Segmented } from "./admin-panel";
import { cn } from "@/lib/utils";
import { DayChart } from "./analytics/analytics-dashboard";
// The client's first screen (Vova, 2026-12-23): visits of the website and the latest enquiries, nothing else.
const card = "rounded-[20px] bg-white p-5";
// What the client does next while the website is being made.
const nextStep: Partial<Record<Step, [title: string, text: string, button: string]>> = {
  consultation: ["Tell us about your business", "A few short questions, by text or voice. We build the first version of your website from your answers.", "Answer the questions"],
  draft: ["Your website is being built", "The first version is made from your answers.", "Open"],
  review: ["The first version is ready", "Look through the pages and write what to change on any block.", "Look at my website"],
  translation: ["Your pages are approved", "Next come the other languages, then publishing.", "Continue"],
};

async function load<T>(url: string): Promise<T> {
  const response = await fetch(withSite(url), { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}
// Name, phone or e-mail and the rest of an enquiry; field names come from the website's forms.
function person(item: Submission) {
  const entries = Object.entries(item.values).filter(([, value]) => value.trim());
  const take = (test: (key: string, value: string) => boolean) => {
    const index = entries.findIndex(([key, value]) => test(key, value));
    return index < 0 ? "" : entries.splice(index, 1)[0][1];
  };
  const phone = take((key, value) => /phone|tel|mob|телефон|tālr/i.test(key) && /\d{5}/.test(value.replace(/\D/g, "")));
  const email = take((_, value) => /^\S+@\S+\.\S+$/.test(value.trim()));
  const name = take((key) => /name|vārds|имя/i.test(key));
  return { phone, email, name: name || email || phone || "Enquiry", text: entries.map(([, value]) => value).join(" · ") };
}

export function ClientDashboard() {
  const { project } = useProject();
  const siteId = useWorkspace()?.site?.id;
  // undefined while loading, null when there is nothing left to do.
  const [making, setMaking] = useState<{ id: string; step: Step } | null>();
  useEffect(() => {
    let live = true;
    load<{ id: string; siteId: string; step: Step }[]>("/api/builder/onboarding").then(
      (rows) => live && setMaking(rows.find((row) => row.siteId === siteId && row.step !== "live") ?? null),
      () => live && setMaking(null),
    );
    return () => {
      live = false;
    };
  }, [siteId]);
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [enquiries, setEnquiries] = useState<Submission[] | null>(null);
  const [error, setError] = useState("");
  const [days, setDays] = useState<7 | 30>(30);
  useEffect(() => {
    let live = true;
    const failed = (e: unknown) => live && setError(e instanceof Error ? e.message : "Could not load the figures.");
    load<AnalyticsReport>("/api/builder/analytics?days=30").then((data) => live && setReport(data), failed);
    load<Submission[]>("/api/builder/submissions").then((data) => live && setEnquiries(data.filter((i) => !i.flag)), failed);
    return () => {
      live = false;
    };
  }, []);
  const series = report?.series || [];
  const sum = (count: number) => series.slice(-count).reduce((total, day) => total + day.visitors, 0);
  const figures = [
    { label: "Today", value: sum(1) },
    { label: "7 days", value: sum(7) },
    { label: "30 days", value: sum(30) },
  ];
  const sources = report?.sources.slice(0, 5) || [];
  const all = Math.max(1, report?.sources.reduce((total, s) => total + s.value, 0) || 0);
  const fresh = enquiries?.filter((i) => !i.read).length || 0;
  const step = making && nextStep[making.step];
  // No website yet: zeros would only confuse.
  const empty = !!step && !sum(30) && !enquiries?.length;
  if (making === undefined) return null;
  return (
    <div className="space-y-5">
      <h1 className="sr-only">Overview</h1>
      {step && (
        <section className={cn(card, "flex flex-col items-start gap-4 sm:p-7")}>
          <div>
            <h2 className="text-xl font-semibold tracking-[-0.02em]">{step[0]}</h2>
            <p className="mt-1.5 max-w-xl text-base text-neutral-600">{step[1]}</p>
          </div>
          <Button size="lg" className="h-11 px-5" nativeButton={false} render={<Link href={`/dashboard/onboarding/${making.id}`} />}>
            {step[2]} <ArrowRight />
          </Button>
        </section>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {!empty && <>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className={card}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">Website visitors</h2>
              <dl className="mt-4 flex gap-8">
                {figures.map((figure) => (
                  <div key={figure.label} className="flex flex-col-reverse">
                    <dt className="mt-1 text-xs text-neutral-500">{figure.label}</dt>
                    <dd className="text-2xl font-semibold tracking-[-0.03em] tabular-nums">
                      {report ? figure.value.toLocaleString("en-GB") : "–"}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <Segmented
              active={String(days)}
              onSelect={(id) => setDays(id === "7" ? 7 : 30)}
              items={[
                ["7", "7 days"],
                ["30", "30 days"],
              ]}
            />
          </div>
          <div className="mt-4 min-h-[160px]">
            {report && (
              <DayChart
                series={series.slice(-days)}
                metric="visitors"
                metrics={[
                  { key: "visitors", label: "Visitors" },
                  { key: "enquiries", label: "Messages" },
                ]}
                height={160}
              />
            )}
          </div>
        </section>
        <section className={cn(card, "flex flex-col")}>
          <h2 className="text-base font-semibold">Where they come from</h2>
          <ol className="mt-4 flex-1 space-y-3.5">
            {sources.map((source) => (
              <li key={source.key} className="text-sm">
                <span className="flex justify-between gap-3">
                  <span className="truncate">{source.key}</span>
                  <span className="tabular-nums text-neutral-500">{Math.round((source.value / all) * 100)}%</span>
                </span>
                <span className="mt-1.5 block h-1.5 rounded-full bg-neutral-100">
                  <span className="block h-full rounded-full bg-[#2f5bd3]" style={{ width: `${(source.value / all) * 100}%` }} />
                </span>
              </li>
            ))}
            {report && !sources.length && <li className="text-sm text-neutral-500">No visits yet.</li>}
          </ol>
          <Link href="/dashboard/analytics" className="mt-4 flex items-center gap-1 text-sm text-neutral-500 hover:text-black">
            All analytics <ArrowRight className="size-3.5" />
          </Link>
        </section>
      </div>
      <section className={card}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">
            Latest messages
            {fresh > 0 && <span className="ml-2 text-sm font-normal text-[#2f5bd3]">{fresh} new</span>}
          </h2>
          <Link href="/dashboard/submissions" className="flex items-center gap-1 text-sm text-neutral-500 hover:text-black">
            All messages <ArrowRight className="size-3.5" />
          </Link>
        </div>
        {enquiries && !enquiries.length && (
          <p className="py-6 text-sm text-neutral-500">No messages yet. They appear here as soon as someone sends the form.</p>
        )}
        <ul>
          {enquiries?.slice(0, 5).map((item) => {
            const who = person(item);
            return (
              <li
                key={item.id}
                className="-mx-2 grid grid-cols-[8px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-lg px-2 py-2.5 text-sm hover:bg-[#f5f5f5] sm:grid-cols-[8px_180px_160px_minmax(0,1fr)_auto]"
              >
                <span className={cn("size-2 rounded-full", !item.read && "bg-[#2f5bd3]")} />
                <Link href="/dashboard/submissions" className={cn("truncate", !item.read && "font-semibold")}>
                  {who.name}
                </Link>
                <span className="max-sm:order-last max-sm:col-start-2">
                  {who.phone ? (
                    <a href={`tel:${who.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">
                      {who.phone}
                    </a>
                  ) : (
                    <span className="block truncate">{who.email}</span>
                  )}
                </span>
                <span className="truncate text-neutral-500 max-sm:hidden">{who.text}</span>
                <span className="whitespace-nowrap text-xs text-neutral-500">
                  {new Date(item.createdAt).toLocaleString("en-GB", {
                    timeZone: project?.website?.timeZone || "UTC",
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <FinanceCard />
      </>}
    </div>
  );
}

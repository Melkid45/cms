"use client";
import { useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Clock, PenLine } from "lucide-react";
import type { ReactNode } from "react";
import type { PlanKeyword, SeoProgress } from "@/lib/builder/seo/plan-shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SeoGoogle } from "./seo-google";
// The client's page of SEO Pro after the answers: how far the work is, what was done, what is next.
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
const time = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-[20px] bg-white p-6 sm:p-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="mt-4 space-y-4">{children}</ul>
    </section>
  );
}
function Row({ icon, title, text, children }: { icon: "done" | "work" | "next"; title: string; text?: string; children?: ReactNode }) {
  const Icon = icon === "done" ? Check : icon === "work" ? PenLine : Clock;
  return (
    <li className="flex gap-4">
      <span
        className={cn(
          "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full",
          icon === "done" ? "bg-emerald-50 text-emerald-700" : icon === "work" ? "bg-[#e8eefc] text-[#2f5bd3]" : "bg-[#f5f5f5] text-neutral-500",
        )}
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-medium">{title}</p>
        {text && <p className="mt-0.5 text-sm text-neutral-500">{text}</p>}
        {children}
      </div>
    </li>
  );
}

// What exactly was changed on the page; the texts themselves on a click.
function Steps({ steps }: { steps: SeoProgress["done"][number]["steps"] }) {
  const [texts, setTexts] = useState(false);
  return (
    <>
      <ul className="mt-2 space-y-2 text-sm">
        {steps.map((step, index) => (
          <li key={index}>
            <span className="flex items-center gap-2">
              <Check className="size-3.5 shrink-0 text-emerald-600" /> {step.text}
            </span>
            {texts && (
              <div className="mt-1.5 rounded-2xl bg-[#f5f5f5] px-4 py-3 leading-6">
                {step.before && step.before !== step.after && <p className="text-neutral-500">Before: {step.before}</p>}
                <p>
                  {step.before && step.before !== step.after && <span className="text-neutral-500">Now: </span>}
                  {step.after}
                </p>
              </div>
            )}
          </li>
        ))}
      </ul>
      <button type="button" aria-expanded={texts} onClick={() => setTexts(!texts)} className="mt-2 text-sm text-[#2f5bd3] underline-offset-4 hover:underline">
        {texts ? "Hide the texts" : "See the texts"}
      </button>
    </>
  );
}

export function SeoProgressScreen({
  progress,
  agreed,
  approvedAt,
  thanks,
  onChangeAnswers,
  onTeam,
  busy,
  onUpgrade,
  upgradePrice,
}: {
  progress: SeoProgress;
  agreed: PlanKeyword[];
  approvedAt?: string;
  // Right after the last answer.
  thanks: boolean;
  onChangeAnswers?: () => void;
  // Buttons of our team: write or publish a page, change an address.
  onTeam?: (payload: Record<string, unknown>) => void;
  busy: boolean;
  // SEO Basic only: the way to SEO Pro.
  onUpgrade?: () => void;
  upgradePrice: string;
}) {
  const [open, setOpen] = useState(false);
  const [phrases, setPhrases] = useState(false);
  const { done, checking, pages, nextCheck, working } = progress;
  const total = done.length + checking.length + (onUpgrade ? 0 : pages.length);
  const more = done.slice(0, open ? undefined : 3);
  return (
    <div className="space-y-5">
      <section className="rounded-[20px] bg-white p-6 sm:p-10">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{thanks ? "Thank you! From here we work for you" : onUpgrade ? "Your pages are ready for Google" : "We are working on your Google results"}</h1>
        <p className="mt-2 text-base leading-7 text-neutral-600">
          {thanks ? "You do not need to do anything else. Come back to this page any time to see what is done." : "You do not need to do anything. This page always shows how far we are."}
        </p>
        {total > 0 && (<>
        <div className="mt-7 flex items-baseline justify-between gap-4">
          <p className="text-base font-semibold">
            {done.length} of {total} done
          </p>
          {approvedAt && <p className="text-sm text-neutral-500">Started on {day(approvedAt)}</p>}
        </div>
        <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-label="Work done" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done.length}>
          <span className="block h-full rounded-full bg-[#2f5bd3]" style={{ width: `${total ? (done.length / total) * 100 : 0}%` }} />
        </div>
        </>)}
      </section>
      <SeoGoogle />
      {(checking.length > 0 || (!onUpgrade && pages.length > 0) || working) && (
        <Part title="We are working on this now">
          {working && <Row icon="work" title="Writing pages and texts for your website" text="It takes a few minutes. You can close this page." />}
          {checking.length > 0 && (
            <Row
              icon="work"
              title={count(checking.length, "text gets a last check by our team", "texts get a last check by our team")}
              text={[...new Set(checking.map((c) => c.title))].slice(0, 4).join(", ")}
            />
          )}
          {!onUpgrade &&
            pages.map((page) => (
              <Row
                key={page.index}
                icon="work"
                title={`New page: ${page.title}`}
                text={page.draft ? "Written. Our team reads it before it goes live." : "People search for this and your website has no page about it yet."}
              >
                {onTeam && (
                  <>
                    {[...(page.flags ?? []), ...(page.problem && !page.draft ? [page.problem] : [])].map((flag) => (
                      <p key={flag} className="mt-1 text-sm text-amber-700">
                        {flag}
                      </p>
                    ))}
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {page.draft ? (
                        <>
                          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/dashboard/pages/${page.draft}/build`} />}>
                            Read and edit
                          </Button>
                          <Button size="sm" disabled={busy} onClick={() => onTeam({ action: "publish", index: page.index })}>
                            Publish
                          </Button>
                        </>
                      ) : (
                        <Button variant="outline" size="sm" disabled={busy || working} onClick={() => onTeam({ action: "write", index: page.index })}>
                          {busy ? "Writing, about a minute…" : "Write this page"}
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </Row>
            ))}
        </Part>
      )}
      {onTeam && progress.addresses.length > 0 && (
        <Part title="Page addresses (only our team sees this)">
          {progress.addresses.map((a) => (
            <Row key={a.pageId} icon="work" title={a.title} text={`/${a.from} → /${a.to}`}>
              <Button variant="outline" size="sm" className="mt-2" disabled={busy} onClick={() => onTeam({ action: "address", pageId: a.pageId })}>
                Change, the old address will redirect
              </Button>
            </Row>
          ))}
        </Part>
      )}
      {onUpgrade && (
        <section className="rounded-3xl bg-[#e8eefc] p-6 sm:p-8">
          <h2 className="text-lg font-semibold">Go further with SEO Pro</h2>
          <p className="mt-2 text-base leading-7">
            {pages.length > 0
              ? `Your customers also search for things your website has no page about: ${pages.map((p) => p.title).join(", ")}. We write these pages for you.`
              : "We write new pages, questions and answers for the searches of your customers."}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <Button className="h-11 px-6" onClick={onUpgrade}>
              See SEO Pro
            </Button>
            <span className="text-sm text-neutral-600">{upgradePrice}</span>
          </div>
        </section>
      )}
      <Part title="What happens next">
        <Row icon="next" title="Google reads your pages again" text="It does this by itself. It can take from a few days to several weeks." />
        {nextCheck && <Row icon="next" title={`${day(nextCheck)}: the next check of your website`} text="We look at all pages again and prepare improvements." />}
        <Row icon="next" title="You see the result in your visitors">
          <Link href="/dashboard/analytics" className="mt-0.5 inline-block text-sm text-[#2f5bd3] underline-offset-4 hover:underline">
            Open Analytics
          </Link>
        </Row>
      </Part>
      <Part title="Everything we did">
        {more.map((item, index) => (
          <Row key={index} icon="done" title={item.page ? `New page: ${item.title}` : `Page: ${item.title}`} text={time(item.at)}>
            {item.steps.length > 0 && <Steps steps={item.steps} />}
            {item.href && (
              <a href={item.href} target="_blank" rel="noreferrer" className="mt-2 block text-sm text-[#2f5bd3] underline-offset-4 hover:underline">
                Open the page
              </a>
            )}
          </Row>
        ))}
        {done.length > 3 && (
          <li>
            <Button variant="ghost" className="-ml-3 text-neutral-600" onClick={() => setOpen(!open)}>
              {open ? "Show less" : `Show all ${done.length} pages`} <ChevronDown className={cn("transition-transform", open && "rotate-180")} />
            </Button>
          </li>
        )}
        {approvedAt && <Row icon="done" title={`You agreed on ${count(agreed.length, "search", "searches")}`} text={time(approvedAt)} />}
        {progress.analysedAt && <Row icon="done" title={`We read your website and suggested ${count(progress.suggested, "search", "searches")}`} text={time(progress.analysedAt)} />}
      </Part>
      <section className="rounded-[20px] bg-white p-6 sm:p-8">
        <button type="button" aria-expanded={phrases} onClick={() => setPhrases(!phrases)} className="flex w-full items-center justify-between text-left text-base font-semibold">
          {count(agreed.length, "search you agreed on", "searches you agreed on")}
          <ChevronDown className={cn("size-5 text-neutral-500 transition-transform", phrases && "rotate-180")} />
        </button>
        {phrases && (
          <>
            <ul className="mt-4 flex flex-wrap gap-2">
              {agreed.map((k) => (
                <li key={k.id} className="rounded-xl bg-[#f5f5f5] px-3.5 py-2 text-sm">
                  {k.phrase}
                </li>
              ))}
            </ul>
            {onChangeAnswers && (
              <Button variant="ghost" className="mt-4 -ml-3 text-neutral-600" onClick={onChangeAnswers}>
                Change my answers
              </Button>
            )}
          </>
        )}
      </section>
    </div>
  );
}

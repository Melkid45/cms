"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, Clock, Pencil, TriangleAlert } from "lucide-react";
import { LOCALE_NAMES } from "@/lib/builder/i18n";
import { HOURS, MAX_ITEMS, PER_WEEK, planDates, TOPIC_IDS, TOPICS, type AutoItem, type AutoOverview, type AutoPlan, type AutoSettings, type Topic } from "@/lib/builder/social/auto-shared";
import { NETWORKS, type SocialPost } from "@/lib/builder/social/shared";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Alert, Flow } from "../flow";
import { message, send } from "../wallet-balance";
import { AutopostIntro } from "./autopost-intro";
import { nice } from "./composer";
import { Connections } from "./connections";
import { NetworkLogo } from "./network-logo";
// Autoposting like SEO Pro (Vova, 2026-12-23): a few questions → a table of ready posts with
// Yes / No → "thank you" → what went out and what comes next.
const STEPS = ["Your wishes", "Your posts", "Ready"];
const URL = "/api/builder/social/auto";

export function SocialTabs({ at }: { at: "hand" | "auto" }) {
  const tab = (id: "hand" | "auto", href: string, label: string) => (
    <Link
      href={href}
      aria-current={at === id ? "page" : undefined}
      className={cn("rounded-xl px-4 py-2 text-sm font-medium transition-colors", at === id ? "bg-white" : "text-neutral-500 hover:text-black")}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Social posts" className="mb-3 flex gap-1">
      {tab("auto", "/dashboard/social/auto", "Done for you")}
      {tab("hand", "/dashboard/social", "Post it yourself")}
    </nav>
  );
}
function Question({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="text-base font-semibold">{title}</legend>
      <div className="mt-3 flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}
function Option({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn("rounded-2xl px-5 py-3 text-left text-base transition-colors", on ? "bg-[#2f5bd3] text-white" : "bg-[#f5f5f5] hover:bg-neutral-200/70")}
    >
      {children}
    </button>
  );
}

function Wishes({ data, busy, error, onPrepare, onBack }: { data: AutoOverview; busy: boolean; error: string; onPrepare: (settings: AutoSettings) => void; onBack?: () => void }) {
  const saved = data.plan.settings;
  const available = TOPIC_IDS.filter((t) => data.topics[t] > 0);
  const [topics, setTopics] = useState<Topic[]>(() => saved?.topics.filter((t) => available.includes(t)) ?? available.slice(0, 2));
  const [perWeek, setPerWeek] = useState<AutoSettings["perWeek"]>(saved?.perWeek ?? 3);
  const [hour, setHour] = useState<AutoSettings["hour"]>(saved?.hour ?? 10);
  const [locale, setLocale] = useState(saved && data.languages.includes(saved.locale) ? saved.locale : data.languages[0]);
  if (!available.length)
    return <Flow title="Your website needs photos first" why="We make posts from the products, projects and pages of your website. As soon as they have photos, posts can be prepared." />;
  return (
    <Flow steps={STEPS} at={0} title="What should we post for you?" why="Answer once. We prepare the posts for about a month, and nothing goes out without your yes.">
      <div className="space-y-8">
        <Question title="What about?">
          {available.map((t) => (
            <Option key={t} on={topics.includes(t)} onClick={() => setTopics(topics.includes(t) ? topics.filter((x) => x !== t) : [...topics, t])}>
              <span className="block font-medium">{TOPICS[t].name}</span>
              <span className={cn("block text-sm", topics.includes(t) ? "text-white/80" : "text-neutral-500")}>{TOPICS[t].text}</span>
            </Option>
          ))}
        </Question>
        <Question title="How often?">
          {([2, 3, 5] as const).map((n) => (
            <Option key={n} on={perWeek === n} onClick={() => setPerWeek(n)}>
              {PER_WEEK[n]}
            </Option>
          ))}
        </Question>
        <Question title="What time?">
          {([10, 13, 18] as const).map((h) => (
            <Option key={h} on={hour === h} onClick={() => setHour(h)}>
              {HOURS[h]}
            </Option>
          ))}
        </Question>
        {data.languages.length > 1 && (
          <Question title="In which language?">
            {data.languages.map((l) => (
              <Option key={l} on={locale === l} onClick={() => setLocale(l)}>
                {LOCALE_NAMES[l] || l}
              </Option>
            ))}
          </Question>
        )}
      </div>
      <div className="mt-9 flex flex-wrap gap-2">
        <Button className="h-12 px-8 text-base" disabled={busy || !topics.length} onClick={() => onPrepare({ topics, perWeek, hour, locale })}>
          {busy ? "Writing your posts, about half a minute…" : "Prepare my posts"}
        </Button>
        {onBack && (
          <Button variant="ghost" className="h-12 px-4 text-neutral-600" disabled={busy} onClick={onBack}>
            Back
          </Button>
        )}
      </div>
      <Alert text={error} />
    </Flow>
  );
}

function ItemRow({ item, disabled, onAnswer, onEdit }: { item: AutoItem; disabled: boolean; onAnswer: (status: "yes" | "no") => void; onEdit: (text: string) => Promise<boolean> }) {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState(item.text);
  const [busy, setBusy] = useState(false);
  const answer = (status: "yes" | "no", label: string) => (
    <button
      type="button"
      aria-pressed={item.status === status}
      aria-label={`${label}: ${item.title}`}
      disabled={disabled}
      onClick={() => onAnswer(status)}
      className={cn(
        "h-11 w-16 rounded-xl text-sm font-medium transition-colors",
        item.status !== status ? "bg-white hover:bg-neutral-200/70" : status === "yes" ? "bg-[#2f5bd3] text-white" : "bg-neutral-500 text-white",
      )}
    >
      {label}
    </button>
  );
  return (
    <li className="rounded-2xl bg-[#f5f5f5] p-4">
      <div className={cn("flex gap-4", item.status === "no" && "opacity-50")}>
        <img src={item.image} alt="" loading="lazy" className="size-24 shrink-0 rounded-xl bg-white object-cover sm:size-28" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-[#2f5bd3]">{nice(item.at)}</p>
          {!writing && <p className="mt-1.5 text-sm leading-6 break-words whitespace-pre-line">{item.text}</p>}
        </div>
      </div>
      {writing && (
        <form
          className="mt-3 space-y-2"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            if (await onEdit(text.trim())) setWriting(false);
            setBusy(false);
          }}
        >
          <Textarea autoFocus aria-label="Text of the post" rows={6} maxLength={2000} className="bg-white text-base" value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" className="h-10 px-5" disabled={busy || text.trim().length < 3}>
            {busy ? "Saving…" : "Save and say yes"}
          </Button>
        </form>
      )}
      <div className="mt-3 flex items-center justify-end gap-1.5">
        <button
          type="button"
          aria-label={`Change the text: ${item.title}`}
          title="Change the text"
          aria-expanded={writing}
          disabled={disabled}
          onClick={() => {
            setText(item.text);
            setWriting(!writing);
          }}
          className="grid size-10 place-items-center rounded-xl text-neutral-500 hover:bg-white hover:text-black"
        >
          <Pencil className="size-4" />
        </button>
        {answer("no", "No")}
        {answer("yes", "Yes")}
      </div>
    </li>
  );
}

function PostRow({ post, now }: { post: SocialPost; now: number }) {
  const late = post.status === "scheduled" && !!post.scheduledAt && Date.parse(post.scheduledAt) < now;
  const failed = post.status === "failed";
  const out = post.status === "published";
  const at = Object.values(post.results).find((r) => r?.status === "published")?.at;
  const Icon = out ? Check : failed || late ? TriangleAlert : Clock;
  return (
    <li>
      <Link href={`/dashboard/social?post=${post.id}`} className="flex items-center gap-4 rounded-2xl p-2 transition-colors hover:bg-[#f5f5f5]">
        {post.images[0] && <img src={post.images[0]} alt="" loading="lazy" className="size-14 shrink-0 rounded-xl bg-[#f5f5f5] object-cover" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-medium">{post.name}</span>
          <span className="block text-sm text-neutral-500">
            {out ? `Went out${at ? ` ${nice(at)}` : ""}` : failed ? "Did not go out, open to try again" : late ? "Did not go out in time" : post.scheduledAt ? nice(post.scheduledAt) : "No date"}
          </span>
        </span>
        <span className="flex gap-1 max-sm:hidden">
          {post.networks.map((n) => (
            <NetworkLogo key={n} network={n} on={post.results[n]?.status === "published"} className="size-5" />
          ))}
        </span>
        <Icon className={cn("size-5 shrink-0", out ? "text-emerald-600" : failed || late ? "text-amber-600" : "text-neutral-400")} />
      </Link>
    </li>
  );
}
function Report({ data, thanks, onConnections, onMore }: { data: AutoOverview; thanks: boolean; onConnections: (next: AutoOverview["connections"]) => void; onMore?: () => void }) {
  const [now] = useState(() => Date.now());
  const time = (p: SocialPost) => Date.parse(p.scheduledAt || p.updatedAt);
  const out = data.posts.filter((p) => p.status === "published").sort((a, b) => time(b) - time(a));
  const next = data.posts.filter((p) => p.status !== "published").sort((a, b) => time(a) - time(b));
  const ahead = next.filter((p) => p.status === "scheduled" && time(p) > now);
  const connected = data.connections.some((c) => c.connected);
  const open = data.connections.some((c) => c.configured);
  return (
    <div className="space-y-5">
      <section className="rounded-[20px] bg-white p-6 sm:p-10">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{thanks ? "Thank you! Your posts are planned" : ahead.length ? "Your posts are planned" : "Time for new posts"}</h1>
        <p className="mt-2 text-base leading-7 text-neutral-600">
          {!ahead.length ? "There are no posts ahead. Prepare the next ones in a minute." : connected ? `They go out by themselves. The next one: ${nice(ahead[0].scheduledAt!)}.` : open ? "One thing is left: connect your networks, otherwise the posts cannot go out." : "Connecting networks is not open yet, so they do not go out by themselves for now. Open a post to put it up yourself."}
        </p>
        <div className="mt-7 flex justify-between gap-4 text-base">
          <p className="font-semibold">
            {out.length} of {data.posts.length} went out
          </p>
          <p className="text-neutral-500">{ahead.length} ahead</p>
        </div>
        <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-label="Posts that went out" aria-valuemin={0} aria-valuemax={data.posts.length} aria-valuenow={out.length}>
          <span className="block h-full rounded-full bg-[#2f5bd3]" style={{ width: `${data.posts.length ? (out.length / data.posts.length) * 100 : 0}%` }} />
        </div>
        {onMore && (
          <Button variant={ahead.length > 3 ? "outline" : "default"} className="mt-7 h-12 px-6 text-base" onClick={onMore}>
            Prepare more posts
          </Button>
        )}
      </section>
      <section className="rounded-[20px] bg-white p-6 sm:p-8">
        <h2 className="text-lg font-semibold">Where they go</h2>
        <div className="mt-4">
          <Connections from="auto" connections={data.connections} onChange={onConnections} />
        </div>
      </section>
      {next.length > 0 && (
        <section className="rounded-[20px] bg-white p-6 sm:p-8">
          <h2 className="text-lg font-semibold">What comes next</h2>
          <ul className="mt-3 space-y-1">
            {next.map((p) => (
              <PostRow key={p.id} post={p} now={now} />
            ))}
          </ul>
        </section>
      )}
      {out.length > 0 && (
        <section className="rounded-[20px] bg-white p-6 sm:p-8">
          <h2 className="text-lg font-semibold">Already out</h2>
          <ul className="mt-3 space-y-1">
            {out.slice(0, 20).map((p) => (
              <PostRow key={p.id} post={p} now={now} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function Autopilot() {
  const [data, setData] = useState<AutoOverview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [thanks, setThanks] = useState(false);
  const [more, setMore] = useState(false);
  // Answers are shown at once and saved one after another.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const load = () => send<AutoOverview>(URL).then(setData, (e) => setError(message(e)));
  useEffect(() => {
    void load();
  }, []);
  async function run(name: string, payload: Record<string, unknown>) {
    await queue.current;
    setBusy(name);
    setError("");
    try {
      const { plan } = await send<{ plan: AutoPlan }>(URL, payload);
      setData((d) => d && { ...d, plan });
      setBusy("");
      return true;
    } catch (e) {
      setError(message(e));
      setBusy("");
      return false;
    }
  }
  function answer(ids: string[], status: "yes" | "no") {
    setError("");
    setData((d) => d && { ...d, plan: { ...d.plan, items: d.plan.items.map((i) => (ids.includes(i.id) ? { ...i, status } : i)) } });
    queue.current = queue.current.then(() =>
      send(URL, { action: "answer", ids, status }).catch(async (e) => {
        await load();
        setError(message(e));
      }),
    );
  }
  if (!data)
    return (
      <>
        <SocialTabs at="auto" />
        <p role="status" className="mt-4">
          {error || "Loading…"}
        </p>
      </>
    );
  const { plan } = data;
  let screen: ReactNode;
  if (!data.active) return <AutopostIntro />;
  if (data.watching && !data.posts.length)
    screen = <Flow title="Our team is preparing your posts" why="We choose the topics, write the texts and plan the days. You will see everything here. You do not need to do anything." />;
  else if (!data.watching && plan.status === "review") {
    const pending = plan.items.filter((i) => i.status === "pending");
    const yes = plan.items.filter((i) => i.status === "yes");
    const connected = data.connections.filter((c) => c.connected).map((c) => c.network);
    screen = (
      <Flow steps={STEPS} at={1} title="Do you like these posts?" why="Say yes or no, or change the text with the pencil. Only the posts with yes go out.">
        <ul className="space-y-3">
          {plan.items.map((item) => (
            <ItemRow key={item.id} item={item} disabled={!!busy} onAnswer={(status) => answer([item.id], status)} onEdit={(text) => run("edit", { action: "edit", id: item.id, text })} />
          ))}
        </ul>
        {pending.length > 1 && (
          <Button variant="outline" className="mt-4 h-11 bg-[#f5f5f5] px-5" disabled={!!busy} onClick={() => answer(pending.map((i) => i.id), "yes")}>
            Yes to {pending.length === plan.items.length ? "all" : `the other ${pending.length}`}
          </Button>
        )}
        <div className="mt-7 flex flex-wrap items-center gap-2">
          <Button
            className="h-12 px-8 text-base"
            disabled={!!busy || pending.length > 0 || !yes.length}
            onClick={async () => {
              const s = plan.settings!;
              // The dates close up when some posts got a no.
              const last = Math.max(Date.now(), ...data.posts.filter((p) => p.status === "scheduled" && p.scheduledAt).map((p) => Date.parse(p.scheduledAt!)));
              if (await run("start", { action: "start", dates: planDates(s.perWeek, s.hour, yes.length, new Date(last)), networks: connected.length ? connected : [...NETWORKS].slice(0, 2) })) {
                setThanks(true);
                setMore(false);
                await load();
                window.scrollTo(0, 0);
              }
            }}
          >
            {busy === "start" ? "Planning…" : pending.length ? `${pending.length} left to answer` : `Plan ${yes.length === 1 ? "1 post" : `${yes.length} posts`}`}
          </Button>
          <Button variant="ghost" className="h-12 px-4 text-neutral-600" disabled={!!busy} onClick={() => void run("again", { action: "again" }).then((ok) => ok && setMore(true))}>
            Change my wishes
          </Button>
        </div>
        <Alert text={error} />
      </Flow>
    );
  } else if (!data.watching && (plan.status === "none" || more))
    screen = (
      <Wishes
        data={data}
        busy={busy === "prepare"}
        error={error}
        onBack={data.posts.length ? () => setMore(false) : undefined}
        onPrepare={(settings) => {
          const last = Math.max(Date.now(), ...data.posts.filter((p) => p.status === "scheduled" && p.scheduledAt).map((p) => Date.parse(p.scheduledAt!)));
          const count = Math.min(MAX_ITEMS, settings.perWeek * 4);
          void run("prepare", { action: "prepare", ...settings, dates: planDates(settings.perWeek, settings.hour, count, new Date(last)) }).then((ok) => ok && window.scrollTo(0, 0));
        }}
      />
    );
  else screen = <Report data={data} thanks={thanks} onConnections={(connections) => setData({ ...data, connections })} onMore={data.watching ? undefined : () => setMore(true)} />;
  return (
    <>
      <SocialTabs at="auto" />
      {screen}
    </>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Pencil } from "lucide-react";
import { LOCALE_NAMES } from "@/lib/builder/i18n";
import { MIN_KEYWORDS, type PlanKeyword, type SeoPlan, type SeoProgress, type WebsiteCheck } from "@/lib/builder/seo/plan-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/admin/admin-panel";
import { cn } from "@/lib/utils";
import { BuyPack } from "./buy-pack";
import { Alert, Flow } from "./flow";
import { useAccess } from "./access-context";
import { SeoProgressScreen } from "./seo-progress";
import { SeoTabs } from "./seo-texts";
import { euro, PACKS, type PackId, type PackPrices } from "@/lib/builder/packs-shared";
import { Choice } from "./flow";
import { message, send } from "./wallet-balance";
// SEO Pro step by step (Vova, 2026-12-23): check the website → who does it → payment → a table
// of searches with Yes / No → done. Everything else happens on the server.
interface Data {
  level: "pro" | "basic" | null;
  pack: boolean;
  paused: boolean;
  watching: boolean;
  plan: SeoPlan;
  check: WebsiteCheck;
  progress?: SeoProgress;
}
const STEPS = ["Check", "Choose", "Payment", "Your answers", "Ready"];
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function Found({ items, good }: { items: string[]; good?: boolean }) {
  return (
    <ul className="space-y-3 text-base">
      {items.map((text) => (
        <li key={text} className="flex gap-3">
          {good ? <Check className="mt-1 size-4 shrink-0 text-emerald-600" /> : <span className="mx-1 mt-2.5 size-2 shrink-0 rounded-full bg-amber-500" />}
          {text}
        </li>
      ))}
    </ul>
  );
}

// All phrases of one language: Yes / No next to each, a remark when a phrase is almost right.
function Phrase({ item, disabled, onAnswer, onComment }: { item: PlanKeyword; disabled: boolean; onAnswer: (status: "yes" | "no") => void; onComment: (comment: string) => Promise<boolean> }) {
  const [writing, setWriting] = useState(false);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const answer = (status: "yes" | "no", label: string) => (
    <button
      type="button"
      aria-pressed={item.status === status}
      aria-label={`${label}: ${item.phrase}`}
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
    <li className="rounded-2xl bg-[#f5f5f5] px-4 py-3 sm:px-5">
      <div className="flex items-center gap-x-4 gap-y-2.5 max-sm:flex-wrap">
        <div className="min-w-0 flex-1 max-sm:basis-full">
          <p className={cn("text-base font-semibold break-words", item.status === "no" && "text-neutral-400")}>{item.phrase}</p>
          <p className="mt-0.5 text-sm text-neutral-500">{item.why}</p>
          {item.replaced && <p className="mt-0.5 text-sm text-[#2f5bd3]">New suggestion instead of: {item.replaced}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {answer("yes", "Yes")}
          {answer("no", "No")}
          <button
            type="button"
            title="Almost right? Say what to change"
            aria-label={`Change: ${item.phrase}`}
            aria-expanded={writing}
            disabled={disabled}
            onClick={() => setWriting(!writing)}
            className="grid size-10 place-items-center rounded-xl text-neutral-500 hover:bg-white hover:text-black"
          >
            <Pencil className="size-4" />
          </button>
        </div>
      </div>
      {writing && (
        <form
          className="mt-3 flex gap-2 max-sm:flex-wrap"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            const ok = await onComment(comment.trim());
            setBusy(false);
            if (ok) {
              setWriting(false);
              setComment("");
            }
          }}
        >
          <Input
            autoFocus
            aria-label="What should be different"
            placeholder="What should be different?"
            value={comment}
            maxLength={400}
            onChange={(event) => setComment(event.target.value)}
            className="h-10 bg-white text-base"
          />
          <Button type="submit" className="h-10 px-4" disabled={busy || disabled || comment.trim().length < 2}>
            {busy ? "Looking…" : "Suggest another"}
          </Button>
        </form>
      )}
    </li>
  );
}

export function SeoPlanScreen() {
  return (
    <>
      <SeoTabs at="plan" />
      <SeoSteps />
    </>
  );
}
function SeoSteps() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [stage, setStage] = useState<"start" | "checking" | "result" | "choose" | "buy">("start");
  const [wanted, setWanted] = useState<PackId>("seo-pack");
  const [prices, setPrices] = useState<PackPrices | null>(null);
  const [locale, setLocale] = useState("");
  const [thanks, setThanks] = useState(false);
  const { canDesign } = useAccess();
  // Answers are shown at once and saved one after another.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const load = () => send<Data>("/api/builder/seo/plan").then(setData, (e) => setError(message(e)));
  useEffect(() => {
    void load();
    send<PackPrices>("/api/builder/packs").then(setPrices, () => {});
  }, []);
  // Drafts appear one by one while the pages are being written.
  const working = !!data?.progress?.working;
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => void load(), 8000);
    return () => clearInterval(timer);
  }, [working]);
  async function post(name: string, payload: Record<string, unknown>) {
    setBusy(name);
    setError("");
    try {
      const { plan } = await send<{ plan: SeoPlan }>("/api/builder/seo/plan", payload);
      setData((current) => current && { ...current, plan });
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy("");
    }
  }
  function answer(ids: string[], status: "yes" | "no") {
    setError("");
    setData((current) => current && { ...current, plan: { ...current.plan, keywords: current.plan.keywords.map((k) => (ids.includes(k.id) ? { ...k, status } : k)) } });
    queue.current = queue.current.then(() =>
      send("/api/builder/seo/plan", { action: "status", ids, status }).catch(async (e) => {
        await load();
        setError(message(e));
      }),
    );
  }
  async function start() {
    await queue.current;
    setBusy("approve");
    setError("");
    try {
      await send("/api/builder/seo/plan", { action: "approve" });
      setThanks(true);
      await load();
      window.scrollTo(0, 0);
    } catch (e) {
      setError(message(e));
    }
    setBusy("");
  }
  if (!data) return <p role="status">{error || "Loading…"}</p>;
  const { plan, check } = data;

  // SEO Basic → SEO Pro.
  if (data.level === "basic" && stage === "buy")
    return (
      <BuyPack
        packId="seo-pack"
        steps={["Who does it", "Payment", "Ready"]}
        first={0}
        onBack={() => setStage("start")}
        onDone={() => {
          setStage("start");
          void load();
        }}
      />
    );
  if (!data.pack) {
    if (data.paused || stage === "buy")
      return data.paused || wanted === "seo-pack" ? (
        <BuyPack key="pro" packId="seo-pack" steps={STEPS} first={1} onBack={() => setStage("choose")} onDone={() => void load()} />
      ) : (
        <BuyPack key="basic" packId="seo-basic" steps={STEPS} first={1} onBack={() => setStage("choose")} onDone={() => void load()} />
      );
    if (stage === "choose")
      return (
        <Flow steps={STEPS} at={1} title="How much should we do for you?" why="You can start with SEO Basic and move to SEO Pro later.">
          <div className="space-y-3">
            {(["seo-basic", "seo-pack"] as const).map((id) => {
              const price = prices?.prices[id];
              return (
                <Choice
                  key={id}
                  name="level"
                  selected={wanted === id}
                  onSelect={() => setWanted(id)}
                  title={PACKS[id].name}
                  text={id === "seo-basic" ? "We find the searches and rewrite your titles and descriptions" : "Also new pages, addresses, questions and answers, photo descriptions and links, with a report"}
                  value={!price ? "" : id === "seo-basic" ? `${euro(price.setupFee)} once` : `${euro(price.monthly)} a month + setup`}
                />
              );
            })}
          </div>
          <p className="mt-4 text-sm text-neutral-500">
            We cannot promise a place in Google, but it will know when to show you.
          </p>
          <div className="mt-7 flex gap-2">
            <Button className="h-12 px-8 text-base" onClick={() => setStage("buy")}>
              Next
            </Button>
            <Button variant="ghost" className="h-12 px-4 text-neutral-600" onClick={() => setStage("result")}>
              Back
            </Button>
          </div>
        </Flow>
      );
    if (stage === "result")
      return (
        <Flow
          steps={STEPS}
          at={0}
          title={check.improve.length ? "Here is what we found" : "Your website is in good shape"}
          why={`We looked at ${check.pages === 1 ? "1 page" : `${check.pages} pages`} of your website the way Google does.`}
        >
          {check.good.length > 0 && <Found good items={check.good} />}
          <div className={check.good.length ? "mt-3" : ""}>
            <Found items={[...check.improve, "Nobody has chosen yet which Google searches should lead to you"]} />
          </div>
          <p className="mt-7 rounded-2xl bg-[#e8eefc] p-5 text-base leading-7">
            You can change the title and description of every page yourself, for free. Or we find out what your customers search for and do it for you.
          </p>
          <div className="mt-7 flex flex-wrap gap-2">
            <Button className="h-12 px-8 text-base" onClick={() => setStage("choose")}>
              Do it for me
            </Button>
            <Button variant="ghost" className="h-12 px-4 text-neutral-600" nativeButton={false} render={<Link href="/dashboard/seo/texts" />}>
              I will edit it myself
            </Button>
          </div>
        </Flow>
      );
    return (
      <Flow
        steps={STEPS}
        at={0}
        title="Can customers find you in Google?"
        why="People search for what you offer every day, in Google and in ChatGPT. Let us look at how your website is prepared for that. The check is free."
      >
        <Button
          className="h-12 px-8 text-base"
          disabled={stage === "checking"}
          onClick={async () => {
            setStage("checking");
            await Promise.all([load(), pause(900)]);
            setStage("result");
          }}
        >
          {stage === "checking" ? "Checking your pages…" : "Check my website"}
        </Button>
        <Alert text={error} />
      </Flow>
    );
  }

  if (data.watching && plan.status !== "approved")
    return (
      <Flow steps={STEPS} at={3} title="Our team is doing it for you" why="We choose the searches and prepare your pages. You will see here what was done. You do not need to do anything." />
    );

  if (plan.status === "approved" && data.progress) {
    const agreed = plan.keywords.filter((k) => k.status === "yes");
    return (
      <>
        <SeoProgressScreen
          progress={data.progress}
          agreed={agreed}
          approvedAt={plan.approvedAt}
          thanks={thanks}
          onChangeAnswers={data.watching || busy ? undefined : () => void post("open", { action: "status", ids: [agreed[0].id], status: "yes" })}
          onTeam={canDesign && data.level === "pro" ? (payload) => void post("team", payload).then(load) : undefined}
          busy={!!busy}
          onUpgrade={data.level === "basic" ? () => setStage("buy") : undefined}
          upgradePrice={prices ? `${euro(prices.prices["seo-pack"].monthly)} a month + setup` : ""}
        />
        <Alert text={error} />
      </>
    );
  }

  if (plan.status === "none")
    return (
      <Flow
        steps={STEPS}
        at={3}
        title="What do your customers search for?"
        why="We read your website and make a list of searches. You say yes or no to each. It takes a few minutes and you can stop at any time."
      >
        <Button className="h-12 px-8 text-base" disabled={!!busy} onClick={() => void post("analyse", { action: "analyse" })}>
          {busy ? "Reading your website, about a minute…" : "Start"}
        </Button>
        <Alert text={error} />
      </Flow>
    );

  const locales = [...new Set(plan.keywords.map((k) => k.locale))];
  const left = (code: string) => plan.keywords.filter((k) => k.locale === code && k.status === "pending").length;
  const shown = locales.includes(locale) ? locale : (locales.find(left) ?? locales[0]);
  // Stay on this language when its last answer is given.
  const reply = (ids: string[], status: "yes" | "no") => {
    setLocale(shown);
    answer(ids, status);
  };
  const rows = plan.keywords.filter((k) => k.locale === shown);
  const next = locales.find((code) => code !== shown && left(code));
  const yes = plan.keywords.filter((k) => k.status === "yes").length;
  const name = (code: string) => LOCALE_NAMES[code as keyof typeof LOCALE_NAMES] || code;
  return (
    <Flow steps={STEPS} at={3} title="Would your customers type this?" why="Say yes or no to each search. We write your pages for the ones with yes.">
      {locales.length > 1 && (
        <Segmented
          className="mb-4 w-fit max-w-full overflow-x-auto"
          active={shown}
          onSelect={(id) => setLocale(id as typeof shown)}
          items={locales.map((code) => [
            code,
            <>
              {name(code)}
              {left(code) ? <span className="ml-1.5 font-normal text-neutral-500">{left(code)}</span> : <Check className="ml-1.5 size-4" aria-label="Done" />}
            </>,
          ])}
        />
      )}
      <ul className="space-y-2">
        {rows.map((item) => (
          <Phrase
            key={item.id}
            item={item}
            disabled={!!busy}
            onAnswer={(status) => reply([item.id], status)}
            onComment={(comment) => post("comment", { action: "comment", id: item.id, comment })}
          />
        ))}
      </ul>
      <Alert text={error} />
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {left(shown) > 0 ? (
          <>
            <Button
              variant="outline"
              className="h-12 bg-[#f5f5f5] px-6 text-base"
              disabled={!!busy}
              onClick={() => reply(rows.filter((k) => k.status === "pending").map((k) => k.id), "yes")}
            >
              {left(shown) === rows.length ? "Yes to all" : `Yes to the other ${left(shown)}`}
            </Button>
            <span className="ml-2 text-sm text-neutral-500">{left(shown)} without an answer</span>
          </>
        ) : next ? (
          <Button
            className="h-12 px-8 text-base"
            onClick={() => {
              setLocale(next);
              window.scrollTo(0, 0);
            }}
          >
            Next: {name(next)}
          </Button>
        ) : (
          <>
            <Button className="h-12 px-8 text-base" disabled={!!busy || yes < MIN_KEYWORDS} onClick={() => void start()}>
              {busy === "approve" ? "Writing the texts, about a minute…" : "Start the work"}
            </Button>
            {yes < MIN_KEYWORDS && <span className="ml-2 text-sm text-neutral-600">Please say yes to at least {MIN_KEYWORDS} searches.</span>}
          </>
        )}
      </div>
    </Flow>
  );
}

"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Trash2 } from "lucide-react";
import { CHAT_LANGUAGES, MAX_TEXT, type ChatOverview } from "@/lib/builder/chat-shared";
import { useProject } from "@/lib/builder/client";
import { withSite } from "@/lib/builder/site-client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AdminPanel, Segmented } from "./admin-panel";

// Website chat for the team (lib/builder/chat.ts): conversations on the left, one open on the right.
async function request(body?: unknown): Promise<ChatOverview> {
  const response = await fetch(withSite("/api/builder/chat"), {
    cache: "no-store",
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Could not complete this operation.");
  return data as ChatOverview;
}
export const MessageTabs = ({ active }: { active: "chat" | "forms" }) => (
  <Segmented
    active={active}
    items={[
      ["forms", "Forms", "/dashboard/submissions"],
      ["chat", "Chat", "/dashboard/chat"],
    ]}
  />
);
const time = (at: string) => {
  const date = new Date(at);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};
const languageName = (code: string) => CHAT_LANGUAGES[code as keyof typeof CHAT_LANGUAGES] ?? code.toUpperCase();
const LanguageSelect = ({ value, onChange }: { value: string; onChange: (lang: string) => void }) => (
  <select aria-label="Your language" className="h-11 rounded-xl bg-[#f5f5f5]! px-3 text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
    {Object.entries(CHAT_LANGUAGES).map(([code, name]) => (
      <option key={code} value={code}>
        {name}
      </option>
    ))}
  </select>
);

const POINTS = [
  ["Everyone writes in their own language", "A customer writes in Latvian, you read and answer in Russian. The translation works both ways."],
  ["Answer where it suits you", "Here or in Telegram: press Reply on the message, and your answer appears on the website."],
  ["Nothing gets lost", "All conversations stay here. A customer who leaves can give a phone or e-mail."],
];
function Intro({ language, busy, onStart }: { language: string; busy: boolean; onStart: (lang: string) => void }) {
  const [lang, setLang] = useState(language);
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="py-4 lg:px-8 lg:py-10">
        <h2 className="text-3xl font-semibold tracking-tight text-balance">A chat on your website</h2>
        <ul className="mt-7 max-w-xl space-y-5">
          {POINTS.map(([title, text]) => (
            <li key={title} className="flex gap-3.5">
              <Check className="mt-1 size-5 shrink-0 text-[#2f5bd3]" />
              <span>
                <span className="block text-base font-semibold">{title}</span>
                <span className="mt-0.5 block text-base text-neutral-600">{text}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-3 text-sm">
            I read and answer in
            <LanguageSelect value={lang} onChange={setLang} />
          </label>
          <Button className="h-11 px-7 text-base" disabled={busy} onClick={() => onStart(lang)}>
            Turn on the chat
          </Button>
        </div>
      </div>
      <div aria-hidden="true" className="grid place-items-center rounded-2xl bg-[#e8eefc] p-6">
        <div className="w-full max-w-sm space-y-3 text-[15px]">
          <p className="w-fit rounded-2xl bg-[#fff] px-4 py-3">
            Vai varat piegādāt rīt?
            <span className="mt-1 block text-sm text-neutral-500">Можете доставить завтра?</span>
          </p>
          <p className="ml-auto w-fit rounded-2xl bg-[#15171c] px-4 py-3 text-white">
            Да, после 18:00.
            <span className="mt-1 block text-sm text-white/80">Jā, pēc plkst. 18:00.</span>
          </p>
        </div>
      </div>
    </div>
  );
}

export function Chat() {
  const { project } = useProject();
  const [data, setData] = useState<ChatOverview | null>(null);
  const [open, setOpen] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const thread = useRef<HTMLDivElement>(null);
  // An answer to an older request never replaces a newer one.
  const turn = useRef(0);
  const run = useCallback(async (body?: unknown) => {
    const mine = ++turn.current;
    try {
      const next = await request(body);
      if (mine === turn.current) setData(next);
      setError("");
      return true;
    } catch (e) {
      if (body || mine === turn.current) setError(e instanceof Error ? e.message : "Could not load the chat.");
      return false;
    }
  }, []);
  useEffect(() => {
    // A pressed phone notification opens its conversation.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is known only in the browser
    setOpen(new URLSearchParams(window.location.search).get("open") || "");
    void run();
    const timer = window.setInterval(() => document.visibilityState === "visible" && void run(), 4000);
    return () => window.clearInterval(timer);
  }, [run]);
  const current = data?.conversations.find((c) => c.id === open);
  const count = current?.messages.length;
  const unread = current?.unread ?? 0;
  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight });
  }, [open, count]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the open conversation is read
    if (open && unread) void run({ action: "read", id: open });
  }, [open, unread, run]);

  async function act(body: unknown) {
    setBusy(true);
    const ok = await run(body);
    setBusy(false);
    return ok;
  }
  async function reply(event?: FormEvent) {
    event?.preventDefault();
    if (!text.trim() || busy) return;
    if (await act({ action: "reply", id: open, text: text.trim() })) setText("");
  }
  const settings = (on: boolean, lang: string, ai?: boolean) => act({ action: "settings", on, lang, ai, revision: data!.revision });
  const site = project?.languages?.default ?? "en";
  const firstLanguage = data?.lang || (site in CHAT_LANGUAGES ? site : "en");
  return (
    <AdminPanel
      title="Chat"
      toolbar={
        <>
          <MessageTabs active="chat" />
          {data?.on && (
            <div className="ml-auto flex flex-wrap items-center gap-2.5">
              <Button variant="outline" className="h-11" nativeButton={false} render={<Link href="/dashboard/app" />}>
                Answer from your phone
              </Button>
              {!data.telegram && (
                <Button variant="outline" className="h-11" nativeButton={false} render={<Link href="/dashboard/settings/crm" />}>
                  Answer from Telegram
                </Button>
              )}
              <LanguageSelect value={data.lang} onChange={(lang) => void settings(true, lang)} />
              <Button variant="outline" className="h-11" disabled={busy} onClick={() => void settings(false, data.lang)}>
                Turn off
              </Button>
            </div>
          )}
        </>
      }
    >
      {error && (
        <p role="alert" className="mb-4 text-sm text-red-600">
          {error}
        </p>
      )}
      {!data && !error && <p className="text-sm text-neutral-500">Loading…</p>}
      {data && !data.on && <Intro key={firstLanguage} language={firstLanguage} busy={busy} onStart={(lang) => void settings(true, lang)} />}
      {data?.on && data.translation && (
        <label className="mb-4 flex cursor-pointer items-center gap-4 rounded-2xl bg-[#f5f5f5] px-5 py-4">
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">AI answers first</span>
            <span className="mt-0.5 block text-sm text-neutral-600">Products, prices and delivery, only from your website. You get a notification when a person is needed. After your own answer the AI stays silent.</span>
          </span>
          <Switch aria-label="AI answers first" checked={data.ai} disabled={busy} onCheckedChange={(ai) => void settings(true, data.lang, ai)} />
        </label>
      )}
      {data?.on && !data.conversations.length && (
        <p className="grid min-h-72 place-items-center rounded-2xl bg-[#f5f5f5] p-8 text-center text-sm text-neutral-500">The chat is on your website. Messages from customers appear here.</p>
      )}
      {data?.on && data.conversations.length > 0 && (
        <div className="grid gap-4 lg:h-[calc(100dvh-260px)] lg:min-h-96 lg:grid-cols-[320px_minmax(0,1fr)]">
          <ul className={cn("space-y-1 overflow-y-auto", current && "max-lg:hidden")}>
            {data.conversations.map((c) => {
              const last = c.messages.at(-1);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-pressed={c.id === open}
                    onClick={() => {
                      setOpen(c.id);
                      setText("");
                    }}
                    className={cn("w-full rounded-xl px-4 py-3 text-left transition-colors", c.id === open ? "bg-[#e8eefc]" : "hover:bg-[#f5f5f5]")}
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      {c.unread > 0 && <span className="size-2 shrink-0 rounded-full bg-[#2f5bd3]" />}
                      <span className="min-w-0 flex-1 truncate">{c.contact || `Visitor, ${languageName(c.lang)}`}</span>
                      <span className="text-xs font-normal text-neutral-500">{time(c.updatedAt)}</span>
                    </span>
                    <span className="mt-1 block truncate text-sm text-neutral-600">{last && (last.from === "visitor" ? (last.translated ?? last.text) : `${last.via === "ai" ? "AI" : "You"}: ${last.text}`)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <section className={cn("flex min-h-0 flex-col rounded-2xl bg-[#f5f5f5]", !current && "max-lg:hidden")}>
            {!current ? (
              <p className="m-auto p-8 text-sm text-neutral-500">Choose a conversation.</p>
            ) : (
              <>
                <div className="flex items-center gap-3 px-5 py-4">
                  <button type="button" aria-label="Back" className="grid size-9 place-items-center rounded-lg hover:bg-white lg:hidden" onClick={() => setOpen("")}>
                    <ArrowLeft className="size-4" />
                  </button>
                  <p className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold">{current.contact || "Visitor"}</span>
                    <span className="block truncate text-sm text-neutral-500">
                      {languageName(current.lang)}
                      {current.page && ` · ${current.page}`}
                    </span>
                  </p>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete the conversation"
                    title="Delete the conversation"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Delete this conversation? It cannot be restored.")) void act({ action: "delete", id: current.id }).then((ok) => ok && setOpen(""));
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <div ref={thread} className="flex min-h-64 flex-1 flex-col gap-2.5 overflow-y-auto px-5 pb-4">
                  {current.messages.map((m) => (
                    <div key={m.id} className={cn("max-w-[80%] rounded-2xl px-4 py-2.5 text-[15px] wrap-anywhere whitespace-pre-wrap", m.from === "team" ? "self-end bg-[#15171c] text-white" : "self-start bg-[#fff]")}>
                      {m.from === "visitor" ? (m.translated ?? m.text) : m.text}
                      {m.translated && <span className={cn("mt-1 block text-sm", m.from === "team" ? "text-white/80" : "text-neutral-500")}>{m.from === "visitor" ? m.text : m.translated}</span>}
                      <span className={cn("mt-1 block text-xs", m.from === "team" ? "text-white/80" : "text-neutral-500")}>
                        {time(m.at)}
                        {m.via === "telegram" && " · from Telegram"}
                        {m.via === "ai" && " · AI"}
                      </span>
                    </div>
                  ))}
                </div>
                <form className="flex items-end gap-2.5 p-4 pt-0" onSubmit={reply}>
                  <textarea
                    rows={2}
                    aria-label="Your answer"
                    placeholder={data.translation && current.lang !== data.lang ? `Write in ${languageName(data.lang)}, the customer reads it in ${languageName(current.lang)}` : "Your answer"}
                    maxLength={MAX_TEXT}
                    className="min-w-0 flex-1 resize-none rounded-xl bg-white px-4 py-3 text-base outline-none focus:shadow-[0_0_0_2px_#2f5bd3]"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void reply();
                      }
                    }}
                  />
                  <Button type="submit" className="h-12 px-6 text-base" disabled={busy || !text.trim()}>
                    {busy ? "Sending…" : "Send"}
                  </Button>
                </form>
              </>
            )}
          </section>
        </div>
      )}
    </AdminPanel>
  );
}

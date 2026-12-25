"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowLeft, Check, ImagePlus, Search, Sparkles } from "lucide-react";
import { withSite } from "@/lib/builder/site-client";
import { uploadMedia } from "@/lib/builder/client";
import {
  NETWORK_LINKS,
  NETWORK_NAMES,
  NETWORKS,
  trackedLink,
  words,
  type ConnectionStatus,
  type Network,
  type SocialPost,
  type SourceOption,
} from "@/lib/builder/social/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { api } from "../orders/shared";
import { Alert, Flow } from "../flow";
import { Connections } from "./connections";
import { NetworkLogo } from "./network-logo";
import type { SocialInfo } from "./social-posts";
// Posting like on Facebook (Vova, 2026-12-23): a photo, a ready text, "Publish" or "Later".
// Cropping, tracked links and captions per network happen behind it; the full editor
// (post-editor.tsx) stays for the team.
const patch = (body: object) => api<SocialPost>(withSite("/api/builder/social"), { method: "PATCH", body: JSON.stringify(body) });
const failure = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");
const own = (file: File) => file.type.startsWith("image/");

export function NewPost({
  sources,
  language,
  onCreated,
  onBack,
}: {
  sources: SourceOption[];
  language: string;
  onCreated: (post: SocialPost) => void;
  onBack: () => void;
}) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const local = sources.filter((s) => s.locale === language);
  const all = local.length ? local : sources;
  // Products and works; plain pages (delivery, contacts) only when there is nothing else.
  const goods = all.filter((s) => s.source.kind === "item" || s.goods);
  const base = goods.length ? goods : all;
  const list = base.filter((s) => s.fields.title.toLowerCase().includes(query.trim().toLowerCase()));
  async function create(key: string, make: () => Promise<SocialPost>) {
    setBusy(key);
    setError("");
    try {
      onCreated(await make());
    } catch (e) {
      setError(failure(e));
      setBusy("");
    }
  }
  const post = (body: object) => api<SocialPost>(withSite("/api/builder/social"), { method: "POST", body: JSON.stringify(body) });
  return (
    <Flow title="What do you want to show?" why="Take your own photo or choose something from your website. The text is written for you.">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        aria-label="Your own photo"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (!own(file)) {
            setError("Please choose a photo.");
            return;
          }
          void create("own", async () => {
            const { url } = await uploadMedia(file);
            const created = await post({});
            return patch({ id: created.id, images: [url] });
          });
        }}
      />
      {base.length > 11 && (
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-neutral-400" />
          <Input aria-label="Search" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} className="h-12 pl-11 text-base" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          disabled={!!busy}
          onClick={() => input.current?.click()}
          className="grid aspect-square place-content-center justify-items-center gap-2 rounded-2xl bg-[#e8eefc] text-sm font-medium text-[#2f5bd3] hover:bg-[#dde6fb]"
        >
          <ImagePlus className="size-7" />
          {busy === "own" ? "Uploading…" : "My own photo"}
        </button>
        {list.slice(0, 47).map((s) => (
          <button key={s.key} type="button" disabled={!!busy} onClick={() => void create(s.key, () => post({ sourceKey: s.key }))} className="group min-w-0 text-left">
            <span className="block aspect-square overflow-hidden rounded-2xl bg-[#f5f5f5]">
              {s.image && <img src={s.image} alt="" loading="lazy" className="size-full object-cover" />}
            </span>
            <span className="mt-2 block truncate text-sm">{busy === s.key ? "One moment…" : s.fields.title}</span>
          </button>
        ))}
      </div>
      {!list.length && query && <p className="mt-6 text-sm text-neutral-500">Nothing found.</p>}
      <Alert text={error} />
      <Button variant="ghost" className="mt-6 -ml-3 text-neutral-500" onClick={onBack}>
        <ArrowLeft /> Back
      </Button>
    </Flow>
  );
}

function readyText(post: SocialPost) {
  const f = post.fields[post.sourceLocale] ?? Object.values(post.fields)[0];
  if (!f) return "";
  const about = f.description.trim();
  return [
    f.title.trim(),
    about.length > 400 ? `${about.slice(0, 399).trimEnd()}…` : about,
    f.price.trim() && !about.includes(f.price.trim()) && `${words(post.sourceLocale).price}: ${f.price.trim()}`,
    f.title.trim() && post.hashtags,
  ]
    .filter(Boolean)
    .join("\n\n");
}
const pad = (n: number) => String(n).padStart(2, "0");
const local = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const at = (days: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
};
export const nice = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export function Composer({
  post,
  info,
  brand,
  onChange,
  onConnections,
  onClose,
  onDelete,
  onFull,
}: {
  post: SocialPost;
  info: SocialInfo;
  brand: string;
  onChange: (post: SocialPost) => void;
  onConnections: (next: ConnectionStatus[]) => void;
  onClose: () => void;
  onDelete: () => void;
  // The team's full editor.
  onFull?: () => void;
}) {
  const [text, setText] = useState(() => post.captions.instagram ?? readyText(post));
  const [image, setImage] = useState(post.images[0] || "");
  const anyConnected = info.connections.some((c) => c.connected);
  const [networks, setNetworks] = useState<Network[]>(() =>
    anyConnected ? post.networks.filter((n) => info.connections.some((c) => c.network === n && c.connected)) : post.networks,
  );
  const [step, setStep] = useState<"write" | "later" | "plan" | "connect" | "hand" | "done">("write");
  const [when, setWhen] = useState(() => local(post.scheduledAt ? new Date(post.scheduledAt) : at(1, 10)));
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const pictures = [...new Set([...post.images, ...info.sourceImages(post)])].slice(0, 8);
  const main = post.fields[post.sourceLocale] ?? Object.values(post.fields)[0];

  function save() {
    const trimmed = text.trim();
    const link = main?.link && !trimmed.includes(main.link) ? `\n\n${trackedLink(main.link, "facebook")}` : "";
    return patch({
      id: post.id,
      networks,
      images: image ? [image, ...post.images.filter((url) => url !== image)] : post.images,
      captions: { instagram: trimmed.slice(0, 2200), tiktok: trimmed.slice(0, 2200), facebook: trimmed + link },
      // Own posts are named by their first line.
      ...(post.source.kind === "free" && trimmed
        ? {
            name: trimmed.split("\n")[0].slice(0, 80),
            fields: { ...post.fields, [post.sourceLocale]: { title: trimmed.split("\n")[0].slice(0, 120), description: trimmed.slice(0, 2200), price: "", link: main?.link ?? "" } },
          }
        : {}),
    });
  }
  async function run(name: string, task: () => Promise<void>) {
    setBusy(name);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(failure(e));
    }
    setBusy("");
  }
  const render = () => api<SocialPost>(withSite("/api/builder/social/render"), { method: "POST", body: JSON.stringify({ id: post.id }) });
  // What is missing before a post can go out by itself.
  const blocked = () => (!info.autopost ? "plan" : !anyConnected ? "connect" : "");
  const publish = () =>
    run("publish", async () => {
      onChange(await save());
      const stop = blocked();
      if (stop) return setStep(stop);
      await render();
      let last: SocialPost | undefined;
      for (const network of networks) last = await patch({ action: "publish", id: post.id, network });
      if (last) onChange(last);
      setStep("done");
    });
  const schedule = () =>
    run("later", async () => {
      const date = new Date(when);
      if (!(date.getTime() > Date.now() + 60_000)) throw new Error("Choose a time in the future.");
      await save();
      await render();
      onChange(await patch({ action: "schedule", id: post.id, at: date.toISOString() }));
      setStep("done");
    });
  const byHand = () =>
    run("hand", async () => {
      await save();
      onChange(await render());
      setStep("hand");
    });
  const back = (to: typeof step) => (
    <Button variant="ghost" className="h-12 px-4 text-neutral-600" onClick={() => setStep(to)}>
      <ArrowLeft /> Back
    </Button>
  );
  const hand = (
    <Button variant="outline" className="h-12 bg-[#f5f5f5] px-6 text-base" disabled={!!busy} onClick={() => void byHand()}>
      {busy === "hand" ? "Preparing…" : "Post it myself"}
    </Button>
  );

  if (step === "done") {
    const scheduled = post.status === "scheduled" && post.scheduledAt;
    const failed = networks.filter((n) => post.results[n]?.status === "failed");
    return (
      <Flow
        title={scheduled ? "Your post is planned" : failed.length === networks.length && failed.length ? "The post did not go out" : "Your post is out"}
        why={scheduled ? `It goes out by itself on ${nice(post.scheduledAt!)}.` : undefined}
      >
        {!scheduled && (
          <ul className="mb-6 space-y-3">
            {networks.map((n) => {
              const result = post.results[n];
              return (
                <li key={n} className="flex items-center gap-3 text-sm">
                  <NetworkLogo network={n} on={result?.status === "published"} />
                  {result?.status === "failed" ? (
                    <span className="text-red-600">{result.error}</span>
                  ) : result?.url ? (
                    <a className="underline underline-offset-4" href={result.url} target="_blank" rel="noreferrer">
                      Open on {NETWORK_NAMES[n]}
                    </a>
                  ) : (
                    NETWORK_NAMES[n]
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <Button className="h-12 px-8 text-base" onClick={onClose}>
          Done
        </Button>
      </Flow>
    );
  }
  if (step === "plan")
    return (
      <Flow title="Let your posts go out by themselves" why="With Autoposting you press one button and the post appears in all your networks, now or at the time you choose. Your post is saved.">
        <div className="flex flex-wrap gap-2">
          <Button className="h-12 px-8 text-base" nativeButton={false} render={<Link href="/dashboard/plans/autopost" />}>
            See Autoposting
          </Button>
          {hand}
          {back("write")}
        </div>
        <Alert text={error} />
      </Flow>
    );
  if (step === "connect")
    return (
      <Flow title="Where should the post go?" why="Connect your network once. A window of the network opens, you allow it, and you are back here. Your post is saved.">
        <Connections connections={info.connections} onChange={onConnections} />
        <div className="mt-7 flex flex-wrap gap-2">
          {anyConnected && (
            <Button className="h-12 px-8 text-base" onClick={() => setStep("write")}>
              Next
            </Button>
          )}
          {hand}
          {back("write")}
        </div>
        <Alert text={error} />
      </Flow>
    );
  if (step === "hand") {
    const picture = post.renders.find((r) => r.format === "portrait")?.url || image;
    return (
      <Flow title="Post it yourself" why="The photo is already cut to the right size. Save it, copy the text and open your network.">
        <div className="flex gap-5 max-sm:flex-col">
          {picture && <img src={picture} alt="" className="w-44 self-start rounded-2xl bg-[#f5f5f5]" />}
          <div className="grid flex-1 content-start gap-2.5">
            <Button variant="outline" className="h-12 bg-[#f5f5f5] text-base" nativeButton={false} render={<a href={picture} download="post.jpg" />}>
              Save the photo
            </Button>
            <Button
              variant="outline"
              className="h-12 bg-[#f5f5f5] text-base"
              onClick={() =>
                navigator.clipboard.writeText(text.trim()).then(
                  () => setCopied(true),
                  () => setError("The browser does not allow copying. Go back, select the text and copy it."),
                )
              }
            >
              {copied ? "Text copied" : "Copy the text"}
            </Button>
            <div className="mt-2 flex gap-3">
              {NETWORKS.map((n) => (
                <a key={n} href={NETWORK_LINKS[n]} target="_blank" rel="noreferrer" aria-label={`Open ${NETWORK_NAMES[n]}`}>
                  <NetworkLogo network={n} className="size-11" />
                </a>
              ))}
            </div>
          </div>
        </div>
        <Alert text={error} />
        <div className="mt-7 flex flex-wrap gap-2">
          <Button
            className="h-12 px-8 text-base"
            disabled={!!busy}
            onClick={() =>
              void run("mark", async () => {
                onChange(await patch({ action: "mark-published", id: post.id, network: networks[0] ?? "instagram", url: "" }));
                onClose();
              })
            }
          >
            I posted it
          </Button>
          {back("write")}
        </div>
      </Flow>
    );
  }
  if (step === "later")
    return (
      <Flow title="When should it go out?" why="You do not need to be online. The post appears by itself.">
        <div className="grid gap-2.5 sm:grid-cols-3">
          {(
            [
              ["Tomorrow morning", at(1, 10)],
              ["Tomorrow evening", at(1, 18)],
              ["In a week", at(7, 10)],
            ] as const
          ).map(([label, date]) => (
            <button
              key={label}
              type="button"
              aria-pressed={when === local(date)}
              onClick={() => setWhen(local(date))}
              className={cn("rounded-2xl p-4 text-left text-base font-semibold", when === local(date) ? "bg-[#2f5bd3] text-white" : "bg-[#f5f5f5] hover:bg-neutral-200/70")}
            >
              {label}
              <span className={cn("block text-sm font-normal", when === local(date) ? "text-white/80" : "text-neutral-500")}>
                {pad(date.getHours())}:00
              </span>
            </button>
          ))}
        </div>
        <label className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-[#f5f5f5] py-2 pr-2 pl-5 text-sm">
          <span className="flex-1">Another time</span>
          <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="h-10 w-56 bg-white text-base" />
        </label>
        <div className="mt-7 flex gap-2">
          <Button className="h-12 px-8 text-base" disabled={!!busy || !when} onClick={() => void schedule()}>
            {busy ? "One moment…" : "Plan the post"}
          </Button>
          {back("write")}
        </div>
        <Alert text={error} />
      </Flow>
    );
  return (
    <div className="w-full">
      <div className="mb-4 flex items-center gap-2">
        <Button
          variant="ghost"
          className="-ml-3 text-neutral-600"
          disabled={!!busy}
          onClick={() =>
            void run("close", async () => {
              onChange(await save());
              onClose();
            })
          }
        >
          <ArrowLeft /> Posts
        </Button>
        {onFull && (
          <Button
            variant="ghost"
            className="ml-auto text-neutral-500"
            disabled={!!busy}
            onClick={() =>
              void run("full", async () => {
                onChange(await save());
                onFull();
              })
            }
          >
            Full editor
          </Button>
        )}
      </div>
      <h1 className="sr-only">New post</h1>
      <section className="overflow-clip rounded-[20px] bg-white">
        <div className="p-6 pb-4 sm:p-8 sm:pb-5">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-black text-base font-semibold text-white">{brand.slice(0, 1).toUpperCase()}</span>
            <span className="text-base font-semibold">{brand}</span>
            {info.ai.enabled && (
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto text-[#2f5bd3]"
                disabled={!!busy || text.trim().length < 3}
                onClick={() =>
                  void run("ai", async () => {
                    onChange(await save());
                    const { caption } = await api<{ caption: string }>(withSite("/api/builder/social/caption"), {
                      method: "POST",
                      body: JSON.stringify({ id: post.id, network: "instagram" }),
                    });
                    setText(caption);
                  })
                }
              >
                <Sparkles /> {busy === "ai" ? "Writing…" : "Write it better"}
              </Button>
            )}
          </div>
          <textarea
            aria-label="Text of the post"
            placeholder="Say something about this photo…"
            value={text}
            maxLength={2200}
            onChange={(e) => setText(e.target.value)}
            className="mt-4 field-sizing-content max-h-96 min-h-28 w-full resize-none bg-transparent text-base leading-7 outline-none placeholder:text-neutral-400"
          />
        </div>
        {image && <img src={image} alt="" className="max-h-[420px] w-full object-contain" />}
        {pictures.length > 1 && (
          <div className="flex gap-2 overflow-x-auto px-6 pt-4 sm:px-8">
            {pictures.map((url) => (
              <button key={url} type="button" aria-label="Use this photo" aria-pressed={url === image} onClick={() => setImage(url)} className="shrink-0">
                <img src={url} alt="" loading="lazy" className={cn("size-14 rounded-xl bg-[#f5f5f5] object-cover", url !== image && "opacity-50")} />
              </button>
            ))}
          </div>
        )}
        <div className="sticky bottom-0 flex flex-wrap max-lg:bottom-16 items-center gap-3 bg-white p-6 sm:px-8 sm:py-5">
          <div className="mr-auto flex gap-2.5 max-sm:w-full">
            {NETWORKS.map((n) => {
              const on = networks.includes(n);
              const usable = !anyConnected || info.connections.some((c) => c.network === n && c.connected);
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={on}
                  aria-label={NETWORK_NAMES[n]}
                  title={usable ? NETWORK_NAMES[n] : `${NETWORK_NAMES[n]} is not connected`}
                  className="relative"
                  onClick={() => (usable ? setNetworks(on ? networks.filter((x) => x !== n) : [...networks, n]) : setStep("connect"))}
                >
                  <NetworkLogo network={n} on={on} className="size-11" />
                  {on && (
                    <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-[#2f5bd3] text-white ring-2 ring-white">
                      <Check className="size-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <Button
            variant="outline"
            className="h-12 bg-[#f5f5f5] px-6 text-base max-sm:flex-1"
            disabled={!!busy || !networks.length || !image}
            onClick={() =>
              void run("save", async () => {
                onChange(await save());
                setStep(blocked() || "later");
              })
            }
          >
            Later
          </Button>
          <Button className="h-12 px-8 text-base max-sm:flex-1" disabled={!!busy || !networks.length || !image} onClick={() => void publish()}>
            {busy === "publish" ? "Publishing…" : "Publish"}
          </Button>
        </div>
      </section>
      <Alert text={error} />
      {post.status === "scheduled" && post.scheduledAt && (
        <p className="mt-4 text-sm text-neutral-600">
          Goes out on {nice(post.scheduledAt)}.{" "}
          <button
            type="button"
            className="underline underline-offset-4"
            disabled={!!busy}
            onClick={() => void run("cancel", async () => onChange(await patch({ action: "schedule", id: post.id, at: null })))}
          >
            Do not send it
          </button>
        </p>
      )}
      <Button
        variant="ghost"
        className="mt-3 -ml-3 text-neutral-500"
        disabled={!!busy}
        onClick={() => {
          if (confirm("Delete this post?"))
            void run("delete", async () => {
              await patch({ action: "delete", id: post.id });
              onDelete();
            });
        }}
      >
        Delete post
      </Button>
    </div>
  );
}

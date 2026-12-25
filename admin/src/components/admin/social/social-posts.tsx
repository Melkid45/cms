"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { withSite } from "@/lib/builder/site-client";
import { useProject } from "@/lib/builder/client";
import type { ConnectionStatus, PostStatus, SocialPost, SourceOption } from "@/lib/builder/social/shared";
import { Button } from "@/components/ui/button";
import { api } from "../orders/shared";
import { useAccess } from "../access-context";
import { Composer, NewPost, nice } from "./composer";
import { Connections } from "./connections";
import { SocialTabs } from "./autopilot";
import { AutopostIntro } from "./autopost-intro";
import { NetworkLogo } from "./network-logo";
import { PostEditor } from "./post-editor";

export const statusLabel: Record<PostStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Published",
  failed: "Failed",
};
interface Overview {
  autopost: boolean;
  posts: SocialPost[];
  sources: SourceOption[];
  connections: ConnectionStatus[];
  languages: string[];
  defaultLanguage: string;
  brand: string;
  ai: { enabled: boolean; model: string; spent: number; cap: number };
}
export interface SocialInfo {
  // Scheduling and automatic publishing (clients: Autoposting package).
  autopost: boolean;
  languages: string[];
  connections: ConnectionStatus[];
  ai: Overview["ai"];
  sourceImages: (post: SocialPost) => string[];
}
const state = (post: SocialPost) =>
  post.status === "scheduled" && post.scheduledAt
    ? `Goes out ${nice(post.scheduledAt)}`
    : post.status === "published"
      ? "Published"
      : post.status === "failed"
        ? "Did not go out, open to try again"
        : "Not published yet";

// Everybody writes posts in the simple composer; the team can open the full editor from it.
export function SocialPosts() {
  const { canDesign } = useAccess();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  // A post id, or "new" while choosing a photo.
  const [open, setOpen] = useState("");
  const [full, setFull] = useState(false);
  const { project } = useProject();
  useEffect(() => {
    let active = true;
    api<Overview>(withSite("/api/builder/social"))
      .then((d) => {
        if (!active) return;
        setData(d);
        const id = new URLSearchParams(location.search).get("post");
        if (id && d.posts.some((p) => p.id === id)) setOpen(id);
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, []);
  // Keeps ?post= in the address so a reload reopens the same post.
  function show(id: string) {
    setOpen(id);
    setFull(false);
    window.scrollTo(0, 0);
    const url = new URL(location.href);
    if (id && id !== "new") url.searchParams.set("post", id);
    else url.searchParams.delete("post");
    history.replaceState(history.state, "", url);
  }
  const info = useMemo<SocialInfo | null>(
    () =>
      data && {
        autopost: data.autopost,
        languages: data.languages,
        connections: data.connections,
        ai: data.ai,
        sourceImages: (post) =>
          data.sources.find(
            (s) =>
              s.source.kind === post.source.kind &&
              s.source.pageId === post.source.pageId &&
              s.source.itemId === post.source.itemId,
          )?.images ?? [],
      },
    [data],
  );
  const libraryImages = useMemo(
    () =>
      (project?.media ?? [])
        .filter((m) => !m.name.startsWith("social-") && m.mime !== "image/svg+xml")
        .map((m) => ({ url: m.url, name: m.name })),
    [project],
  );
  if (!data || !info) return <p role="status">{error || "Loading…"}</p>;
  // A client without the package: what this section is for, nothing else.
  if (!data.autopost) return <AutopostIntro />;
  const replace = (post: SocialPost) =>
    setData((d) =>
      d && {
        ...d,
        posts: d.posts.some((p) => p.id === post.id) ? d.posts.map((p) => (p.id === post.id ? post : p)) : [post, ...d.posts],
      },
    );
  const removed = (id: string) => {
    setData((d) => d && { ...d, posts: d.posts.filter((p) => p.id !== id) });
    show("");
  };
  const connect = (connections: ConnectionStatus[]) => setData((d) => d && { ...d, connections });
  const current = data.posts.find((p) => p.id === open);

  if (current && full && canDesign)
    return (
      <PostEditor
        key={current.id}
        post={current}
        info={info}
        libraryImages={libraryImages}
        onChange={replace}
        onClose={() => {
          show("");
          // Duplicates are created from the editor: refresh the list.
          api<Overview>(withSite("/api/builder/social")).then(setData).catch(() => {});
        }}
        onDeleted={removed}
      />
    );
  if (current)
    return (
      <Composer
        key={current.id}
        post={current}
        info={info}
        brand={data.brand}
        onChange={replace}
        onConnections={connect}
        onClose={() => show("")}
        onDelete={() => removed(current.id)}
        onFull={canDesign ? () => setFull(true) : undefined}
      />
    );
  if (open === "new")
    return (
      <NewPost
        sources={data.sources}
        language={data.defaultLanguage}
        onBack={() => show("")}
        onCreated={(post) => {
          replace(post);
          show(post.id);
        }}
      />
    );
  return (
    <>
    <SocialTabs at="hand" />
    <div className="space-y-5">
      <section className="rounded-[20px] bg-white p-6 sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Share something new</h1>
            <p className="mt-2 text-base text-neutral-600">
              Choose a photo, the text is ready. One post for all your networks.
            </p>
          </div>
          <Button className="h-12 px-6 text-base" onClick={() => show("new")}>
            <Plus /> New post
          </Button>
        </div>
        <div className="mt-8">
          <Connections connections={data.connections} onChange={connect} />
        </div>
      </section>
      {data.posts.length > 0 && (
        <section className="rounded-[20px] bg-white p-6 sm:p-10">
          <h2 className="text-lg font-semibold">Your posts</h2>
          <div className="mt-5 grid gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {data.posts.map((post) => {
              const thumb = post.renders.find((r) => r.format === "square")?.url || post.images[0];
              return (
                <button key={post.id} type="button" onClick={() => show(post.id)} className="min-w-0 text-left">
                  <span className="block aspect-[4/3] overflow-hidden rounded-2xl bg-[#f5f5f5]">
                    {thumb && <img src={thumb} alt="" loading="lazy" className="size-full object-cover" />}
                  </span>
                  <span className="mt-3 flex items-center gap-1.5">
                    {post.networks.map((n) => (
                      <NetworkLogo key={n} network={n} on={post.status === "published" ? post.results[n]?.status === "published" : data.connections.some((c) => c.network === n && c.connected)} className="size-5" />
                    ))}
                    <span className="ml-1 min-w-0 truncate text-sm font-medium">{post.name}</span>
                  </span>
                  <span className="mt-1 block text-sm text-neutral-500">{state(post)}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
    </>
  );
}

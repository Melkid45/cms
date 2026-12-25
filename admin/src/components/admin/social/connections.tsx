"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { withSite } from "@/lib/builder/site-client";
import { NETWORK_NAMES, type ConnectionStatus } from "@/lib/builder/social/shared";
import { Button } from "@/components/ui/button";
import { api } from "../orders/shared";
import { NetworkLogo } from "./network-logo";
// The client's networks: logo, name, one "Connect" button. It opens the network's own sign-in and
// comes back connected; keys and settings stay with the team.
export function Connections({ connections, onChange, from = "posts" }: { from?: "posts" | "auto" | "settings"; connections: ConnectionStatus[]; onChange: (next: ConnectionStatus[]) => void }) {
  const [note, setNote] = useState("");
  const [pages, setPages] = useState<{ id: string; name: string; instagram?: string }[]>([]);
  useEffect(() => {
    // Back from the network (?result=): several Facebook Pages → one question, which one.
    const result = new URLSearchParams(location.search).get("result");
    if (!result) return;
    const url = new URL(location.href);
    url.searchParams.delete("result");
    history.replaceState(history.state, "", url);
    if (result !== "connected") {
      queueMicrotask(() => setNote(result));
      return;
    }
    api<{ meta: { pageId?: string; pages: typeof pages } }>(withSite("/api/builder/social/accounts"))
      .then(({ meta }) => {
        if (!meta.pageId && meta.pages.length > 1) setPages(meta.pages);
      })
      .catch(() => {});
  }, []);
  async function choose(pageId: string) {
    try {
      const { statuses } = await api<{ statuses: ConnectionStatus[] }>(withSite("/api/builder/social/accounts"), {
        method: "PATCH",
        body: JSON.stringify({ pageId, instagram: true }),
      });
      onChange(statuses);
      setPages([]);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not save. Please try again.");
    }
  }
  if (pages.length)
    return (
      <div>
        <p className="text-base font-semibold">Which page is yours?</p>
        <div className="mt-3 grid gap-2">
          {pages.map((page) => (
            <Button key={page.id} variant="outline" className="h-12 justify-start bg-[#f5f5f5] px-5 text-base" onClick={() => void choose(page.id)}>
              {page.name}
              {page.instagram && <span className="text-sm text-neutral-500">@{page.instagram}</span>}
            </Button>
          ))}
        </div>
      </div>
    );
  return (
    <div>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-2.5">
        {connections.map((c) => (
          <li key={c.network} className="flex items-center gap-3 rounded-2xl bg-[#f5f5f5] p-3.5">
            <NetworkLogo network={c.network} on={c.connected} />
            <span className="min-w-0 flex-1 text-sm">
              <span className="block font-medium">{NETWORK_NAMES[c.network]}</span>
              {c.connected && <span className="block truncate text-xs text-neutral-500">{c.account}</span>}
            </span>
            {c.connected ? (
              <Check className="size-5 text-emerald-600" aria-label="Connected" />
            ) : c.configured ? (
              <Button
                size="sm"
                nativeButton={false}
                render={<a href={withSite(`/api/builder/social/oauth/${c.connect}${c.connect.includes("?") ? "&" : "?"}back=${from}`)} />}
              >
                Connect
              </Button>
            ) : (
              <Button size="sm" variant="outline" className="bg-white" onClick={() => setNote(`Connecting ${NETWORK_NAMES[c.network]} is not open yet. Until then you can post by hand, we prepare the photo and the text.`)}>
                Connect
              </Button>
            )}
          </li>
        ))}
      </ul>
      {note && (
        <div role="status" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-[#e8eefc] px-5 py-4 text-base">
          <p className="min-w-0 flex-1 basis-64">{note}</p>
          {note.includes("part of Autoposting") && (
            <Button nativeButton={false} render={<Link href="/dashboard/plans" />}>
              See Autoposting
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

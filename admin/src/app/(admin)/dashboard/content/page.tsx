"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { definitions } from "@/lib/builder/catalog";
import { AdminPanel, SearchField } from "@/components/admin/admin-panel";
export default function Content() {
  const [query, setQuery] = useState("");
  return (
    <AdminPanel
      title="Section library"
      toolbar={<SearchField label="Search section library" placeholder="Search sections and layouts" value={query} onChange={setQuery} />}
    >
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {definitions
          .filter((d) =>
            `${d.title} ${d.label}`.toLowerCase().includes(query.toLowerCase()),
          )
          .map((d) => (
            <a
              href={`/library/${d.id}`}
              target="_blank"
              rel="noreferrer"
              key={d.id}
              className="overflow-hidden rounded-xl border bg-white transition hover:border-black"
            >
              <img
                src={d.thumbnail}
                alt={`${d.title} ${d.label}`}
                className="aspect-[16/10] w-full bg-neutral-100 object-contain"
                loading="lazy"
              />
              <div className="flex items-center justify-between border-t p-4">
                <div>
                  <p className="text-sm font-medium">
                    {d.title} · {d.label}
                  </p>
                  <p className="mt-1 text-xs text-neutral-400">{d.id}</p>
                </div>
                <ExternalLink className="size-4" />
              </div>
            </a>
          ))}
      </div>
    </AdminPanel>
  );
}

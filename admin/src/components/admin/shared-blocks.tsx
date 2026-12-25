"use client";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { AdminPanel, Segmented } from "@/components/admin/admin-panel";
import { ErrorLine } from "@/components/admin/crm/crm-ui";
import { ClientBlockEditor } from "@/components/builder/client-block-editor";
import { Button } from "@/components/ui/button";
import { definition } from "@/lib/builder/catalog";
import { useProject } from "@/lib/builder/client";
import { LOCALE_NAMES, siteLanguages } from "@/lib/builder/i18n";
import { sharedBlocks } from "@/lib/builder/shared-blocks";
import { withSite } from "@/lib/builder/site-client";
import type { Section } from "@/lib/builder/types";

// Settings → On every page (Vova, 2026-12-24): chat, sign-in, search and other blocks that stand on
// all pages. One change goes to every page of the language and is live at once.
export function SharedBlocks() {
  const { project, refresh } = useProject();
  const [language, setLanguage] = useState("");
  const [draft, setDraft] = useState<Section | null>(null);
  const [item, setItem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  if (!project) return <AdminPanel title="On every page">Loading…</AdminPanel>;
  const languages = siteLanguages(project);
  const main = project.pages.find((p) => p.id === project.layout.homePageId)?.locale || "en";
  const locale = language || languages?.default || main;
  const blocks = sharedBlocks(project, locale);
  const name = (s: Section) => definition(s.variant)?.label || "Block";
  const open = (next: Section | null) => {
    setDraft(next && structuredClone(next));
    setItem(undefined);
    setError("");
    setSaved(false);
  };
  async function save() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(withSite("/api/builder/shared"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, variant: draft.variant, values: draft.values }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not save. Please try again.");
      await refresh();
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Please try again.");
    }
    setBusy(false);
  }
  return (
    <AdminPanel
      title="On every page"
      toolbar={
        languages && (
          <Segmented
            active={locale}
            onSelect={(id) => {
              setLanguage(id);
              open(null);
            }}
            items={languages.enabled.map((id) => [id, LOCALE_NAMES[id] || id.toUpperCase()])}
          />
        )
      }
    >
      <p className="mb-4 text-base text-neutral-600">These parts are the same on all pages. Change one here and it changes on the whole website.</p>
      {!blocks.length && <p className="text-base text-neutral-500">This website has no such parts.</p>}
      <ul className="space-y-2">
        {blocks.map((block) => {
          const active = draft?.variant === block.variant;
          return (
            <li key={block.variant} className="rounded-2xl bg-[#f5f5f5]">
              <button type="button" aria-expanded={active} className="flex w-full items-center justify-between px-5 py-4 text-left text-base font-semibold" onClick={() => open(active ? null : block)}>
                {name(block)}
                <ChevronRight className={`size-4 text-neutral-500 ${active ? "rotate-90" : ""}`} />
              </button>
              {active && draft && (
                <div className="max-w-2xl px-5 pt-1 pb-5">
                  <ClientBlockEditor
                    section={draft}
                    openItem={item}
                    onOpenItem={setItem}
                    onChange={(next) => {
                      setDraft(next);
                      setSaved(false);
                    }}
                  />
                  <ErrorLine error={error} />
                  <div className="mt-5 flex items-center gap-3">
                    <Button className="h-11" disabled={busy} onClick={() => void save()}>
                      {busy ? "Saving…" : "Save on all pages"}
                    </Button>
                    {saved && (
                      <span role="status" className="text-base text-emerald-700">
                        Saved, already on the website
                      </span>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </AdminPanel>
  );
}

"use client";

import { Dialog } from "@base-ui/react/dialog";
import { CodeXml, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectOption } from "@/components/ui/select";
import type { Project, Section } from "@/lib/builder/types";
import { replaceRuleDeclarations, sourceRules, type SourceRule } from "./style-source-rules";
import { SiteFrame, type StyleTarget } from "./site-frame";

const ScssEditor = dynamic(() => import("./scss-editor"), {
  ssr: false,
  loading: () => <div className="min-h-0 flex-1 rounded-lg bg-neutral-950" />,
});

type Source = {
  file: string;
  files: string[];
  source: string;
  revision: string;
};

async function requestSource(variant: string, file?: string): Promise<Source> {
  const query = new URLSearchParams({ variant });
  if (file) query.set("file", file);
  const response = await fetch(`/api/builder/style-source?${query}`);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function StyleEditorDialog({
  project,
  sections,
  locale,
}: {
  project: Project;
  sections: Section[];
  locale: string;
}) {
  const [target, setTarget] = useState<StyleTarget | null>(null);
  const [loaded, setLoaded] = useState<Source | null>(null);
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [previewVersion, setPreviewVersion] = useState(0);
  const [panel, setPanel] = useState(true);
  const [rules, setRules] = useState<SourceRule[]>([]);
  const [rule, setRule] = useState<SourceRule | null>(null);
  const [fullFile, setFullFile] = useState(false);
  const variant = sections.find(
    (section) => section.id === target?.id,
  )?.variant;
  const dirty = !!loaded && (rule?.formatted ?? (fullFile ? loaded.source : "")) !== code;

  const breakpoints = Array.from(new Set(rules.flatMap((entry) => entry.responsive ?? [])));
  const visibleRules = rules.filter((entry) => entry.responsive === rule?.responsive);

  async function load(element: StyleTarget, file?: string) {
    if (busy) return;
    const selected = sections.find((section) => section.id === element.id);
    if (!selected || (dirty && !confirm("Discard the unsaved SCSS changes?")))
      return;
    setPanel(true);
    setBusy(true);
    setError(false);
    setNotice("");
    try {
      let next = await requestSource(selected.variant, file);
      let matches = sourceRules(next.source, element);
      if (!file) {
        const alternatives = await Promise.all(
          next.files
            .filter((entry) => entry !== next.file)
            .map(async (entry) => {
              const candidate = await requestSource(selected.variant, entry);
              return {
                candidate,
                rules: sourceRules(candidate.source, element),
              };
            }),
        );
        for (const alternative of alternatives) {
          if ((alternative.rules[0]?.score ?? 0) > (matches[0]?.score ?? 0)) {
            next = alternative.candidate;
            matches = alternative.rules;
          }
        }
      }
      const first = matches[0] || null;
      setTarget(element);
      setLoaded(next);
      setRules(matches);
      setRule(first);
      setFullFile(false);
      setCode(first?.formatted ?? "");
    } catch (failure) {
      setError(true);
      setNotice(
        failure instanceof Error ? failure.message : "Could not load SCSS.",
      );
    } finally {
      setBusy(false);
    }
  }

  function showRule(next: SourceRule | null) {
    if (!loaded || (dirty && !confirm("Discard the unsaved SCSS changes?")))
      return;
    setRule(next);
    setFullFile(next === null && !fullFile);
    setCode(next?.formatted ?? (fullFile ? "" : loaded.source));
    setNotice("");
  }

  async function save() {
    if (!loaded || !variant || !target || busy || !dirty) return;
    setBusy(true);
    setError(false);
    setNotice("");
    try {
      const source = rule ? replaceRuleDeclarations(loaded.source, rule, code) : code;
      const response = await fetch("/api/builder/style-source", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variant,
          file: loaded.file,
          source,
          revision: loaded.revision,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setLoaded({ ...loaded, source, revision: result.revision });
      const matches = sourceRules(source, target);
      const next = fullFile
        ? null
        : matches.find((entry) => entry.start === rule?.start) ||
          matches[0] ||
          null;
      setRules(matches);
      setRule(next);
      setCode(next?.formatted ?? (fullFile ? source : ""));
      setNotice("Saved to source.");
      setPreviewVersion((version) => version + 1);
    } catch (failure) {
      setError(true);
      setNotice(
        failure instanceof Error ? failure.message : "Could not save SCSS.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root
      onOpenChange={(_, details) => {
        if (busy || (dirty && !confirm("Close with unsaved SCSS changes?")))
          details.cancel();
      }}
    >
      <Dialog.Trigger render={<Button type="button" variant="outline" />}>
        <CodeXml /> Edit styles
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Popup className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-white">
          <header className="flex items-center justify-between gap-4 border-b px-5 py-3">
            <div>
              <Dialog.Title className="font-semibold">Edit styles</Dialog.Title>
              <Dialog.Description className="text-sm text-neutral-500">
                Click an element to edit its rules.
              </Dialog.Description>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                aria-pressed={!panel}
                onClick={() => setPanel(!panel)}
              >
                {panel ? "Full preview" : "Show editor"}
              </Button>
              <Dialog.Close
                render={<Button type="button" variant="ghost" size="icon" />}
                aria-label="Close styles editor"
              >
                <X />
              </Dialog.Close>
            </div>
          </header>
          <div className="relative min-h-0 flex-1">
            <div className="absolute inset-0 bg-neutral-100">
              <SiteFrame
                key={previewVersion}
                project={project}
                sections={sections}
                locale={locale}
                className="block !min-h-0"
                onSelectStyle={
                  panel ? (element) => void load(element) : undefined
                }
              />
            </div>
            <div
              hidden={!panel}
              className={
                panel
                  ? "absolute inset-x-0 bottom-0 flex h-[min(48%,460px)] min-h-0 flex-col gap-3 overflow-hidden rounded-t-2xl border bg-white p-4 shadow-xl sm:left-auto sm:right-4 sm:w-[min(560px,calc(100%-32px))]"
                  : undefined
              }
            >
              {loaded && target ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {loaded.files.length > 1 && (
                      <Select
                        aria-label="Stylesheet"
                        value={loaded.file}
                        onValueChange={(file) => void load(target, file)}
                      >
                        {loaded.files.map((file) => (
                          <SelectOption key={file} value={file}>
                            {file.split("/").at(-1)}
                          </SelectOption>
                        ))}
                      </Select>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() =>
                        showRule(fullFile ? rules[0] || null : null)
                      }
                    >
                      {fullFile ? "Element rules" : "Full source"}
                    </Button>
                    <Button
                      type="button"
                      className="ml-auto"
                      disabled={!dirty || busy}
                      onClick={() => void save()}
                    >
                      Save SCSS
                    </Button>
                  </div>
                  <p
                    className="truncate text-xs text-neutral-600"
                    title={loaded.file}
                  >
                    {target.element.localName === "img" ? "Image" : `Selected element: <${target.element.localName}>`}
                  </p>
                  {!fullFile && breakpoints.length > 0 && (
                    <div className="flex shrink-0 gap-1 overflow-x-auto pb-1" role="group" aria-label="Responsive styles">
                      {(rules.some((entry) => !entry.responsive) ? [null, ...breakpoints] : breakpoints).map((query) => (
                        <Button
                          key={query ?? "base"}
                          type="button"
                          size="sm"
                          variant={rule?.responsive === query ? "default" : "outline"}
                          aria-pressed={rule?.responsive === query}
                          disabled={busy}
                          onClick={() => {
                            const next = rules.find((entry) => entry.responsive === query);
                            if (next && query !== rule?.responsive) showRule(next);
                          }}
                        >
                          {query ?? "Base"}
                        </Button>
                      ))}
                    </div>
                  )}
                  {!fullFile && visibleRules.length > 1 && (
                    <Select
                      aria-label="Matching rules for the selected element"
                      value={String(rule?.start ?? "")}
                      onValueChange={(offset) => {
                        const next = rules.find(
                          (entry) => String(entry.start) === offset,
                        );
                        if (next) showRule(next);
                      }}
                    >
                      {visibleRules.map((entry) => (
                        <SelectOption
                          key={entry.start}
                          value={String(entry.start)}
                        >
                          {entry.label}
                        </SelectOption>
                      ))}
                    </Select>
                  )}
                  {!rule && !fullFile && (
                    <p className="text-sm text-neutral-500">
                      No matching rule in this file. Open Full source to edit
                      it.
                    </p>
                  )}
                  {(rule || fullFile) && (
                    <ScssEditor
                      key={`${loaded.file}:${rule?.start ?? "full"}`}
                      value={code}
                      readOnly={busy}
                      onChange={setCode}
                      onSave={() => void save()}
                    />
                  )}
                </>
              ) : (
                <p className="text-sm text-neutral-500">
                  {busy
                    ? "Loading source…"
                    : "Select an element in the preview."}
                </p>
              )}
              {notice && (
                <pre
                  role={error ? "alert" : "status"}
                  className={`max-h-32 overflow-auto whitespace-pre-wrap text-xs ${error ? "text-red-700" : "text-neutral-600"}`}
                >
                  {notice}
                </pre>
              )}
            </div>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

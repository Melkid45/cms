"use client";

import { Dialog } from "@base-ui/react/dialog";
import {
  CodeXml,
  X,
  ChevronUp,
  Monitor,
  Tablet,
  Smartphone,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useSiteKey } from "@/components/admin/site-context";
import { saveProject } from "@/lib/builder/client";
import { blockStyles, validBlockStyles } from "@/lib/builder/block-styles";
import { Button } from "@/components/ui/button";
import { Select, SelectOption } from "@/components/ui/select";
import type { Project, Section } from "@/lib/builder/types";
import {
  replaceRuleDeclarations,
  sourceRules,
  type SourceRule,
} from "./style-source-rules";
import { SiteFrame, type StyleTarget } from "./site-frame";

const ScssEditor = dynamic(() => import("./scss-editor"), {
  ssr: false,
  loading: () => <div className="min-h-0 flex-1 rounded-lg bg-neutral-950" />,
});

type Scope = "block" | "variation" | "library";
type Version = { source: string; label: string };
const states = [
  "Base",
  ":hover",
  ":focus-visible",
  "::before",
  "::after",
  "Custom",
];

function readHistory(key: string): Version[] {
  try {
    const versions = JSON.parse(
      sessionStorage.getItem("style-history:" + key) || "[]",
    );
    return Array.isArray(versions)
      ? versions.filter(
          (item) =>
            typeof item?.source === "string" && typeof item?.label === "string",
        )
      : [];
  } catch {
    return [];
  }
}

function elementSelector(element: Element, scoped: boolean) {
  if (
    scoped &&
    element.hasAttribute("data-section-id") &&
    !element.hasAttribute("data-style-layout")
  )
    return "&";
  const names = Array.from(element.classList).filter((name) =>
    /^[a-z][\w-]*$/i.test(name),
  );
  const name = names.find((name) => name.includes("__")) ?? names[0];
  if (name) return "." + name;
  const group = element.closest(".site-menu__links, .site-header__nav, .site-footer__nav");
  if (group && group !== element) return `.${group.classList[0]} ${element.localName}`;
  return element.localName;
}

function newRule(selector: string): SourceRule {
  const content =
    selector.endsWith("::before") || selector.endsWith("::after")
      ? 'content: "";'
      : "";
  return {
    start: -1,
    selector,
    label: selector,
    formatted: `${selector} {\n    ${content}\n}`,
    score: 0,
    responsive: null,
  };
}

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
  pageId,
  onBlockSave,
  pageBusy,
}: {
  project: Project;
  sections: Section[];
  locale: string;
  pageId: string;
  onBlockSave: (section: Section) => void;
  pageBusy: boolean;
}) {
  const siteKey = useSiteKey();
  const [scope, setScope] = useState<Scope>("block");
  const [frame, setFrame] = useState({ project, sections });
  const [versions, setVersions] = useState<Version[]>([]);
  const history = useRef(new Map<string, Version[]>());
  const [target, setTarget] = useState<StyleTarget | null>(null);
  const [loaded, setLoaded] = useState<Source | null>(null);
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState("100%");
  const [shared, setShared] = useState(false);
  const [savedCss, setSavedCss] = useState<string>();
  const [liveCss, setLiveCss] = useState<string>();
  const [liveError, setLiveError] = useState("");
  const [compiling, setCompiling] = useState(false);
  const [panel, setPanel] = useState(true);
  const [rules, setRules] = useState<SourceRule[]>([]);
  const [rule, setRule] = useState<SourceRule | null>(null);
  const [fullFile, setFullFile] = useState(false);
  const layoutPart = target?.layoutPart;
  const selected = layoutPart
    ? project.layout[layoutPart]
    : sections.find((section) => section.id === target?.id);
  const scopeName =
    layoutPart === "header"
      ? "Header"
      : layoutPart === "footer"
        ? "Footer"
        : "This block";
  const scoped = !shared && scope !== "library";
  const variant = shared ? "shared" : selected?.variant;
  const dirty =
    !!loaded && (rule?.formatted ?? (fullFile ? loaded.source : "")) !== code;

  const historyKey = scoped
    ? JSON.stringify([
        siteKey,
        scope,
        variant,
        scope === "block" ? [layoutPart ?? pageId, target?.id] : null,
      ])
    : (loaded?.file ?? "");
  useEffect(() => {
    if (!loaded || !open) return;
    const entries = history.current.get(historyKey) ?? readHistory(historyKey);
    if (!entries.length)
      entries.push({ source: loaded.source, label: "Original" });
    history.current.set(historyKey, entries);
    setVersions(entries);
  }, [historyKey, loaded, open]);

  function editedSource() {
    if (!loaded) return "";
    return rule ? replaceRuleDeclarations(loaded.source, rule, code) : code;
  }

  function scopedPreview(source: string) {
    if (!selected) return blockStyles(project, sections);
    if (layoutPart) {
      return blockStyles(
        {
          ...project,
          layout: {
            ...project.layout,
            [layoutPart]: { ...selected, blockStyles: source },
          },
        },
        sections,
      );
    }
    if (scope === "variation") {
      return blockStyles(
        {
          ...project,
          variantStyles: {
            ...project.variantStyles,
            [selected.variant]: source,
          },
        },
        sections,
      );
    }
    return blockStyles(
      project,
      sections.map((section) =>
        section.id === selected.id
          ? { ...section, blockStyles: source }
          : section,
      ),
    );
  }

  const [draftCss, setDraftCss] = useState<string>();
  const breakpoints = Array.from(
    new Set(rules.flatMap((entry) => entry.responsive ?? [])),
  );
  const visibleRules = rules.filter(
    (entry) => entry.responsive === rule?.responsive,
  );

  useEffect(() => {
    if (!open || !dirty || !loaded || !variant || busy) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      async () => {
        if (!scoped) setCompiling(true);
        try {
          const source = rule
            ? replaceRuleDeclarations(loaded.source, rule, code)
            : code;
          if (scoped) {
            if (source.length > 20000 || !validBlockStyles(source))
              throw Error(
                "Use a class or tag with CSS properties and optional @media or @container.",
              );
            setDraftCss(source);
            setLiveError("");
            return;
          }
          const response = await fetch("/api/builder/style-source", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              variant,
              file: loaded.file,
              source,
              revision: loaded.revision,
            }),
            signal: controller.signal,
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error);
          if (!controller.signal.aborted) {
            setLiveCss(result.css);
            setLiveError("");
          }
        } catch (failure) {
          if (!controller.signal.aborted)
            setLiveError(
              failure instanceof Error ? failure.message : "Invalid SCSS.",
            );
        } finally {
          if (!controller.signal.aborted) setCompiling(false);
        }
      },
      scoped ? 75 : 350,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, dirty, loaded, variant, rule, code, busy, scoped]);

  function resetPreview() {
    setDraftCss(undefined);
    setLiveCss(savedCss);
    setLiveError("");
    setCompiling(false);
  }

  async function loadShared(file?: string) {
    if (busy || (dirty && !confirm("Discard the unsaved SCSS changes?")))
      return;
    resetPreview();
    setBusy(true);
    setNotice("");
    setError(false);
    setPanel(true);
    try {
      const next = await requestSource("shared", file);
      setShared(true);
      setLoaded(next);
      const matches = sourceRules(next.source);
      const first = matches[0] ?? null;
      setRules(matches);
      setRule(first);
      setFullFile(!first);
      setCode(first?.formatted ?? next.source);
    } catch (failure) {
      setError(true);
      setNotice(
        failure instanceof Error ? failure.message : "Could not load SCSS.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function load(
    element: StyleTarget,
    file?: string,
    nextScope: Scope = scope,
  ) {
    if (busy) return;
    const selected = element.layoutPart
      ? project.layout[element.layoutPart]
      : sections.find((section) => section.id === element.id);
    if (element.layoutPart && nextScope === "variation") nextScope = "block";
    if (!selected || (dirty && !confirm("Discard the unsaved SCSS changes?")))
      return;
    resetPreview();
    setPanel(true);
    setBusy(true);
    setError(false);
    setNotice("");
    try {
      if (nextScope !== "library") {
        const source =
          nextScope === "block"
            ? (selected.blockStyles ?? "")
            : (project.variantStyles?.[selected.variant] ?? "");
        const matches = sourceRules(source, element);
        const first =
          matches[0] ?? newRule(elementSelector(element.element, true));
        setScope(nextScope);
        setShared(false);
        setTarget(element);
        setLoaded({ file: nextScope, files: [], source, revision: "" });
        setRules(matches);
        setRule(first);
        setFullFile(false);
        setCode(first.formatted);
        return;
      }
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
      setScope(nextScope);
      setShared(false);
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
    resetPreview();
    setRule(next);
    setFullFile(next === null);
    setCode(next?.formatted ?? loaded.source);
    setNotice("");
  }

  function addRule(state: string) {
    if (!loaded || !target || busy) return;
    const selector =
      state === "Custom"
        ? window
            .prompt("CSS selector", elementSelector(target.element, scoped))
            ?.trim()
        : elementSelector(target.element, scoped) +
          (state === "Base" ? "" : state);
    if (!selector) return;
    if (scoped && !validBlockStyles(selector + " {}")) {
      setError(true);
      setNotice("Use a class, tag or & for the block itself.");
      return;
    }
    const existing = rules.find(
      (entry) => entry.selector === selector && !entry.responsive,
    );
    if (existing) {
      showRule(existing);
      return;
    }
    showRule(newRule(selector));
  }

  function restore(source: string) {
    if (dirty && !confirm("Discard the unsaved changes?")) return;
    resetPreview();
    setRule(null);
    setFullFile(true);
    setCode(source);
    setNotice("Review this version and save to restore it.");
  }

  async function save() {
    if (!loaded || !variant || busy || !dirty || pageBusy) return;
    setBusy(true);
    setError(false);
    setNotice("");
    try {
      const source = editedSource();
      let revision = loaded.revision;
      if (scoped && selected) {
        if (!validBlockStyles(source) || source.length > 20000)
          throw Error("Invalid scoped CSS.");
        if (layoutPart) {
          await saveProject({
            ...project,
            layout: {
              ...project.layout,
              [layoutPart]: { ...selected, blockStyles: source },
            },
          });
          setNotice(`${scopeName} saved across this website.`);
        } else if (scope === "variation") {
          await saveProject({
            ...project,
            variantStyles: {
              ...project.variantStyles,
              [selected.variant]: source,
            },
          });
          setNotice("Saved for this variation on this website.");
        } else {
          onBlockSave({ ...selected, blockStyles: source });
          setNotice("Applied to the page draft. Publish the page to go live.");
        }
        setDraftCss(undefined);
      } else {
        const response = await fetch("/api/builder/style-source", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            variant,
            file: loaded.file,
            source,
            revision,
          }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        revision = result.revision;
        setSavedCss(result.css);
        setLiveCss(result.css);
        setNotice("Saved to source.");
      }
      const entries = [
        ...versions.slice(0, 1),
        ...versions.slice(1).slice(-9),
        { source, label: new Date().toLocaleTimeString() },
      ];
      history.current.set(historyKey, entries);
      try {
        sessionStorage.setItem(
          "style-history:" + historyKey,
          JSON.stringify(entries),
        );
      } catch {
        // Keep the in-memory history if browser storage is unavailable or full.
      }
      setVersions(entries);
      setLoaded({ ...loaded, source, revision });
      const matches = shared
        ? sourceRules(source)
        : target
          ? sourceRules(source, target)
          : [];
      const next = fullFile
        ? null
        : matches.find((entry) => entry.start === rule?.start) ||
          matches.find(
            (entry) =>
              entry.selector === rule?.selector &&
              entry.responsive === rule?.responsive,
          ) ||
          matches[0] ||
          (scoped && target
            ? newRule(elementSelector(target.element, true))
            : null);
      setRules(matches);
      setRule(next);
      setCode(next?.formatted ?? (fullFile ? source : ""));
      setLiveError("");
      setCompiling(false);
    } catch (failure) {
      setError(true);
      setNotice(
        failure instanceof Error ? failure.message : "Could not save SCSS.",
      );
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!open || !panel || shared || !target) return;
    const element = target.element;
    element.setAttribute("data-style-selected", "");
    return () => element.removeAttribute("data-style-selected");
  }, [open, panel, shared, target]);

  const parents: Element[] = [];
  if (target && !shared) {
    const section = target.element.closest("[data-section-id]");
    for (
      let element: Element | null = target.element;
      element;
      element = element.parentElement
    ) {
      parents.unshift(element);
      if (element === section) break;
    }
  }
  const elementName = (element: Element) =>
    element.localName === "img"
      ? "Image"
      : (Array.from(element.classList).find((name) => name.includes("__")) ??
        Array.from(element.classList)[0] ??
        element.localName);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next, details) => {
        if (
          !next &&
          (busy || (dirty && !confirm("Close with unsaved SCSS changes?")))
        ) {
          details.cancel();
          return;
        }
        if (!next) {
          resetPreview();
          setSavedCss(undefined);
          setLiveCss(undefined);
          setTarget(null);
          setLoaded(null);
          setRules([]);
          setRule(null);
          setCode("");
          setFullFile(false);
          setShared(false);
        }
        if (next) {
          setFrame({ project, sections });
          setPanel(true);
          setScope("block");
          setNotice("");
        }
        setOpen(next);
      }}
    >
      <Dialog.Trigger render={<Button type="button" variant="outline" />}>
        <CodeXml /> Edit styles
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Popup className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-white">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
            <div>
              <Dialog.Title className="font-semibold">Edit styles</Dialog.Title>
              <Dialog.Description className="text-sm text-neutral-500">
                {shared || scope === "library"
                  ? "Shared SCSS · All sites"
                  : layoutPart
                    ? `${scopeName} · All pages on this website`
                    : scope === "variation"
                      ? `${variant} · All matching blocks on this website`
                      : target
                        ? "This block · Page draft"
                        : "Click an element to edit its rules."}
              </Dialog.Description>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex items-center gap-1 rounded-lg border p-1"
                role="group"
                aria-label="Preview width"
              >
                {[
                  { value: "100%", label: "Fit", icon: Monitor },
                  { value: "1920px", label: "1920", icon: Monitor },
                  { value: "1440px", label: "1440", icon: Monitor },
                  { value: "1024px", label: "1024", icon: Tablet },
                  { value: "768px", label: "768", icon: Tablet },
                  { value: "390px", label: "390", icon: Smartphone },
                ].map(({ value, label, icon: Icon }) => (
                  <Button
                    key={value}
                    type="button"
                    size="sm"
                    variant={width === value ? "default" : "ghost"}
                    aria-pressed={width === value}
                    onClick={() => setWidth(value)}
                  >
                    <Icon /> {label}
                  </Button>
                ))}
              </div>
              <Button
                type="button"
                variant={shared ? "default" : "outline"}
                disabled={busy}
                onClick={() => void loadShared()}
              >
                Global styles
              </Button>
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
            <div className="absolute inset-0 overflow-auto bg-neutral-100">
              <SiteFrame
                project={frame.project}
                sections={frame.sections}
                scopedCss={
                  scoped && dirty && draftCss !== undefined
                    ? scopedPreview(draftCss)
                    : blockStyles(project, sections)
                }
                locale={locale}
                width={width}
                previewCss={!scoped && dirty ? liveCss : savedCss}
                className="mx-auto block !min-h-0 shadow-sm"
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
              {loaded && (target || shared) ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {!shared && target && (
                      <Select
                        className="w-auto min-w-36"
                        aria-label="Style scope"
                        value={scope}
                        disabled={busy}
                        onValueChange={(value) =>
                          void load(target, undefined, value as Scope)
                        }
                      >
                        <SelectOption value="block">{scopeName}</SelectOption>
                        {!layoutPart && (
                          <SelectOption value="variation">
                            This variation
                          </SelectOption>
                        )}
                        <SelectOption value="library">Library</SelectOption>
                      </Select>
                    )}
                    {loaded.files.length > 1 && (
                      <Select
                        className="w-auto max-w-44"
                        aria-label="Stylesheet"
                        value={loaded.file}
                        onValueChange={(file) =>
                          shared
                            ? void loadShared(file)
                            : target && void load(target, file)
                        }
                      >
                        {loaded.files.map((file) => (
                          <SelectOption key={file} value={file}>
                            {file.split("/").at(-1)}
                          </SelectOption>
                        ))}
                      </Select>
                    )}
                    {(rules.length > 0 || scoped) && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() =>
                          showRule(
                            fullFile
                              ? (rules[0] ??
                                  (target
                                    ? newRule(
                                        elementSelector(target.element, scoped),
                                      )
                                    : null))
                              : null,
                          )
                        }
                      >
                        {fullFile ? "Rules" : "Full source"}
                      </Button>
                    )}
                    {!scoped && !shared && rules.length === 0 && !fullFile && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => showRule(null)}
                      >
                        Full source
                      </Button>
                    )}
                    <Button
                      type="button"
                      className="ml-auto"
                      disabled={!dirty || busy || pageBusy || !!liveError}
                      onClick={() => void save()}
                    >
                      {scope === "block" && scoped && !layoutPart
                        ? "Apply to draft"
                        : scoped
                          ? "Save CSS"
                          : "Save SCSS"}
                    </Button>
                  </div>
                  {!shared && target && (
                    <div
                      className="flex shrink-0 items-center gap-1 overflow-x-auto"
                      aria-label="Element hierarchy"
                    >
                      {parents.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          title="Select parent"
                          disabled={busy}
                          onClick={() =>
                            void load({
                              ...target,
                              element: parents[parents.length - 2],
                            })
                          }
                        >
                          <ChevronUp />
                        </Button>
                      )}
                      {parents.map((element, index) => (
                        <Button
                          key={index}
                          type="button"
                          size="sm"
                          variant={
                            element === target.element ? "secondary" : "ghost"
                          }
                          disabled={busy}
                          onClick={() => void load({ ...target, element })}
                        >
                          {elementName(element)}
                        </Button>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 text-xs text-neutral-500">
                    {!shared && target && !fullFile && (
                      <Select
                        className="w-28"
                        value=""
                        aria-label="Add rule"
                        placeholder="+ Rule"
                        disabled={busy}
                        onValueChange={addRule}
                      >
                        {states.map((state) => (
                          <SelectOption key={state} value={state}>
                            {state}
                          </SelectOption>
                        ))}
                      </Select>
                    )}
                    <Select
                      className="w-28"
                      value=""
                      aria-label="Style history"
                      placeholder="History"
                      disabled={busy}
                      onValueChange={(index) =>
                        restore(versions[Number(index)].source)
                      }
                    >
                      {versions.map((version, index) => (
                        <SelectOption key={index} value={String(index)}>
                          {version.label}
                        </SelectOption>
                      ))}
                    </Select>
                    <span className="ml-auto" role="status">
                      {compiling
                        ? "Updating preview…"
                        : dirty
                          ? "Live preview · Unsaved"
                          : rule?.start === -1
                            ? "New rule"
                            : "Saved"}
                    </span>
                  </div>
                  {dirty && liveError && (
                    <p
                      className="max-h-16 overflow-auto whitespace-pre-wrap text-xs text-red-700"
                      role="alert"
                    >
                      {liveError}
                    </p>
                  )}
                  {!fullFile &&
                    breakpoints.length > 0 &&
                    rule?.start !== -1 && (
                      <div
                        className="flex shrink-0 gap-1 overflow-x-auto pb-1"
                        role="group"
                        aria-label="Responsive styles"
                      >
                        {(rules.some((entry) => !entry.responsive)
                          ? [null, ...breakpoints]
                          : breakpoints
                        ).map((query) => (
                          <Button
                            key={query ?? "base"}
                            type="button"
                            size="sm"
                            variant={
                              rule?.responsive === query ? "default" : "outline"
                            }
                            aria-pressed={rule?.responsive === query}
                            disabled={busy}
                            onClick={() => {
                              const next = rules.find(
                                (entry) => entry.responsive === query,
                              );
                              if (next && query !== rule?.responsive)
                                showRule(next);
                            }}
                          >
                            {query ?? "Base"}
                          </Button>
                        ))}
                      </div>
                    )}
                  {!fullFile &&
                    visibleRules.length > 1 &&
                    rule?.start !== -1 && (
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
                      key={`${loaded.file}:${rule?.start ?? "full"}:${rule?.selector ?? ""}`}
                      value={code}
                      readOnly={busy}
                      onChange={(value) => {
                        setCode(value);
                        setLiveError("");
                        setNotice("");
                      }}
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

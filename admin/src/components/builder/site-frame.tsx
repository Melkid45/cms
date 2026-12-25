"use client";
import { useSiteKey } from "@/components/admin/site-context";
import { useEffect, useRef } from "react";
import type { Project, Section } from "@/lib/builder/types";
import type { EditorHit } from "./client-block-editor";
export type StyleTarget = {
  id: string;
  element: Element;
  layoutPart?: "header" | "footer";
};

export function SiteFrame({
  project,
  sections,
  layout = true,
  className = "",
  width = "100%",
  locale,
  onSelectSection,
  onSelectStyle,
  previewCss,
  scopedCss,
  reveal,
}: {
  project: Project;
  sections: Section[];
  layout?: boolean;
  className?: string;
  width?: string;
  locale?: string;
  onSelectStyle?: (target: StyleTarget) => void;
  previewCss?: string;
  scopedCss?: string;
  onSelectSection?: (id: string, hit?: EditorHit) => void;
  // Scrolls the preview to a block; n grows with every request.
  reveal?: { id: string; n: number } | null;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const inspectStyles = !!onSelectStyle;
  const editing = !!onSelectSection;
  const siteKey = useSiteKey();
  const latest = useRef({
    project,
    sections,
    layout,
    editing,
    inspectStyles,
    siteKey,
    locale,
  });
  const send = () =>
    ref.current?.contentWindow?.postMessage(
      { type: "harbstone-preview", payload: latest.current },
      location.origin,
    );
  useEffect(() => {
    latest.current = {
      project,
      sections,
      layout,
      editing,
      inspectStyles,
      siteKey,
      locale,
    };
    send();
  }, [project, sections, layout, editing, inspectStyles, siteKey, locale]);
  useEffect(() => {
    const select = (event: MessageEvent) => {
      if (
        event.source === ref.current?.contentWindow &&
        event.origin === location.origin &&
        event.data?.type === "harbstone-select-style" &&
        onSelectStyle
      ) {
        const { id, path } = event.data.target;
        if (!Array.isArray(path)) return;
        let element: Element | undefined =
          ref.current?.contentDocument?.documentElement;
        for (const index of path) {
          if (!Number.isInteger(index) || index < 0) return;
          element = element?.children[index];
        }
        if (
          element &&
          element
            .closest("[data-section-id]")
            ?.getAttribute("data-section-id") === id
        ) {
          const part = element
            .closest("[data-style-layout]")
            ?.getAttribute("data-style-layout");
          if (part === "header" || part === "footer") {
            if (
              layout &&
              project.layout[part].id === id &&
              !project.layout[part].hidden
            )
              onSelectStyle({ id, element, layoutPart: part });
          } else if (
            sections.some((section) => section.id === id && !section.hidden)
          ) {
            onSelectStyle({ id, element });
          }
        }
        return;
      }
      if (
        event.source !== ref.current?.contentWindow ||
        event.origin !== location.origin ||
        event.data?.type !== "harbstone-select-section" ||
        typeof event.data.id !== "string" ||
        !sections.some(
          (section) => section.id === event.data.id && !section.hidden,
        )
      )
        return;
      onSelectSection?.(event.data.id, event.data.hit);
    };
    window.addEventListener("message", select);
    return () => window.removeEventListener("message", select);
  }, [onSelectSection, onSelectStyle, sections, layout, project.layout]);
  useEffect(() => {
    if (reveal)
      ref.current?.contentWindow?.postMessage({ type: "harbstone-reveal", id: reveal.id }, location.origin);
  }, [reveal]);
  useEffect(() => {
    const ready = (e: MessageEvent) => {
      if (
        e.source === ref.current?.contentWindow &&
        e.origin === location.origin &&
        e.data?.type === "harbstone-ready"
      )
        send();
    };
    window.addEventListener("message", ready);
    return () => window.removeEventListener("message", ready);
  }, []);
  function applyPreview() {
    const doc = ref.current?.contentDocument;
    const library = doc?.querySelector<HTMLLinkElement>(
      'link[rel="stylesheet"][href^="/api/site-css/"]',
    );
    if (!doc || !library) return;
    if (scopedCss !== undefined) {
      const scoped = doc.querySelector<HTMLStyleElement>(
        "style[data-block-styles]",
      );
      if (scoped) scoped.textContent = scopedCss;
    }
    let style = doc.querySelector<HTMLStyleElement>("style[data-scss-preview]");
    if (previewCss === undefined) {
      style?.remove();
      library.disabled = false;
      return;
    }
    if (!style) {
      style = doc.createElement("style");
      style.dataset.scssPreview = "";
      library.after(style);
    }
    style.textContent = previewCss;
    library.disabled = true;
  }
  useEffect(applyPreview, [previewCss, scopedCss]);

  return (
    <iframe
      ref={ref}
      src="/canvas"
      title="Website preview"
      onLoad={() => {
        send();
        applyPreview();
      }}
      className={`h-full min-h-[500px] border-0 bg-white ${className}`}
      style={{ width, maxWidth: "none" }}
    />
  );
}

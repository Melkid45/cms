"use client";
import { useSiteKey } from "@/components/admin/site-context";
import { useEffect, useRef } from "react";
import type { Project, Section } from "@/lib/builder/types";
export type StyleTarget = { id: string; element: Element };

export function SiteFrame({
  project,
  sections,
  layout = true,
  className = "",
  width = "100%",
  locale,
  onSelectSection,
  onSelectStyle,
}: {
  project: Project;
  sections: Section[];
  layout?: boolean;
  className?: string;
  width?: string;
  locale?: string;
  onSelectStyle?: (target: StyleTarget) => void;
  onSelectSection?: (id: string) => void;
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
        sections.some(
          (section) => section.id === event.data.target?.id && !section.hidden,
        )
      ) {
        const { id, path } = event.data.target;
        if (!Array.isArray(path)) return;
        let element: Element | undefined = ref.current?.contentDocument?.documentElement;
        for (const index of path) {
          if (!Number.isInteger(index) || index < 0) return;
          element = element?.children[index];
        }
        if (element && element.closest("[data-section-id]")?.getAttribute("data-section-id") === id) {
          onSelectStyle?.({ id, element });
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
      onSelectSection?.(event.data.id);
    };
    window.addEventListener("message", select);
    return () => window.removeEventListener("message", select);
  }, [onSelectSection, onSelectStyle, sections]);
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
  return (
    <iframe
      ref={ref}
      src="/canvas"
      title="Website preview"
      onLoad={send}
      className={`h-full min-h-[500px] border-0 bg-white ${className}`}
      style={{ width, maxWidth: "none" }}
    />
  );
}

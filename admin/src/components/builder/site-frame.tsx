"use client";
import { useSiteKey } from "@/components/admin/site-context";
import { useEffect, useRef } from "react";
import type { Project, Section } from "@/lib/builder/types";
import type { EditorHit } from "./client-block-editor";
export function SiteFrame({
  project,
  sections,
  layout = true,
  className = "",
  width = "100%",
  locale,
  onSelectSection,
  reveal,
}: {
  project: Project;
  sections: Section[];
  layout?: boolean;
  className?: string;
  width?: string;
  locale?: string;
  onSelectSection?: (id: string, hit?: EditorHit) => void;
  // Scrolls the preview to a block; n grows with every request.
  reveal?: { id: string; n: number } | null;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const editing = !!onSelectSection;
  const siteKey = useSiteKey();
  const latest = useRef({
    project,
    sections,
    layout,
    editing,
    siteKey,
    locale,
  });
  const send = () =>
    ref.current?.contentWindow?.postMessage(
      { type: "harbstone-preview", payload: latest.current },
      location.origin,
    );
  useEffect(() => {
    latest.current = { project, sections, layout, editing, siteKey, locale };
    send();
  }, [project, sections, layout, editing, siteKey, locale]);
  useEffect(() => {
    const select = (event: MessageEvent) => {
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
  }, [onSelectSection, sections]);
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

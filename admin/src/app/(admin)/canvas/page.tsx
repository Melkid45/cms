"use client";
import { useEffect, useState } from "react";
import { SiteCanvas } from "@/components/builder/site-canvas";
import { seedProject } from "@/lib/builder/seed";
import type { Project, Section } from "@/lib/builder/types";
export default function Canvas() {
  const [data, setData] = useState<{
    project: Project;
    sections: Section[];
    layout: boolean;
    editing?: boolean;
    inspectStyles?: boolean;
    siteKey?: string;
    locale?: string;
  } | null>(null);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (
        event.source !== parent ||
        event.origin !== location.origin
      )
        return;
      if (event.data?.type === "harbstone-reveal") {
        [...document.querySelectorAll<HTMLElement>("main [data-section-id]")]
          .find((e) => e.dataset.sectionId === event.data.id)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (event.data?.type !== "harbstone-preview") return;
      setData(event.data.payload);
    };
    window.addEventListener("message", receive);
    parent.postMessage({ type: "harbstone-ready" }, location.origin);
    return () => window.removeEventListener("message", receive);
  }, []);
  const inspectStyles = data?.inspectStyles;
  useEffect(() => {
    if (!inspectStyles) return;
    let hovered: Element | null = null;
    const clear = () => {
      hovered?.removeAttribute("data-style-hover");
      hovered = null;
    };
    const target = (event: Event) =>
      event.target instanceof Element &&
      event.target.closest("[data-section-id]")
        ? event.target
        : null;
    const hover = (event: PointerEvent) => {
      const element = target(event);
      if (element === hovered) return;
      clear();
      hovered = element;
      hovered?.setAttribute("data-style-hover", "");
    };
    const select = (event: MouseEvent) => {
      const clicked = target(event);
      const element = clicked?.closest("[data-menu-toggle]") ?? clicked;
      const id = element
        ?.closest("[data-section-id]")
        ?.getAttribute("data-section-id");
      if (!element || !id) return;
      // The menu must open so its links can be inspected.
      if (!element.hasAttribute("data-menu-toggle")) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      const path: number[] = [];
      for (let node = element; node.parentElement; node = node.parentElement) {
        path.unshift(Array.from(node.parentElement.children).indexOf(node));
      }
      parent.postMessage(
        {
          type: "harbstone-select-style",
          target: { id, path },
        },
        location.origin,
      );
    };
    document.addEventListener("pointerover", hover);
    document.addEventListener("click", select, true);
    document.documentElement.addEventListener("pointerleave", clear);
    return () => {
      clear();
      document.removeEventListener("pointerover", hover);
      document.removeEventListener("click", select, true);
      document.documentElement.removeEventListener("pointerleave", clear);
    };
  }, [inspectStyles]);
  return (
    <>
      {inspectStyles && (
        <style>{`[data-style-selected], [data-style-hover] { outline: 2px solid #2563eb !important; outline-offset: -2px; cursor: crosshair !important; }`}</style>
      )}
      {data ? (
        <SiteCanvas
          key={JSON.stringify({ ...data, inspectStyles: undefined })}
          {...data}
          onSelectSection={
            data.editing
              ? (id) =>
                  parent.postMessage(
                    { type: "harbstone-select-section", id },
                    location.origin,
                  )
              : undefined
          }
        />
      ) : (
        <SiteCanvas project={seedProject()} sections={[]} layout={false} />
      )}
    </>
  );
}

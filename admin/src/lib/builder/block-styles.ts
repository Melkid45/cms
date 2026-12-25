import { parse } from "postcss-scss";
import type { Project, Section } from "./types";

// Scope is supplied by the renderer. A rule can address the section itself (&)
// or its descendants, but cannot select siblings of the section.
const selector =
  /^(?:&|[a-z][\w-]*|\.[\w-]+)(?:\.[\w-]+|:[\w-]+|::(?:before|after)|\s+(?:>\s*)?(?:[a-z][\w-]*|\.[\w-]+))*$/i;

export function validBlockStyles(source: string) {
  if (
    source.includes("<") ||
    /\\|@import|expression\s*\(|javascript:|behavior\s*:|-moz-binding|url\s*\(/i.test(
      source,
    )
  )
    return false;
  try {
    const root = parse(source);
    if (
      !root.nodes.every(
        (node) => node.type === "rule" || node.type === "comment",
      )
    )
      return false;
    let valid = true;
    root.walk((node) => {
      if (node.type === "rule") {
        valid =
          selector.test(node.selector) &&
          !node.selector.includes(",") &&
          node.parent?.type === "root";
      } else if (node.type === "atrule") {
        valid =
          ["media", "container"].includes(node.name) &&
          !!node.nodes &&
          node.parent?.type === "rule" &&
          /^[\w\s().:%,-]+$/.test(node.params);
      } else if (node.type === "decl") {
        valid =
          node.parent?.type !== "root" &&
          /^[a-z-][\w-]*$/i.test(node.prop) &&
          !/[{};]/.test(node.value);
      } else {
        valid = node.type === "comment" && !node.raws.inline;
      }
      if (!valid) return false;
    });
    return valid;
  } catch {
    return false;
  }
}

export function blockStyles(
  project: Project,
  sections: Section[],
  layout = true,
) {
  const parts = layout ? (["header", "footer"] as const) : [];
  const visible = [...sections, ...parts.map((part) => project.layout[part])];
  const variants = new Set(visible.map((section) => section.variant));
  const css: string[] = [];
  for (const variant of variants) {
    const source = project.variantStyles?.[variant];
    if (source) css.push(`[data-style-variant="${variant}"] {\n${source}\n}`);
  }
  for (const part of parts) {
    const source = project.layout[part].blockStyles;
    if (source) css.push(`[data-style-layout="${part}"] {\n${source}\n}`);
  }
  for (const section of sections) {
    if (!section.blockStyles) continue;
    const id = JSON.stringify(section.id).replaceAll("<", "\\3c ");
    css.push(
      `[data-style-variant="${section.variant}"][data-section-id=${id}]:not([data-style-layout]) {\n${section.blockStyles}\n}`,
    );
  }
  return css.join("\n");
}

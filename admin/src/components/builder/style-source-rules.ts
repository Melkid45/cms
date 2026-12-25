import { parse, stringify } from "postcss-scss";
import type { StyleTarget } from "./site-frame";

export type SourceRule = {
  start: number;
  selector: string;
  formatted: string;
  label: string;
  responsive: string | null;
  score: number;
};

export function sourceRules(
  source: string,
  target?: StyleTarget,
): SourceRule[] {
  const rules: SourceRule[] = [];
  parse(source).walk((rule) => {
    if (
      rule.type !== "rule" &&
      !(rule.type === "atrule" && ["media", "container"].includes(rule.name))
    )
      return;
    const start = rule.source?.start?.offset;
    const declarations = rule.nodes?.filter((node) => node.type === "decl");
    if (start == null || !declarations?.length) return;

    const selectors: string[][] = [];
    const context: string[] = [];
    const responsive: string[] = [];
    let parent: typeof rule | typeof rule.parent = rule;
    while (parent && parent.type !== "root") {
      if (parent.type === "rule") selectors.unshift(parent.selectors);
      if (parent.type === "atrule") {
        if (parent.name === "media" || parent.name === "container") {
          responsive.unshift(
            parent.name === "media"
              ? parent.params
              : `Container ${parent.params}`,
          );
        } else {
          context.unshift(`@${parent.name} ${parent.params}`);
        }
      }
      parent = parent.parent;
    }

    if (!selectors.length) return;

    const effective = selectors
      .reduce<string[]>(
        (parents, children) =>
          parents.flatMap((outer) =>
            children.map((inner) =>
              inner.includes("&")
                ? inner.replaceAll("&", outer)
                : `${outer} ${inner}`.trim(),
            ),
          ),
        [""],
      )
      .join(", ");
    try {
      if (target) {
        const subject = effective.replace(
          /(?::hover|::before|::after|:focus-visible|:active)(?=,|$)/g,
          "",
        );
        const section = target.element.closest("[data-section-id]");
        if (
          subject === "&"
            ? target.element !== section
            : !target.element.matches(subject)
        )
          return;
      }
    } catch {
      // Sass interpolation and other non-CSS selectors are editable in Full source.
      return;
    }

    const localClass =
      target &&
      Array.from(target.element.classList).some(
        (name) =>
          !/^(heading|text|button|container)(--.*)?$/.test(name) &&
          effective.includes(`.${name}`),
      );
    const score = target
      ? localClass
        ? 4
        : 1
      : Number(effective === ":root") * 4;
    rules.push({
      start,
      selector: effective,
      formatted: [
        `${effective} {`,
        ...declarations.map(
          (node) =>
            `    ${node.prop}: ${node.value}${node.important ? " !important" : ""};`,
        ),
        "}",
      ].join("\n"),
      label: [...context, effective].join(" · "),
      responsive: responsive.length ? responsive.join(" · ") : null,
      score: /:(?:hover|focus-visible|active|:before|:after)$/.test(effective)
        ? 0
        : score,
    });
  });
  return rules.sort(
    (a, b) =>
      Number(!!a.responsive) - Number(!!b.responsive) ||
      b.score - a.score ||
      a.start - b.start,
  );
}

export function replaceRuleDeclarations(
  source: string,
  selected: SourceRule,
  code: string,
) {
  const edited = parse(code).nodes;
  const replacement = edited[0];
  if (
    edited.length !== 1 ||
    replacement?.type !== "rule" ||
    replacement.selector !== selected.selector ||
    replacement.nodes.some(
      (node) =>
        node.type !== "decl" &&
        !(
          node.type === "atrule" &&
          ["media", "container"].includes(node.name) &&
          node.params.trim() &&
          node.nodes?.every((child) => child.type === "decl")
        ),
    )
  ) {
    throw new Error(
      "Keep the selector and edit its properties or add @media and @container blocks containing properties.",
    );
  }

  if (selected.start === -1)
    return [source.trimEnd(), code.trim()].filter(Boolean).join("\n\n") + "\n";
  const root = parse(source);
  root.walk((rule) => {
    if (
      (rule.type !== "rule" && rule.type !== "atrule") ||
      !rule.nodes ||
      rule.source?.start?.offset !== selected.start
    )
      return;
    const existing = rule.nodes.filter((node) => node.type === "decl");
    const updated = replacement.nodes.filter((node) => node.type === "decl");
    existing.forEach((current, index) => {
      const next = updated[index];
      if (!next) {
        current.remove();
      } else if (
        current.prop !== next.prop ||
        current.value !== next.value ||
        !!current.important !== !!next.important
      ) {
        current.replaceWith(
          next.clone({ raws: { ...next.raws, before: current.raws.before } }),
        );
      }
    });
    if (updated.length > existing.length) {
      let last = rule.nodes?.filter((node) => node.type === "decl").at(-1);
      const before = last?.raws.before;
      for (const next of updated.slice(existing.length)) {
        const declaration = next.clone({ raws: { ...next.raws, before } });
        if (last) rule.insertAfter(last, declaration);
        else rule.prepend(declaration);
        last = declaration;
      }
    }
    for (const responsive of replacement.nodes) {
      if (responsive.type !== "atrule") continue;
      const before = existing[0]?.raws.before ?? "\n    ";
      const indentation = before.split("\n").at(-1) ?? "";
      const parentIndentation = rule.raws.before?.split("\n").at(-1) ?? "";
      const unit = indentation.slice(parentIndentation.length) || "    ";
      const nested = responsive.clone({
        raws: {
          ...responsive.raws,
          before,
          after: `\n${indentation}`,
          semicolon: true,
        },
      });
      nested.walkDecls((declaration) => {
        declaration.raws.before = `\n${indentation}${unit}`;
      });
      rule.append(nested);
    }
    return false;
  });
  return root.toResult({ stringifier: stringify }).css;
}

import type { Project, Section } from "./types";
import { definition } from "./catalog";
import { mediaRoute } from "./responsive-image";
import { collectionItems } from "./collections";
import { fieldEditable, collectionEditable } from "./section-info";

export type { Role, Identity } from "./access";
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return JSON.stringify(
      Object.fromEntries(
        Object.entries(value)
          .filter(([, v]) => v !== undefined)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => [k, JSON.parse(canonical(v))]),
      ),
    );
  return JSON.stringify(value) ?? "null";
}
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
export function clientProjectError(
  next: Project,
  current: Project,
): string | undefined {
  const denied =
    "Your account can edit content and reorder existing sections. Design and structure are managed by the super admin.";
  if (
    !same(next.formDefinitions, current.formDefinitions) ||
    !same(next.services, current.services) ||
    !same(next.store, current.store) ||
    !same(next.layout, current.layout) ||
    !same(next.menus, current.menus) ||
    !same(next.media, current.media)
  )
    return denied;
  const {
    logo: _logo,
    footerLogo: _footer,
    name: _name,
    ...brand
  } = next.brand;
  const {
    logo: _oldLogo,
    footerLogo: _oldFooter,
    name: _oldName,
    ...oldBrand
  } = current.brand;
  void _name;
  void _oldName;
  void _logo;
  void _footer;
  void _oldLogo;
  void _oldFooter;
  if (
    !same(brand, oldBrand) ||
    next.pages.length !== current.pages.length ||
    (next.customCss || "") !== (current.customCss || "") ||
    (next.fonts || "") !== (current.fonts || "") ||
    !same(next.variantStyles, current.variantStyles) ||
    !same(next.style, current.style) ||
    !same(next.languages, current.languages) ||
    !same(next.seo, current.seo)
  )
    return denied;
  for (const page of next.pages) {
    const before = current.pages.find((p) => p.id === page.id);
    if (!before) return denied;
    const { sections, updatedAt: _time, status: _status, ...rest } = page;
    const {
      sections: oldSections,
      updatedAt: _oldTime,
      status: _oldStatus,
      ...oldRest
    } = before;
    void _time;
    void _status;
    void _oldTime;
    void _oldStatus;
    if (
      !same(rest, oldRest) ||
      new Set(sections.map((s) => s.id)).size !== sections.length ||
      sections.length !== oldSections.length
    )
      return denied;
    if (before.deletedAt && !same(page, before)) return denied;
    if (before.clientAccess?.edit === false && !same(sections, oldSections))
      return denied;
    if (
      oldSections.some(
        (section, index) =>
          section.clientAccess?.reorder === false &&
          sections[index]?.id !== section.id,
      )
    )
      return denied;
    for (const section of sections) {
      const old = oldSections.find((s) => s.id === section.id);
      if (!old || !allowedSection(section, old)) return denied;
    }
  }
}
function allowedSection(next: Section, old: Section) {
  // Forms of the form builder: a client may change only texts (and the image) it is allowed to.
  if (!same(next.form, old.form)) {
    if (!next.form || !old.form) return false;
    const access = old.clientAccess || { text: true, images: true };
    const clean = (form: NonNullable<Section["form"]>) => ({
      ...form,
      ...(access.text ? { title: "", description: "", buttonLabel: "" } : {}),
      ...(access.images ? { image: "" } : {}),
      fields: form.fields.map((field) => ({
        ...field,
        ...(access.text ? { label: "", placeholder: "", options: [] } : {}),
      })),
    });
    if (!same(clean(next.form), clean(old.form))) return false;
  }
  if (
    !same(next.actions, old.actions) ||
    next.formId !== old.formId ||
    !same(next.clientAccess, old.clientAccess)
  )
    return false;
  if (
    next.blockStyles !== old.blockStyles ||
    next.variant !== old.variant ||
    next.hidden !== old.hidden ||
    next.tone !== old.tone
  )
    return false;
  // Albums (values.album): photos already there or uploaded to the media library.
  const albumAllowed = (a: string, b: string) => {
    const before = new Set(b.split(/\s+/));
    return (
      old.clientAccess?.images !== false &&
      a
        .split(/\s+/)
        .filter(Boolean)
        .every((url) => before.has(url) || !!mediaRoute(url.split("#")[0]))
    );
  };
  const entry = definition(old.variant);
  const valid = new Set(
    entry?.fields.filter((f) => fieldEditable(old, f)).map((f) => f.key),
  );
  const valuesAllowed = (
    a: Record<string, string>,
    b: Record<string, string>,
    keys = valid,
  ) =>
    [...new Set([...Object.keys(a), ...Object.keys(b)])].every(
      (key) =>
        a[key] === b[key] ||
        keys.has(key) ||
        (key === "album" && albumAllowed(a.album || "", b.album || "")),
    );
  if (!valuesAllowed(next.values, old.values)) return false;
  if (
    Object.keys(old.collections || {}).some((key) => !next.collections?.[key])
  )
    return false;
  for (const [key, items] of Object.entries(next.collections || {})) {
    const group = entry?.repeaters?.find((g) => g.id === key);
    const previous =
      group && entry ? collectionItems(old, entry, group) : undefined;
    if (!previous || !group || !entry) return false;
    const manage = collectionEditable(old, entry, group);
    if (!manage && items.length !== previous.length) return false;
    if (new Set(items.map((item) => item.id)).size !== items.length)
      return false;
    for (let i = 0; i < items.length; i++) {
      const before = manage
        ? previous.find((item) => item.id === items[i].id)
        : previous[i];
      const template = group.items[items[i].template];
      if (!template) return false;
      if (
        (!manage && items[i].id !== before?.id) ||
        (before && items[i].template !== before.template) ||
        !same(items[i].actions, before?.actions) ||
        !same(
          items[i].detail &&
            (old.clientAccess?.text !== false
              ? { ...items[i].detail, body: "" }
              : items[i].detail),
          before?.detail &&
            (old.clientAccess?.text !== false
              ? { ...before.detail, body: "" }
              : before.detail),
        ) ||
        !valuesAllowed(
          items[i].values,
          before?.values || {},
          new Set(template.fields.filter((key) => valid.has(key))),
        )
      )
        return false;
    }
  }
  return true;
}

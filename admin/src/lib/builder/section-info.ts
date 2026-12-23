import { definition } from "./catalog";
import { collectionItems } from "./collections";
import type {
  CmsForm,
  Section,
  Field,
  Definition,
  Repeater,
  SectionAccess,
} from "./types";
export const defaultSectionAccess: SectionAccess = {
  text: true,
  images: true,
  reorder: true,
  lockedFields: [] as string[],
};
export function fieldEditable(section: Section, field: Field) {
  const access = section.clientAccess || defaultSectionAccess;
  return (
    !access.lockedFields.includes(field.key) &&
    (field.type === "image" ||
    field.type === "video" ||
    field.label === "Image description"
      ? access.images
      : access.text)
  );
}
export function collectionEditable(
  section: Section,
  entry: Definition,
  group: Repeater,
) {
  return (
    allowedCollectionIds(section, entry).includes(group.id) &&
    group.items.every((item) =>
      item.fields.every((key) => {
        const field = entry.fields.find((f) => f.key === key);
        return !!field && fieldEditable(section, field);
      }),
    )
  );
}
export function allowedCollectionIds(section: Section, entry: Definition) {
  return (
    section.clientAccess?.collections ??
    entry.repeaters?.map((group) => group.id) ??
    []
  );
}
export function sectionInfo(section: Section, forms?: CmsForm[]) {
  const entry = definition(section.variant);
  const title =
    entry?.fields.find((f) => f.role === "Main heading") ||
    entry?.fields.find((f) => f.type === "heading");
  // The website's own picture: of the block itself or of its first card (never the library sample).
  const repeated = new Set(entry?.repeaters?.flatMap((g) => g.items.flatMap((i) => i.fields)));
  const images = entry?.fields.filter((f) => f.type === "image") || [];
  const own = images.find((f) => !repeated.has(f.key));
  const photo =
    section.form?.image ||
    (own && (section.values[own.key] ?? own.value)) ||
    entry?.repeaters
      ?.flatMap((group) => collectionItems(section, entry, group))
      .flatMap((item) => images.map((f) => item.values[f.key]))
      .find(Boolean) ||
    "";
  return {
    photo,
    title:
      (
        section.form?.title ||
        (section.formId && forms?.find((f) => f.id === section.formId)?.title) ||
        (title
          ? (section.values[title.key] ?? title.value)
          : entry?.title || "Section")
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 100) ||
      entry?.title ||
      "Section",
    family: entry?.title || "Section",
    image: photo || entry?.thumbnail,
    thumbnail: entry?.thumbnail,
  };
}

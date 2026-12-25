import { LANGUAGE_NAMES } from "./generate";
import { NICHES, PAGE_TYPES, type Onboarding } from "./shared";

// The confirmed brief as a short task for the team (order page): what to build, what the client
// has, what is still missing. Written from the client's answers, nothing is added.
export function briefText(record: Pick<Onboarding, "brief" | "photos" | "imported">) {
  const b = record.brief;
  if (!b) return "";
  // AI sometimes writes the word instead of leaving the field empty.
  const real = (value: string) => value.trim() && !/^(unknowns?|n\/a|none|not provided|nezināms|неизвестно|-+)$/i.test(value.trim());
  const line = (label: string, value: string | undefined) => (value && real(value) ? [`${label}: ${value.trim()}`] : []);
  const list = (label: string, items: string[]) => (items.length ? ["", `${label}:`, ...items.map((item) => `- ${item}`)] : []);
  return [
    b.business,
    b.summary,
    "",
    ...line("Type", NICHES[b.niche]?.label),
    ...line("Customers", b.audience),
    ...line("Main goal of the website", b.goal),
    ...line("Pages", b.pages.map((id) => PAGE_TYPES.find((p) => p.id === id)?.label ?? id).join(", ")),
    ...line("Languages", b.languages.map((code) => LANGUAGE_NAMES[code] ?? code).join(", ")),
    ...line("Style", [b.tone, b.colors].filter(Boolean).join("; ")),
    ...line("Similar companies", b.competitors),
    ...list("Services and products", b.offers.map((o) => [o.name, o.price].filter(Boolean).join(", "))),
    ...list("What makes them different", b.unique),
    ...list("The client already has", [
      ...(record.imported ? [`Old website: ${record.imported.url}`] : []),
      ...(record.photos.length ? [`Photos: ${record.photos.length}`] : []),
      ...[b.phone, b.email, b.address, b.hours, ...b.social].filter(real),
    ]),
    ...list("Ask the client", b.unknowns),
  ]
    .join("\n")
    .trim();
}

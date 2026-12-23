"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, ChevronRight, ImagePlus, Plus, Sparkles, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { refreshProject, uploadMedia } from "@/lib/builder/client";
import { AiPhotoDialog, useAiPhotos } from "@/components/admin/catalog/ai-photos";
import { definition } from "@/lib/builder/catalog";
import { collectionItems, newCollectionItem } from "@/lib/builder/collections";
import { collectionEditable, fieldEditable } from "@/lib/builder/section-info";
import { mediaRoute } from "@/lib/builder/responsive-image";
import type { CollectionItem, Definition, Field, Section } from "@/lib/builder/types";
import { InlineFormEditor } from "./inline-form-editor";
import { MediaPicker } from "./media-picker";
import { SortableRow, SortableRows, SortableTile } from "./sortable-rows";
// The client's editor of one block (Vova, 2026-12-23): only what a visitor sees on the page: texts, photos
// and albums, in plain words. No anchors, image descriptions or empty fields; designers keep SectionEditor.

// What was clicked in the page preview (canvas): a card, a picture and/or a text.
export type EditorHit = { item?: string; src?: string; text?: string };

const bare = (url: string) => url.split("#")[0];
export function smallPhoto(url: string) {
  const route = mediaRoute(bare(url));
  return route ? `${route}?w=320` : bare(url);
}
const isAlbum = (field: Field) => field.type === "textarea" && field.label.startsWith("Album photos");
const isAlt = (field: Field) => field.label === "Image description";
const valueOf = (field: Field, values: Record<string, string>) => values[field.key] ?? field.value;
const tokens = (value: string) => value.split(/\s+/).filter(Boolean);
const plain = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();

function labelOf(field: Field) {
  if (field.type === "image") return "Photo";
  if (field.type === "video") return "Video";
  if (field.type === "url") return "Link";
  if (field.type === "heading") return field.role === "Main heading" ? "Heading" : "Title";
  if (field.role === "Button / link label") return "Button or link text";
  if (field.type === "textarea") return "Text";
  return field.label;
}
// A phone or e-mail button: its link follows its text, so the client changes the number once.
function contactLink(fields: Field[], index: number, values: Record<string, string>) {
  const before = fields[index - 1];
  if (fields[index]?.role !== "Button / link label" || before?.type !== "url") return null;
  const kind = /^(tel|mailto):/.exec(valueOf(before, values))?.[1];
  return kind ? { key: before.key, kind } : null;
}
function linkFor(kind: string, text: string) {
  if (kind === "mailto") return /^\S+@\S+\.\S+$/.test(text.trim()) ? `mailto:${text.trim()}` : null;
  const digits = text.replace(/\D/g, "");
  return digits.length >= 6 ? `tel:${text.trim().startsWith("+") ? "+" : ""}${digits}` : null;
}
function shownFields(fields: Field[], values: Record<string, string>) {
  return fields.filter((field, index) => {
    if (isAlt(field)) return false;
    if (field.type !== "url") return true;
    const value = valueOf(field, values);
    // Links inside the website are part of the design; only outside addresses are offered.
    return !!value && !/^[#/]/.test(value) && !contactLink(fields, index + 1, values);
  });
}
function hitField(fields: Field[], values: Record<string, string>, hit?: EditorHit) {
  if (!hit) return undefined;
  const text = plain(hit.text || "");
  const texts = fields.filter((f) => !["image", "video", "url"].includes(f.type) && !isAlt(f) && !isAlbum(f));
  const byText =
    text &&
    (texts.find((f) => plain(valueOf(f, values)) === text) ||
      // The longest match: a short button text may repeat a word of the heading.
      texts
        .filter((f) => {
          const value = plain(valueOf(f, values));
          return value.length > 2 && (value.includes(text) || text.includes(value));
        })
        .sort((a, b) => valueOf(b, values).length - valueOf(a, values).length)[0]);
  if (byText) return byText.key;
  const src = hit.src || "";
  return (
    src &&
    (fields.find((f) => f.type === "image" && valueOf(f, values) && src.includes(bare(valueOf(f, values)))) ||
      fields.find((f) => isAlbum(f) && tokens(valueOf(f, values)).some((url) => src.includes(bare(url)))))?.key
  ) || undefined;
}

function AlbumEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const photos = tokens(value);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  const input = useRef<HTMLInputElement>(null);
  const [all, setAll] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const shown = all ? photos : photos.slice(0, 11);
  async function add(files: File[]) {
    setError("");
    const added: string[] = [];
    try {
      for (const [index, file] of files.entries()) {
        setProgress(`Uploading ${index + 1} of ${files.length}…`);
        added.push((await uploadMedia(file)).url);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not upload the photo.");
    }
    setProgress("");
    if (added.length) {
      setAll(true);
      onChange([...tokens(latest.current), ...added].join("\n"));
    }
  }
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-4 gap-1.5">
        {shown.map((url, index) => (
          <div key={`${url}-${index}`} className="group relative aspect-square overflow-hidden rounded-lg bg-neutral-100">
            <img src={smallPhoto(url)} alt="" loading="lazy" className="size-full object-cover" />
            <button
              type="button"
              aria-label={`Remove photo ${index + 1}`}
              onClick={() => onChange(photos.filter((_, i) => i !== index).join("\n"))}
              className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-white/95 text-black shadow-sm hover:bg-red-600 hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={!!progress}
          onClick={() => input.current?.click()}
          className="grid aspect-square place-items-center rounded-lg bg-[#f5f5f5] text-neutral-600 transition-colors hover:bg-[#ebebeb]"
          aria-label="Add photos"
        >
          <ImagePlus className="size-5" />
        </button>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        accept="image/png,image/jpeg,image/webp,image/avif"
        onChange={(e) => {
          const files = [...(e.target.files || [])];
          e.target.value = "";
          if (files.length) void add(files);
        }}
      />
      {photos.length > shown.length && (
        <Button type="button" variant="outline" className="w-full" onClick={() => setAll(true)}>
          Show all {photos.length} photos
        </Button>
      )}
      {progress && <p role="status" className="text-sm text-neutral-500">{progress}</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

// "Make with AI" beside a photo field: the owner's snapshot becomes a photo for this place.
// place.id is kept by the photo service, so AI content shows what the photo was made for.
export type PhotoPlace = { id: string; about: string };
function AiPhotoButton({ api, place, onChange }: { api: string; place: PhotoPlace; onChange: (url: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Sparkles /> Make with AI
      </Button>
      {open && (
        <AiPhotoDialog
          api={api}
          place="page"
          product={{ id: place.id, name: place.about, description: "", category: "" }}
          onClose={() => setOpen(false)}
          onApplied={(asset) => {
            // The new photo is already in the media library: the editor continues from that revision.
            void refreshProject();
            onChange(asset.url);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function ClientFields({
  fields,
  values,
  onChange,
  album,
  focusKey,
  fresh = false,
  ai,
  place,
}: {
  fields: Field[];
  values: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
  // Photos of a card or block that opens as an album (values.album).
  album?: boolean;
  focusKey?: string;
  // A card that was just added: every field is offered.
  fresh?: boolean;
  // Address of the photo service, empty when the website has none.
  ai?: string | null;
  place?: PhotoPlace;
}) {
  // Fields that are empty on the page stay out of the way; decided once, so clearing a text never hides it.
  const [empty] = useState(
    () => new Set(fields.filter((f) => !fresh && f.type !== "image" && !valueOf(f, values).trim()).map((f) => f.key)),
  );
  const [showEmpty, setShowEmpty] = useState(false);
  const shown = shownFields(fields, values);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusKey) return;
    const frame = requestAnimationFrame(() => {
      const target = [...(root.current?.querySelectorAll<HTMLElement>("[data-client-field]") || [])].find(
        (e) => e.dataset.clientField === focusKey,
      );
      target?.scrollIntoView({ block: "center" });
      target?.querySelector<HTMLElement>("textarea,input:not([type=file])")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusKey]);
  const hiddenCount = shown.filter((f) => empty.has(f.key)).length;
  return (
    <div ref={root} className="space-y-5">
      {shown
        .filter((field) => showEmpty || !empty.has(field.key))
        .map((field, index, list) => {
          const value = valueOf(field, values);
          // Short texts in a row (specification lines) read as one group with one label.
          const label = isAlbum(field) ? `Album photos · ${tokens(value).length}` : labelOf(field);
          const repeated = index > 0 && field.type === "text" && list[index - 1].type === "text" && labelOf(list[index - 1]) === label;
          const set = (next: string) => {
            const patch: Record<string, string> = { [field.key]: next };
            const contact = contactLink(fields, fields.indexOf(field), values);
            const link = contact && linkFor(contact.kind, next);
            if (contact && link) patch[contact.key] = link;
            onChange({ ...values, ...patch });
          };
          const id = `client-${field.key}`;
          return (
            <div key={field.key} data-client-field={field.key} className={repeated ? "-mt-3" : "space-y-2"}>
              <Label htmlFor={id} className={repeated ? "sr-only" : undefined}>
                {label}
              </Label>
              {field.type === "image" || field.type === "video" ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <MediaPicker
                    kind={field.type}
                    value={value}
                    onChange={set}
                    label={value ? "Replace" : undefined}
                  />
                  {field.type === "image" && ai && place && <AiPhotoButton api={ai} place={place} onChange={set} />}
                </div>
              ) : isAlbum(field) ? (
                <AlbumEditor value={value} onChange={set} />
              ) : ["heading", "textarea"].includes(field.type) ? (
                <Textarea
                  id={id}
                  value={value}
                  rows={field.type === "heading" ? 2 : 4}
                  maxLength={20000}
                  onChange={(e) => set(e.target.value)}
                />
              ) : (
                <Input id={id} value={value} maxLength={2000} onChange={(e) => set(e.target.value)} />
              )}
            </div>
          );
        })}
      {album && (
        <div className="space-y-2">
          <Label>Album photos · {tokens(values.album || "").length}</Label>
          <AlbumEditor value={values.album || ""} onChange={(next) => onChange({ ...values, album: next })} />
        </div>
      )}
      {hiddenCount > 0 && !showEmpty && (
        <Button type="button" variant="ghost" className="-ml-2 text-neutral-500" onClick={() => setShowEmpty(true)}>
          <Plus /> Add text
        </Button>
      )}
    </div>
  );
}

const itemFields = (entry: Definition, item: CollectionItem, keys: string[], section: Section) =>
  entry.fields.filter((f) => keys.includes(f.key) && fieldEditable(section, f));
function itemTitle(fields: Field[], item: CollectionItem) {
  const field =
    fields.find((f) => f.type === "heading") ||
    fields.find((f) => f.type === "textarea" && !isAlbum(f)) ||
    fields.find((f) => f.type === "text" && !isAlt(f));
  return (field && valueOf(field, item.values).replace(/\s+/g, " ").trim().slice(0, 70)) || "Without a title";
}
// Cards that all say the same (a "LIVE" badge) or nothing are told apart by the picture's description.
function rowTitles(rows: { item: CollectionItem; fields: Field[] }[]) {
  const titles = rows.map((row) => itemTitle(row.fields, row.item));
  return titles.map((title, index) => {
    if (title !== "Without a title" && titles.indexOf(title) === titles.lastIndexOf(title)) return title;
    const { item, fields } = rows[index];
    const alt = fields.find(isAlt);
    return (alt && valueOf(alt, item.values).trim().slice(0, 70)) || title;
  });
}

export function ClientBlockEditor({
  section,
  onChange,
  openItem,
  onOpenItem,
  hit,
  page,
}: {
  section: Section;
  onChange: (section: Section) => void;
  openItem?: string;
  onOpenItem: (id?: string) => void;
  hit?: EditorHit;
  // The page the block stands on: says what an AI photo is for.
  page?: { slug: string; title: string };
}) {
  const [added, setAdded] = useState("");
  const ai = useAiPhotos();
  const entry = definition(section.variant);
  if (!entry) return null;
  const canText = section.clientAccess?.text !== false;
  const canImages = section.clientAccess?.images !== false;
  // A form shared by the website (formId) replaces the block's own texts.
  const editable = section.formId ? [] : entry.fields.filter((f) => fieldEditable(section, f));
  const groups = entry.repeaters || [];
  const repeated = new Set(groups.flatMap((g) => g.items.flatMap((i) => i.fields)));
  const main = editable.filter((f) => !repeated.has(f.key));

  for (const group of groups) {
    const items = collectionItems(section, entry, group);
    const index = items.findIndex((i) => i.id === openItem);
    if (index < 0) continue;
    const item = items[index];
    const fields = itemFields(entry, item, group.items[item.template]?.fields || [], section);
    const update = (next: CollectionItem[]) =>
      onChange({ ...section, collections: { ...section.collections, [group.id]: next } });
    const manage = collectionEditable(section, entry, group);
    // What the photos of this block show: the description of its last card (new cards come first).
    const known = items.filter((i) => i.id !== item.id).at(-1);
    const alt = known && fields.find(isAlt) && valueOf(fields.find(isAlt)!, known.values);
    const place = page && { id: `page:${page.slug}`.slice(0, 60), about: [page.title, group.label, alt].filter(Boolean).join(", ").slice(0, 200) };
    return (
      <div className="space-y-5">
        <Button
          type="button"
          variant="ghost"
          className="-ml-2 text-neutral-500"
          onClick={() => {
            // A card left without a photo and texts is not kept: it would be a hole in the page.
            const filled = fields.some((f) => f.type !== "url" && valueOf(f, item.values).trim());
            if (manage && !filled && items.length > 1) update(items.filter((i) => i.id !== item.id));
            onOpenItem();
          }}
        >
          <ArrowLeft /> Back
        </Button>
        <ClientFields
          key={item.id}
          fields={fields}
          values={item.values}
          fresh={item.id === added}
          ai={ai}
          place={place}
          album={canImages && item.values.album !== undefined}
          focusKey={hitField(fields, item.values, hit)}
          onChange={(values) => update(items.map((i) => (i.id === item.id ? { ...i, values } : i)))}
        />
        {canText && item.detail && item.detail.mode !== "none" && (
          <div className="space-y-2">
            <Label htmlFor="client-detail">Full description</Label>
            <Textarea
              id="client-detail"
              rows={6}
              value={item.detail.body}
              onChange={(e) =>
                update(items.map((i) => (i.id === item.id ? { ...i, detail: { ...item.detail!, body: e.target.value } } : i)))
              }
            />
          </div>
        )}
        {manage && (
          <div className="flex items-center gap-2 pt-2">
            {([-1, 1] as const).map((by) => (
              <Button
                key={by}
                type="button"
                variant="outline"
                disabled={index + by < 0 || index + by >= items.length}
                onClick={() => {
                  const next = [...items];
                  [next[index], next[index + by]] = [next[index + by], next[index]];
                  update(next);
                }}
              >
                {by < 0 ? <ArrowUp /> : <ArrowDown />} {by < 0 ? "Earlier" : "Later"}
              </Button>
            ))}
            <Button
              type="button"
              variant="ghost"
              className="ml-auto text-red-600 hover:text-red-600"
              disabled={items.length <= 1}
              onClick={() => {
                if (!confirm(`Remove “${itemTitle(fields, item)}” from this page?`)) return;
                update(items.filter((i) => i.id !== item.id));
                onOpenItem();
              }}
            >
              <Trash2 /> Remove
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {section.form && (canText || canImages) && (
        <InlineFormEditor
          value={section.form}
          onChange={(form) => onChange({ ...section, form })}
          contentOnly
          showImage={canImages}
        />
      )}
      {(entry.family !== "form" || !section.form) && main.length > 0 && (
        <ClientFields
          key={section.id}
          ai={ai}
          place={page && { id: `page:${page.slug}`.slice(0, 60), about: page.title.slice(0, 200) }}
          fields={main}
          values={section.values}
          album={canImages && section.values.album !== undefined}
          focusKey={hitField(main, section.values, hit)}
          onChange={(values) => onChange({ ...section, values })}
        />
      )}
      {!editable.length && !section.form && (
        <p className="text-sm text-neutral-500">This part of the page is managed by your web studio.</p>
      )}
      {groups.map((group) => {
        const items = collectionItems(section, entry, group);
        const manage = collectionEditable(section, entry, group);
        const rows = items.map((item) => ({
          item,
          fields: itemFields(entry, item, group.items[item.template]?.fields || [], section),
        }));
        if (!rows.some((row) => row.fields.length)) return null;
        const titles = rowTitles(rows);
        const sortable = manage && items.length > 1;
        // A photo gallery: the photos themselves, large, instead of a list of names.
        const tiles =
          sortable &&
          rows.every(
            ({ item, fields }) =>
              fields.some((f) => f.type === "image" && valueOf(f, item.values)) && !fields.some((f) => f.type === "heading" || (f.type === "textarea" && !isAlbum(f))),
          );
        return (
          <div key={group.id} className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {group.label} · {items.length}
              </h3>
              {manage && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={items.length >= (group.max ?? 30)}
                  onClick={() => {
                    // New card first: empty, never with the library's sample texts and photos.
                    const blank = newCollectionItem(entry, group, items[0]?.template ?? 0);
                    const links = entry.fields.filter((f) => f.type === "url").map((f) => f.key);
                    blank.values = Object.fromEntries(
                      Object.keys(blank.values).map((key) => [key, links.includes(key) ? (items[0]?.values[key] ?? "") : ""]),
                    );
                    if (items[0]?.values.album !== undefined) blank.values.album = "";
                    onChange({ ...section, collections: { ...section.collections, [group.id]: [blank, ...items] } });
                    setAdded(blank.id);
                    onOpenItem(blank.id);
                  }}
                >
                  <Plus /> Add
                </Button>
              )}
            </div>
            {tiles && <p className="text-sm text-neutral-500">Drag a photo to change the order, click to edit it.</p>}
            <div className={tiles ? "grid grid-cols-2 gap-2.5 min-[420px]:grid-cols-3" : "space-y-0.5"}>
              <SortableRows
                grid={tiles}
                id={`rows-${group.id}`}
                ids={items.map((i) => i.id)}
                onMove={(order) =>
                  onChange({ ...section, collections: { ...section.collections, [group.id]: order.map((id) => items.find((i) => i.id === id)!) } })
                }
              >
              {rows.map(({ item, fields }, index) => {
                const photo = fields.find((f) => f.type === "image" && valueOf(f, item.values));
                if (tiles && photo)
                  return <SortableTile key={item.id} id={item.id} name={titles[index]} number={index + 1} src={smallPhoto(valueOf(photo, item.values))} onOpen={() => onOpenItem(item.id)} />;
                const row = (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenItem(item.id)}
                    className={`flex items-center gap-3 rounded-lg p-2 text-left text-sm transition-colors hover:bg-[#f5f5f5] ${sortable ? "w-full" : "-mx-2 w-[calc(100%+16px)]"}`}
                  >
                    {photo ? (
                      <img
                        src={smallPhoto(valueOf(photo, item.values))}
                        alt=""
                        loading="lazy"
                        className="h-11 w-14 shrink-0 rounded-md bg-neutral-100 object-cover"
                      />
                    ) : null}
                    <span className="min-w-0 flex-1 truncate">{titles[index]}</span>
                    <ChevronRight className="size-4 shrink-0 text-neutral-400" />
                  </button>
                );
                return sortable ? (
                  <SortableRow key={item.id} id={item.id} name={titles[index]}>
                    {row}
                  </SortableRow>
                ) : (
                  row
                );
              })}
              </SortableRows>
            </div>
          </div>
        );
      })}
    </div>
  );
}

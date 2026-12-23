"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Blocks, ExternalLink, FileText, Globe, Monitor, Smartphone } from "lucide-react";
import { useAccess } from "@/components/admin/access-context";
import { useProject } from "@/lib/builder/client";
import { sectionInfo } from "@/lib/builder/section-info";
import { sharedBlocks } from "@/lib/builder/shared-blocks";
import { hasDraftChanges } from "@/lib/builder/workflows";
import { LOCALE_NAMES, pageHref, siteLanguages, translationFor } from "@/lib/builder/i18n";
import { confirmEditorLeave, usePageDraft } from "./use-page-draft";
import type { CmsPage, Project, Section } from "@/lib/builder/types";
import { SortableSections, SortableSection, SectionDragHandle } from "./sortable-sections";
import { Button } from "@/components/ui/button";
import { Select, SelectOption } from "@/components/ui/select";
import { Segmented } from "@/components/admin/admin-panel";
import { useSiteKey } from "@/components/admin/site-context";
import { cn } from "@/lib/utils";
import { SiteFrame } from "./site-frame";
import { ClientBlockEditor, smallPhoto, type EditorHit } from "./client-block-editor";
// The client's page editor (Vova, 2026-12-23: "easy and simple, nothing extra"): the real page on the
// left, a click on a text or photo opens its fields on the right. Drafts save themselves.

// The page at its real width, scaled down to the free space.
function PageView({
  project,
  sections,
  locale,
  phone,
  reveal,
  onSelect,
}: {
  project: Project;
  sections: Section[];
  locale: string;
  phone: boolean;
  reveal: { id: string; n: number } | null;
  onSelect?: (id: string, hit?: EditorHit) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const width = phone ? 390 : Math.max(1280, size.width);
  const scale = Math.min(1, phone ? size.height / 780 : size.width / width, size.width / width);
  return (
    <div ref={box} className="relative size-full overflow-hidden rounded-2xl bg-white">
      {size.width > 0 && (
        <div
          className="absolute top-0 origin-top-left"
          style={{
            width,
            height: size.height / scale,
            left: (size.width - width * scale) / 2,
            transform: `scale(${scale})`,
          }}
        >
          <SiteFrame
            project={project}
            sections={sections}
            locale={locale}
            className="block"
            reveal={reveal}
            onSelectSection={onSelect}
          />
        </div>
      )}
    </div>
  );
}

export function ClientPageEditor({ initial }: { initial: CmsPage }) {
  const { project } = useProject();
  const router = useRouter();
  const siteKey = useSiteKey();
  const [page, setPage] = useState(() => structuredClone(initial));
  // Parts that are the same on every page (chat, sign-in, search) are changed in Settings.
  const [shared] = useState(() => new Set(project ? sharedBlocks(project, initial.locale).map((s) => s.variant) : []));
  // A page that is one photo gallery ("our works") opens with its photos.
  const [open, setOpen] = useState<{ id: string; item?: string; hit?: EditorHit } | null>(() => {
    const own = initial.sections.filter((s) => !s.hidden && !shared.has(s.variant));
    const galleries = own.filter((s) => s.variant.startsWith("gallery-"));
    return own.length <= 2 && galleries.length === 1 ? { id: galleries[0].id } : null;
  });
  const [reveal, setReveal] = useState<{ id: string; n: number } | null>(null);
  const [phone, setPhone] = useState(false);
  // The preview keeps the project it started with: autosaves must not reload the picture.
  const [frameProject] = useState(project);
  // Typing reaches the preview after a short pause.
  const [shown, setShown] = useState(page.sections);
  useEffect(() => {
    const timer = setTimeout(() => setShown(page.sections), 450);
    return () => clearTimeout(timer);
  }, [page.sections]);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open?.hit) panel.current?.scrollTo({ top: 0 });
  }, [open]);
  // The studio is not bound by what the client may change.
  const { canDesign } = useAccess();
  const canEdit = canDesign || page.clientAccess?.edit !== false;
  const canPublish = canDesign || (canEdit && page.clientAccess?.publish !== false);
  const draft = usePageDraft(page, setPage, project, initial, canEdit);
  if (!project || !frameProject) return null;

  const locked = page.sections
    .filter((section) => !canEdit || (!canDesign && section.clientAccess?.reorder === false))
    .map((section) => section.id);
  const section = open && page.sections.find((s) => s.id === open.id);
  const languages = siteLanguages(project);
  const pages = project.pages.filter((p) => !p.deletedAt && p.locale === page.locale);
  const waiting = draft.dirty || hasDraftChanges(page);
  const status = !canEdit
    ? "This page is managed by your web studio"
    : draft.phase === "error"
      ? draft.notice
      : draft.dirty || draft.busy
        ? "Saving…"
        : waiting
          ? "Saved, not on the website yet"
          : "Everything is on the website";
  const show = (id: string) => setReveal((current) => ({ id, n: (current?.n || 0) + 1 }));

  return (
    <div className="admin-soft-lines flex flex-col gap-4 lg:h-[calc(100dvh-40px)]">
      <h1 className="sr-only">{page.title}</h1>
      <div className="flex flex-wrap items-center gap-3">
        {pages.length > 1 && (
          <div className="w-56">
          <Select
            aria-label="Page"
            value={page.slug}
            onValueChange={(slug) => {
              if (slug !== page.slug && confirmEditorLeave()) router.push(`/dashboard/pages/${slug}`);
            }}
          >
            {pages.map((p) => (
              <SelectOption key={p.id} value={p.slug}>
                {p.title}
              </SelectOption>
            ))}
          </Select>
          </div>
        )}
        {languages && (
          <Segmented
            onGrey
            className="max-w-full overflow-x-auto"
            active={page.locale}
            items={languages.enabled.flatMap((locale) => {
              const target = translationFor(project, page, locale);
              return target ? [[locale, LOCALE_NAMES[locale] || locale.toUpperCase(), `/dashboard/pages/${target.slug}`] as const] : [];
            })}
          />
        )}
        <Segmented
          onGrey
          className="max-lg:hidden"
          active={phone ? "phone" : "computer"}
          onSelect={(id) => setPhone(id === "phone")}
          items={[
            ["computer", <Monitor key="computer" className="size-4" aria-label="Computer view" />],
            ["phone", <Smartphone key="phone" className="size-4" aria-label="Phone view" />],
          ]}
        />
        <p
          role="status"
          className={cn("ml-auto text-sm", draft.phase === "error" ? "text-red-600" : "text-neutral-500")}
        >
          {status}
        </p>
        {canDesign && (
          <Button
            variant="outline"
            className="h-10 bg-white px-4"
            nativeButton={false}
            render={<Link href={`/dashboard/pages/${initial.slug}/build`} />}
          >
            <Blocks /> Builder
          </Button>
        )}
        <Button
          variant="outline"
          className="h-10 bg-white px-4"
          nativeButton={false}
          render={<a href={pageHref(project, siteKey, page)} target="_blank" rel="noreferrer" />}
        >
          <ExternalLink /> Open website
        </Button>
        {canPublish && (
          <Button
            className="h-10 px-5"
            disabled={draft.busy || !waiting}
            onClick={() => void draft.persist(true).catch(() => {})}
          >
            <Globe /> Publish
          </Button>
        )}
      </div>
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="h-[56dvh] min-h-0 lg:h-auto">
          <PageView
            project={frameProject}
            sections={shown}
            locale={page.locale}
            phone={phone}
            reveal={reveal}
            onSelect={canEdit ? (id, hit) => setOpen({ id, item: hit?.item, hit }) : undefined}
          />
        </div>
        <aside ref={panel} className="relative min-h-0 overflow-y-auto rounded-2xl bg-white p-5">
          {section ? (
            <div className="space-y-5">
              {!open?.item && (
                <Button type="button" variant="ghost" className="-ml-2 text-neutral-500" onClick={() => setOpen(null)}>
                  <ArrowLeft /> All parts of the page
                </Button>
              )}
              <h2 className="text-lg font-semibold">{sectionInfo(section, project.formDefinitions).title}</h2>
              {shared.has(section.variant) ? (
                <p className="text-base text-neutral-600">
                  This part is the same on every page.{" "}
                  <Link href="/dashboard/settings/shared" className="text-black underline underline-offset-4">
                    Change it in Settings
                  </Link>
                </p>
              ) : (
              <ClientBlockEditor
                page={{ slug: page.slug, title: page.title }}
                key={section.id}
                section={section}
                openItem={open?.item}
                hit={open?.hit}
                onOpenItem={(item) => setOpen({ id: section.id, item })}
                onChange={(next) =>
                  setPage((current) => ({
                    ...current,
                    sections: current.sections.map((s) => (s.id === next.id ? next : s)),
                  }))
                }
              />
              )}
            </div>
          ) : (
            <>
              <h2 className="text-lg font-semibold">Click what you want to change</h2>
              <p className="mt-1 text-sm text-neutral-500">
                Any text or photo on the page. Or choose a part of the page here.
              </p>
              <div className="mt-5 space-y-1">
                <SortableSections
                  sections={page.sections}
                  lockedIds={locked}
                  onChange={(sections) => setPage({ ...page, sections })}
                >
                  {page.sections.map((item, index) => {
                    if (item.hidden || shared.has(item.variant)) return null;
                    const info = sectionInfo(item, project.formDefinitions);
                    return (
                      <SortableSection key={item.id} section={item} plain disabled={locked.includes(item.id)}>
                        <div className="-mx-2 flex items-center gap-1 rounded-lg p-2 transition-colors hover:bg-[#f5f5f5]">
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => {
                              setOpen({ id: item.id });
                              show(item.id);
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            {info.photo ? (
                              <img
                                src={smallPhoto(info.photo)}
                                alt=""
                                className="h-12 w-16 shrink-0 rounded-md bg-neutral-100 object-cover"
                              />
                            ) : (
                              <span className="grid h-12 w-16 shrink-0 place-items-center rounded-md bg-neutral-100 text-neutral-400">
                                <FileText className="size-5" />
                              </span>
                            )}
                            <span className="min-w-0 flex-1 truncate text-sm font-medium">{info.title}</span>
                          </button>
                          {!locked.includes(item.id) && <SectionDragHandle index={index} />}
                        </div>
                      </SortableSection>
                    );
                  })}
                </SortableSections>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

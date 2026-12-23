"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Download, Palette, RefreshCw } from "lucide-react";
import { AdminPanel, iconButton, Segmented } from "@/components/admin/admin-panel";
import { Dialog, ErrorLine } from "@/components/admin/crm/crm-ui";
import { Button } from "@/components/ui/button";
import type { PhotoJob } from "@/lib/builder/gat/fit";
import { useProject } from "@/lib/builder/client";
import { productName } from "@/lib/builder/products/shared";
import { AI_SERVICE, AiPhotoWidget, useAiPhotos } from "./ai-photos";
import { catalogFetch, useCatalog } from "./use-catalog";

// Everything the website generated and paid for (Vova, 2026-12-24): the history is a place of its
// own, not a tab of the window where a new photo is made.
const euro = (n: number) => `€${n.toFixed(2)}`;

export function AiPhotoHistory() {
  const api = useAiPhotos();
  const { data, reload } = useCatalog();
  const { project } = useProject();
  const [jobs, setJobs] = useState<PhotoJob[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState("");
  const [busy, setBusy] = useState(false);
  const [style, setStyle] = useState(false);
  const [show, setShow] = useState("all");
  const load = useCallback(
    () =>
      catalogFetch<{ jobs: PhotoJob[] }>("/api/builder/gat?view=history").then(
        (d) => {
          setJobs(d.jobs);
          setError("");
        },
        (e) => setError(e instanceof Error ? e.message : "The list did not load. Please try again."),
      ),
    [],
  );
  useEffect(() => {
    if (api) void load();
  }, [api, load]);

  const locale = data?.locales[0] || "en";
  const products = data?.catalog.products ?? [];
  // What it was made for: a product or a page of the website.
  const nameOf = (id: string) => {
    if (id.startsWith("page:")) return project?.pages.find((p) => p.slug === id.slice(5))?.title || "Website page";
    const product = products.find((p) => p.id === id);
    return product ? productName(product, locale) : "";
  };
  const zone = project?.website?.timeZone || "UTC";
  const when = (at: string) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: zone });
  const shown = (jobs ?? []).filter((j) => show === "all" || (show === "used" ? j.used : !j.used && j.status === "ready"));
  const job = jobs?.find((j) => j.id === open);

  async function setMain(target: PhotoJob) {
    setBusy(true);
    setError("");
    try {
      await catalogFetch("/api/builder/gat", {
        method: "POST",
        body: JSON.stringify({ action: "import", url: target.file, name: nameOf(target.productId) || "ai-photo", productId: target.productId }),
      });
      setJobs((all) => all && all.map((j) => (j.id === target.id ? { ...j, used: true } : j)));
      setOpen("");
      void reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The photo was not saved. Please try again.");
    }
    setBusy(false);
  }

  if (api === "") return <AdminPanel title="AI content">AI content is not connected for this website.</AdminPanel>;
  return (
    <AdminPanel
      title="AI content"
      toolbar={
        <>
          <Segmented
            active={show}
            onSelect={setShow}
            items={[
              ["all", "All"],
              ["used", "Used"],
              ["free", "Not used"],
            ]}
          />
          {jobs && jobs.length > 0 && <span className="text-base text-neutral-600">Paid to {AI_SERVICE}: {euro(jobs.reduce((sum, j) => sum + j.price, 0))}</span>}
          <div className="ml-auto flex items-center gap-2.5">
            <Button variant="outline" className="h-11" onClick={() => setStyle(true)}>
              <Palette /> Photo style
            </Button>
            <button type="button" aria-label="Refresh" title="Refresh" className={iconButton} onClick={() => void load()}>
              <RefreshCw className="size-4" />
            </button>
          </div>
        </>
      }
    >
      {!job && <ErrorLine error={error} />}
      {!jobs && !error && <p className="text-base text-neutral-500">Loading…</p>}
      {jobs && !shown.length && (
        <p className="py-16 text-center text-base text-neutral-500">
          {jobs.length ? "Nothing here." : "Everything you make with AI appears here. "}
          {!jobs.length && (
            <Link href="/dashboard/catalog" className="text-black underline underline-offset-4">
              Open a product to make a photo
            </Link>
          )}
        </p>
      )}
      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {shown.map((j) => (
          <li key={j.id}>
            <button type="button" className="block w-full text-left" onClick={() => setOpen(j.id)}>
              <span className="grid aspect-square place-items-center overflow-hidden rounded-2xl bg-[#f5f5f5] text-sm text-neutral-500">
                {j.preview ? <img src={j.preview} alt="" loading="lazy" className="size-full object-cover" /> : j.status === "failed" ? "Did not work, not paid" : "Working…"}
              </span>
              <span className="mt-2.5 flex items-baseline justify-between gap-3">
                <span className="truncate text-base font-semibold">{nameOf(j.productId) || (j.kind === "video" ? "Video" : j.kind === "image" ? "Photo" : "File")}</span>
                <span className="text-base font-semibold">{j.price ? euro(j.price) : "Free"}</span>
              </span>
              <span className="mt-0.5 flex items-center gap-2 text-sm text-neutral-500">
                {when(j.at)}, {AI_SERVICE}
                {j.used && (
                  <span className="flex items-center gap-1 text-emerald-700">
                    <Check className="size-3.5" /> Used
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {job && (
        <Dialog title={nameOf(job.productId) || "Photo"} onClose={() => setOpen("")} wide>
          <ErrorLine error={error} />
          {job.kind === "video" ? (
            <video src={job.file} controls playsInline loop className="max-h-[60dvh] w-full rounded-2xl bg-[#f5f5f5] object-contain" />
          ) : (
            (job.preview || job.file) && <img src={job.kind === "image" ? job.file : job.preview} alt="" className="max-h-[60dvh] w-full rounded-2xl bg-[#f5f5f5] object-contain" />
          )}
          <p className="mt-4 text-base text-neutral-600">
            {when(job.at)}, {job.price ? euro(job.price) : "free"}, made by {AI_SERVICE}
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            {job.kind === "image" && job.status === "ready" && products.some((p) => p.id === job.productId) && (
              <Button className="h-11" disabled={busy} onClick={() => void setMain(job)}>
                {busy ? "Saving…" : "Make it the main photo"}
              </Button>
            )}
            {job.file && (
              <Button variant="outline" className="h-11" nativeButton={false} render={<a href={job.file} download target="_blank" rel="noreferrer" />}>
                <Download /> Download
              </Button>
            )}
          </div>
        </Dialog>
      )}
      {style && api && (
        <Dialog title="Photo style" onClose={() => setStyle(false)} wide>
          <AiPhotoWidget api={api} brand onError={setError} />
        </Dialog>
      )}
    </AdminPanel>
  );
}

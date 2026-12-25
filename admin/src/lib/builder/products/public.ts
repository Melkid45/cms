import "server-only";
import { stat } from "node:fs/promises";
import path from "node:path";
import { dataDirectory, readProject, siteDirectory } from "../server";
import { readRegistry } from "../sites";
import { publicProject } from "../workflows";
import type { Project } from "../types";
import { applyCatalog, keepCatalogInfo } from "./apply";
import { readCatalog } from "./store";

// The website as visitors (and the checkout) see it: stored pages + the product catalogue
// (products/apply.ts). Same shape as readProject(); use it wherever published pages are read
// for the public website.
export async function readSiteProject(siteId: string, siteKey?: string): Promise<Project> {
  const [project, catalog, key] = await Promise.all([
    readProject(siteId),
    readCatalog(siteId),
    siteKey ?? readRegistry().then((r) => r.sites.find((s) => s.id === siteId)?.key ?? ""),
  ]);
  return applyCatalog(project, catalog, key);
}

// The stored document holds every page's history (Zcena: 21 MB), reading it took about a second
// per visit. The published part is kept in memory while both files are unchanged: a save replaces
// the file, so the next visit reads it again. Shared by all requests: never change the result.
const kept = new Map<string, { stamp: string; project: Promise<Project> }>();
const KEEP = 40;
const stampOf = (file: string) =>
  stat(file, { bigint: true }).then(
    (s) => `${s.ino}:${s.mtimeNs}:${s.size}`,
    () => "none",
  );
const build = async (siteId: string, siteKey?: string) => {
  const project = await readSiteProject(siteId, siteKey);
  return withBorrowedMedia(siteId, keepCatalogInfo(project, publicProject(project)));
};
// A copied website still shows pictures of the website it was made from. Without their size there
// are no smaller copies for phones (responsive-image.ts), so the size comes from the first website.
async function withBorrowedMedia(siteId: string, project: Project): Promise<Project> {
  const wanted = new Map<string, Set<string>>();
  for (const [url, from] of JSON.stringify(project.pages).matchAll(/\/api\/builder\/media\/([a-z0-9]{1,40})\/[a-f0-9-]{36}/g))
    if (from !== siteId) wanted.set(from, (wanted.get(from) ?? new Set()).add(url));
  if (!wanted.size) return project;
  const known = new Set((await readRegistry()).sites.map((x) => x.id));
  const extra = await Promise.all(
    [...wanted].filter(([from]) => known.has(from)).map(async ([from, urls]) => (await readProject(from).catch(() => null))?.media?.filter((m) => urls.has(m.url)) ?? []),
  );
  return { ...project, media: [...(project.media ?? []), ...extra.flat()] };
}
// Development only: a change of the shared result is an error at once.
function freeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
}
// publicProject() of the above.
export async function readPublicProject(siteId: string, siteKey?: string): Promise<Project> {
  // With a database the document has no file to compare with.
  if (process.env.DATABASE_URL || process.env.VERCEL) return build(siteId, siteKey);
  const key = siteKey ?? (await readRegistry()).sites.find((s) => s.id === siteId)?.key ?? "";
  const id = `${siteId}:${key}`;
  const stamp = (await Promise.all([stampOf(path.join(siteDirectory(siteId), "project.json")), stampOf(path.join(dataDirectory, `catalog-${siteId}.json`))])).join("|");
  const found = kept.get(id);
  if (found?.stamp === stamp) return found.project;
  const project = build(siteId, key);
  kept.delete(id);
  kept.set(id, { stamp, project });
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  // A failed read is not kept.
  project.catch(() => kept.get(id)?.project === project && kept.delete(id));
  return process.env.NODE_ENV === "development" ? freeze(await project) : project;
}

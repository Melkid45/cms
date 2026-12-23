import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Identity } from "../access";
import { aiComplete, aiEnabled } from "../ai";
import { withDoc } from "../doc-store";
import { primaryDomain } from "../domains/store";
import { LOCALES, siteLanguages } from "../i18n";
import { packActive, packDoneForClient } from "../packs";
import { readSiteProject } from "../products/public";
import { readCatalog } from "../products/store";
import { parseJson } from "../seo/assistant";
import { LANGUAGE_NAME } from "../seo/assistant-prompts";
import { StoreError } from "../server";
import type { Project } from "../types";
import { connectionStatus } from "./accounts";
import { MAX_ITEMS, TOPIC_IDS, type AutoItem, type AutoOverview, type AutoPlan, type Topic } from "./auto-shared";
import { NETWORKS, suggestHashtags, trackedLink, words, type Network, type SourceOption } from "./shared";
import { sourceOptions } from "./sources";
import { createPost, listPosts, postStore } from "./store";

const store = <T>(siteId: string, fn: (plan: AutoPlan) => T | Promise<T>, write = true) =>
  withDoc<AutoPlan, T>(`social-plan:${siteId}`, () => ({ status: "none", items: [], postIds: [] }), fn, write);
type Site = { id: string; key: string };
const CLIENT_LIMIT = 3;

export const autoInput = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("prepare"),
      topics: z.array(z.enum(TOPIC_IDS as [Topic, ...Topic[]])).min(1).max(3),
      perWeek: z.union([z.literal(2), z.literal(3), z.literal(5)]),
      hour: z.union([z.literal(10), z.literal(13), z.literal(18)]),
      locale: z.enum(LOCALES),
      dates: z.array(z.iso.datetime({ offset: true })).min(1).max(MAX_ITEMS),
    })
    .strict(),
  z.object({ action: z.literal("answer"), ids: z.array(z.string().max(80)).min(1).max(MAX_ITEMS), status: z.enum(["pending", "yes", "no"]) }).strict(),
  z.object({ action: z.literal("edit"), id: z.string().max(80), text: z.string().trim().min(3).max(2000) }).strict(),
  z.object({ action: z.literal("start"), dates: z.array(z.iso.datetime({ offset: true })).min(1).max(MAX_ITEMS), networks: z.array(z.enum(NETWORKS)).min(1).max(3) }).strict(),
  z.object({ action: z.literal("again") }).strict(),
]);
type Input = z.infer<typeof autoInput>;

async function sources(site: Site) {
  const [project, catalog, domain] = await Promise.all([readSiteProject(site.id, site.key), readCatalog(site.id), primaryDomain(site.id)]);
  const goods = new Set(catalog.products.flatMap((p) => Object.values(p.pages)));
  const byTopic: Record<Topic, SourceOption[]> = { goods: [], works: [], about: [] };
  for (const option of sourceOptions(project, site.key, domain)) {
    const page = option.source.kind === "page";
    const product = option.source.type === "product" || (page && goods.has(option.source.pageId || ""));
    byTopic[product ? "goods" : page ? "about" : "works"].push(option);
  }
  // The same product is a page and a card: one post is enough.
  for (const topic of TOPIC_IDS) {
    const seen = new Set<string>();
    byTopic[topic] = byTopic[topic].filter((o) => {
      const id = `${o.locale}|${o.fields.title.toLowerCase()}`;
      return o.image && o.fields.title && !seen.has(id) && !!seen.add(id);
    });
  }
  return { project, byTopic };
}
const languagesOf = (project: Project) => siteLanguages(project)?.enabled ?? [project.pages.find((p) => p.id === project.layout.homePageId)?.locale || "en"];

export async function autoOverview(site: Site, identity: Identity): Promise<AutoOverview> {
  const [active, full, plan, posts, connections, { project, byTopic }] = await Promise.all([
    packActive(site.id, "autopost"),
    packDoneForClient(site.id, "autopost"),
    store(site.id, (p) => p, false),
    listPosts(site.id),
    connectionStatus(site.id),
    sources(site),
  ]);
  const mine = new Set(plan.postIds);
  const languages = languagesOf(project);
  const count = (topic: Topic) => new Set(byTopic[topic].map((o) => o.fields.title)).size;
  return {
    active: active || identity.role !== "client",
    watching: full && identity.role === "client",
    plan,
    posts: posts.filter((p) => mine.has(p.id)),
    connections,
    topics: { goods: count("goods"), works: count("works"), about: count("about") },
    languages,
    networks: connections.filter((c) => c.connected).map((c) => c.network),
  };
}

const clip = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value);
function plainPost(option: SourceOption) {
  const f = option.fields;
  const price = f.price.trim() && !f.description.includes(f.price.trim()) ? `${words(option.locale).price}: ${f.price.trim()}` : "";
  return [f.title.trim(), clip(f.description.trim(), 400), price].filter(Boolean).join("\n\n");
}
const numbers = (value: string) => (value.match(/\d[\d\s.,]*\d|\d/g) ?? []).map((n) => n.replace(/[\s.,]/g, ""));
// The AI only words what the website says: a text with an unknown number is not used.
async function write(options: SourceOption[], locale: string, brand: string) {
  const fallback = options.map(plainPost);
  if (!aiEnabled() || !options.length) return fallback;
  try {
    const answer = await aiComplete({
      system: [
        `You write social media posts for the small business "${brand}". One post for each item, in the language you are told.`,
        "2 to 4 short sentences: something useful or interesting about the item first, then the key facts, then a simple invitation to write or visit. Each post starts differently.",
        "Use only facts of the item. Never invent prices, discounts, deadlines, stock, results or promises. Items without a price may be past work: do not offer them for sale.",
        "Correct natural language, calm and friendly. No hashtags, no links, no emoji, no exclamation marks in a row, plain text.",
        'Answer with one JSON object only: {"posts":[{"id":1,"text":""}]}.',
      ].join("\n"),
      user: `LANGUAGE: ${LANGUAGE_NAME[locale] || locale}\n\n${options.map((o, i) => `ITEM ${i + 1}\nTitle: ${o.fields.title}\nAbout: ${clip(o.fields.description, 700)}\nPrice: ${o.fields.price || "-"}`).join("\n\n")}`,
      maxTokens: 4000,
      model: process.env.CMS_SEO_MODEL || "anthropic/claude-haiku-5.5",
      json: true,
    });
    const rows = (parseJson(answer.text) as { posts?: { id?: unknown; text?: unknown }[] }).posts;
    return options.map((option, i) => {
      const text = String(rows?.find((r) => Number(r.id) === i + 1)?.text ?? "").trim();
      const known = new Set(numbers(`${option.fields.title} ${option.fields.description} ${option.fields.price}`));
      return text.length > 30 && text.length <= 1500 && numbers(text).every((n) => known.has(n)) ? text : fallback[i];
    });
  } catch {
    return fallback;
  }
}
function checkDates(dates: string[]) {
  const times = dates.map((d) => Date.parse(d));
  if (times.some((t, i) => t < Date.now() + 60_000 || t > Date.now() + 120 * 86400000 || (i > 0 && t <= times[i - 1]))) throw new StoreError("Choose dates in the future.");
}

async function prepare(site: Site, input: Extract<Input, { action: "prepare" }>, client: boolean) {
  checkDates(input.dates);
  const day = new Date().toISOString().slice(0, 10);
  await store(site.id, (plan) => {
    const times = plan.prepared?.day === day ? plan.prepared.times : 0;
    if (client && times >= CLIENT_LIMIT) throw new StoreError("New posts were prepared several times today. Please try again tomorrow.", 429);
    plan.prepared = { day, times: times + 1 };
  });
  const [{ project, byTopic }, old] = await Promise.all([sources(site), listPosts(site.id)]);
  const used = new Map<string, number>();
  for (const post of old) {
    const title = (post.fields[post.sourceLocale]?.title || post.name).toLowerCase();
    used.set(title, (used.get(title) ?? 0) + 1);
  }
  const seenCount = (o: SourceOption) => used.get(o.fields.title.toLowerCase()) ?? 0;
  // What was not posted yet comes first; the topics take turns.
  const queues = input.topics.map((topic) => ({
    topic,
    list: byTopic[topic].filter((o) => o.locale === input.locale).sort((a, b) => seenCount(a) - seenCount(b)),
  }));
  const picked: { topic: Topic; option: SourceOption; image: string }[] = [];
  const images = new Set<string>();
  while (picked.length < input.dates.length && queues.some((q) => q.list.length))
    for (const queue of queues) {
      const option = queue.list.shift();
      if (!option || picked.length >= input.dates.length) continue;
      // Pages often share the first photo: take another one from the same page.
      const image = [option.image, ...option.images].find((url) => !images.has(url)) ?? option.image;
      images.add(image);
      picked.push({ topic: queue.topic, option, image });
    }
  if (!picked.length) throw new StoreError("Your website has nothing with a photo in this language yet. Choose another topic or language.", 409);
  const texts = await write(picked.map((p) => p.option), input.locale, project.brand.name);
  return store(site.id, (plan) => {
    plan.status = "review";
    plan.settings = { topics: input.topics, perWeek: input.perWeek, hour: input.hour, locale: input.locale };
    plan.items = picked.map(({ topic, option, image }, i): AutoItem => ({
      id: randomUUID(),
      at: input.dates[i],
      topic,
      sourceKey: option.key,
      title: option.fields.title,
      image,
      text: texts[i],
      status: "pending",
    }));
    return plan;
  });
}

async function start(site: Site, viewer: Identity, input: Extract<Input, { action: "start" }>) {
  checkDates(input.dates);
  // Taken out of the plan first: a double click cannot make the posts twice.
  const items = await store(site.id, (plan) => {
    if (plan.status !== "review") throw new StoreError("This plan has already started.", 409);
    if (plan.items.some((i) => i.status === "pending")) throw new StoreError("Some posts are still waiting for your answer.");
    const yes = plan.items.filter((i) => i.status === "yes");
    if (!yes.length) throw new StoreError("Say yes to at least one post.");
    if (input.dates.length < yes.length) throw new StoreError("Choose dates in the future.");
    plan.status = "on";
    return yes;
  });
  const made: string[] = [];
  try {
    const { project, byTopic } = await sources(site);
    const all = new Map(Object.values(byTopic).flat().map((o) => [o.key, o]));
    for (const [index, item] of items.entries()) {
      const option = all.get(item.sourceKey);
      if (!option) continue; // Deleted from the website meanwhile.
      const tags = suggestHashtags(project.brand.name, option.fields.title);
      const locale = option.locale as "lv";
      const post = await createPost(
        viewer,
        site.id,
        { source: option.source, sourceLocale: locale, languages: [locale], fields: { [locale]: option.fields } as Record<"lv", SourceOption["fields"]>, images: [item.image] },
        tags,
      );
      made.push(post.id);
      const text = [item.text, tags].filter(Boolean).join("\n\n");
      const captions: Record<Network, string> = { instagram: text, tiktok: text, facebook: [text, trackedLink(option.fields.link, "facebook")].filter(Boolean).join("\n\n") };
      await postStore(site.id, (data) => {
        const saved = data.posts.find((p) => p.id === post.id);
        if (saved) Object.assign(saved, { captions, networks: input.networks, scheduledAt: input.dates[index], status: "scheduled" });
      });
    }
  } catch (e) {
    await postStore(site.id, (data) => {
      data.posts = data.posts.filter((p) => !made.includes(p.id));
    });
    await store(site.id, (plan) => {
      plan.status = "review";
    });
    throw e;
  }
  return store(site.id, (plan) => {
    plan.items = [];
    plan.startedAt ??= new Date().toISOString();
    plan.postIds = [...made, ...plan.postIds].slice(0, 500);
    return plan;
  });
}

export async function autoCommand(site: Site, viewer: Identity, input: Input) {
  const client = viewer.role === "client";
  if (client && !(await packActive(site.id, "autopost"))) throw new StoreError("This is part of Autoposting (see Plans).", 402);
  if (client && (await packDoneForClient(site.id, "autopost"))) throw new StoreError("Our team is doing this for you.", 403);
  if (input.action === "prepare") return prepare(site, input, client);
  if (input.action === "start") return start(site, viewer, input);
  return store(site.id, (plan) => {
    if (input.action === "answer") for (const item of plan.items) if (input.ids.includes(item.id)) item.status = input.status;
    if (input.action === "edit") {
      const item = plan.items.find((i) => i.id === input.id);
      if (!item) throw new StoreError("This post is no longer in the plan.", 404);
      Object.assign(item, { text: input.text, status: "yes" });
    }
    if (input.action === "again") {
      // Posts that are already planned stay.
      plan.status = plan.postIds.length ? "on" : "none";
      plan.items = [];
    }
    return plan;
  });
}

"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { withSite } from "@/lib/builder/site-client";
import { NETWORKS } from "@/lib/builder/social/shared";
import { useProject } from "@/lib/builder/client";
import type { Project } from "@/lib/builder/types";
import { Button } from "@/components/ui/button";
import { BuyPack } from "../buy-pack";
import { api } from "../orders/shared";
import { HOURS, PER_WEEK } from "@/lib/builder/social/auto-shared";
import { NetworkLogo } from "./network-logo";
import styles from "./autopost-intro.module.css";

// Social posts before the package is bought (Vova, 2026-12-23): what the section is for, what you do
// in it and one button. No tabs, posts or network buttons that lead nowhere; those come with the package.
const STEPS = [
  ["You choose what and when", "Products, finished works or news, how many times a week and at what time. It takes a minute."],
  ["We prepare the posts", "Photos and texts come from your website. You say yes or no, or change a word."],
  ["They go out by themselves", "One post appears in all your networks on the right day, even when you are busy."],
];

// The demo's answers: three posts a week in the evening.
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const POST_DAYS = [0, 2, 4];
const Pick = ({ at, children }: { at?: number; children: React.ReactNode }) => (
  <span className={`${styles.option} ${at ? styles.picked : ""}`} style={at ? { animationDelay: `${at}s` } : undefined}>
    {children}
  </span>
);

function Demo({ photo, brand }: { photo?: string; brand: string }) {
  const picture = photo ? <img src={photo} alt="" className="size-full object-cover" /> : <span className="block size-full bg-gradient-to-br from-[#9db7f5] to-[#2f5bd3]" />;
  return (
    <div aria-hidden="true" className={styles.stage}>
      <div className={styles.scene}>
      <div className={`${styles.card} ${styles.plan}`}>
        <p className={styles.question}>What about?</p>
        <div className={styles.options}>
          <Pick at={0.9}>Products</Pick>
          <Pick at={1.4}>Finished works</Pick>
          <Pick>News</Pick>
        </div>
        <p className={styles.question}>How often?</p>
        <div className={styles.options}>
          {([2, 3, 5] as const).map((n) => (
            <Pick key={n} at={n === 3 ? 2.1 : undefined}>{PER_WEEK[n]}</Pick>
          ))}
        </div>
        <p className={styles.question}>What time?</p>
        <div className={styles.options}>
          {([10, 13, 18] as const).map((h) => (
            <Pick key={h} at={h === 18 ? 2.8 : undefined}>{HOURS[h].split(", ")[1]}</Pick>
          ))}
        </div>
        <div className={styles.days}>
          {WEEK.map((day, index) => (
            <span key={day} className={`${styles.day} ${POST_DAYS.includes(index) ? styles.picked : ""}`} style={{ animationDelay: `${3.3 + index * 0.08}s` }}>
              {day}
            </span>
          ))}
        </div>
      </div>
      <div className={`${styles.card} ${styles.post}`}>
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span className="grid size-6 place-items-center rounded-full bg-black text-xs text-white">{brand.slice(0, 1).toUpperCase()}</span>
          <span className="min-w-0 flex-1 truncate">{brand}</span>
          <span className="shrink-0 text-xs font-normal text-neutral-500">Wed, 18:00</span>
        </p>
        <span className={styles.photo}>{picture}</span>
        <span className={styles.line} />
        <span className={`${styles.line} ${styles.short}`} />
        <span className={styles.yes}>Yes, post it</span>
      </div>
      {NETWORKS.map((network, index) => (
        <span key={network} className={`${styles.copy} ${styles[`to${index}`]}`}>
          {picture}
        </span>
      ))}
      <div className={styles.networks}>
        {NETWORKS.map((network, index) => (
          <span key={network} className={styles.network}>
            <NetworkLogo network={network} className="size-12" />
            <span className={`${styles.done} ${styles[`done${index}`]}`}>
              <Check className="size-3.5" />
            </span>
          </span>
        ))}
      </div>
      </div>
    </div>
  );
}

// A photo of the client's own website: from a gallery, else the first photo of a page.
function demoPhoto(project: Project) {
  const sections = project.pages.filter((p) => !p.deletedAt).flatMap((p) => p.sections.filter((s) => !s.hidden));
  const photos = (list: typeof sections) =>
    list
      .flatMap((s) => [...Object.values(s.collections ?? {}).flat().map((i) => i.values), s.values])
      .flatMap((values) => Object.entries(values).filter(([key, value]) => key.startsWith("image") && value).map(([, value]) => value));
  return photos(sections.filter((s) => s.variant.startsWith("gallery")))[0] ?? photos(sections)[0];
}

export function AutopostIntro() {
  const { project } = useProject();
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    let live = true;
    api<{ mine: { autopost?: string } }>(withSite("/api/builder/packs")).then(({ mine }) => live && setPaused(mine.autopost === "paused"), () => {});
    return () => {
      live = false;
    };
  }, []);
  // Bought before, the wallet is empty: top up, no sales page.
  if (paused) return <BuyPack packId="autopost" steps={[]} first={0} onDone={() => location.reload()} />;
  return (
    <section className="w-full overflow-hidden rounded-[20px] bg-white">
      <div className="grid lg:min-h-[calc(100dvh-40px)] lg:grid-cols-2">
        <div className="flex flex-col justify-center p-6 sm:p-10 xl:px-16">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">Your social networks, done for you</h1>
          <p className="mt-3 max-w-xl text-base leading-7 text-neutral-600">Customers look at your Instagram before they call. Here your posts are prepared from your website and go out by themselves.</p>
          <ul className="mt-8 max-w-xl space-y-5">
            {STEPS.map(([title, text]) => (
              <li key={title} className="flex gap-3.5">
                <Check className="mt-1 size-5 shrink-0 text-[#2f5bd3]" />
                <span>
                  <span className="block text-base font-semibold">{title}</span>
                  <span className="mt-0.5 block text-base text-neutral-600">{text}</span>
                </span>
              </li>
            ))}
          </ul>
          <Button className="mt-9 h-12 self-start px-8 text-base" nativeButton={false} render={<Link href="/dashboard/plans/autopost" />}>
            Turn on Autoposting
          </Button>
        </div>
        <Demo photo={project ? demoPhoto(project) : undefined} brand={project?.brand.name || "Your website"} />
      </div>
    </section>
  );
}

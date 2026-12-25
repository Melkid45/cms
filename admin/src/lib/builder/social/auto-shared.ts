// Autoposting plan: a few questions once, the system prepares a month of posts, the client says yes
// or no. Client-safe. Server logic: social/auto.ts; API /api/builder/social/auto.
import type { ConnectionStatus, Network, SocialPost } from "./shared";

export const TOPICS = {
  goods: { name: "Products", text: "What you sell, with the price" },
  works: { name: "Our work", text: "Projects and photos from your website" },
  about: { name: "About us", text: "Services, delivery, how you work" },
} as const;
export type Topic = keyof typeof TOPICS;
export const TOPIC_IDS = Object.keys(TOPICS) as Topic[];
export const PER_WEEK = { 2: "Twice a week", 3: "Three times a week", 5: "Every working day" } as const;
export const HOURS = { 10: "Morning, 10:00", 13: "Lunch time, 13:00", 18: "Evening, 18:00" } as const;
// Weekdays (0 = Sunday) of the posts.
const DAYS: Record<number, number[]> = { 2: [2, 5], 3: [1, 3, 5], 5: [1, 2, 3, 4, 5] };
export const MAX_ITEMS = 12;

export interface AutoItem {
  id: string;
  at: string;
  topic: Topic;
  sourceKey: string;
  title: string;
  image: string;
  text: string;
  status: "pending" | "yes" | "no";
}
export interface AutoSettings {
  topics: Topic[];
  perWeek: 2 | 3 | 5;
  hour: 10 | 13 | 18;
  locale: string;
}
export interface AutoPlan {
  status: "none" | "review" | "on";
  settings?: AutoSettings;
  items: AutoItem[];
  startedAt?: string;
  // Posts made from approved plans.
  postIds: string[];
  // Prepared today, a limit for clients (paid AI).
  prepared?: { day: string; times: number };
}
export interface AutoOverview {
  active: boolean;
  watching: boolean;
  plan: AutoPlan;
  posts: SocialPost[];
  connections: ConnectionStatus[];
  topics: Record<Topic, number>;
  languages: string[];
  networks: Network[];
}
// Dates in the client's own time zone: call it in the browser.
export function planDates(perWeek: number, hour: number, count: number, from = new Date()) {
  const days = DAYS[perWeek] ?? DAYS[3];
  const out: string[] = [];
  const day = new Date(from);
  day.setHours(hour, 0, 0, 0);
  while (out.length < count) {
    day.setDate(day.getDate() + 1);
    if (days.includes(day.getDay())) out.push(day.toISOString());
  }
  return out;
}

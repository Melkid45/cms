"use client";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
// One question at a time (Vova, 2026-12-23): a short title, one plain sentence why, one main button.
export function Flow({
  steps,
  at,
  title,
  why,
  children,
}: {
  steps?: string[];
  at?: number;
  title: string;
  why?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="w-full">
      {steps && at !== undefined && (
        <ol className="mb-5 flex gap-2" aria-label="Progress">
          {steps.map((step, index) => (
            <li key={step} className="flex-1" aria-current={index === at ? "step" : undefined}>
              <span className={cn("block h-1.5 rounded-full", index <= at ? "bg-[#2f5bd3]" : "bg-neutral-300/70")} />
              <span className={cn("mt-2 block text-xs", index === at ? "font-medium text-black" : "text-neutral-500 max-sm:hidden")}>{step}</span>
            </li>
          ))}
        </ol>
      )}
      <section className="rounded-[20px] bg-white p-6 sm:p-10 lg:min-h-[calc(100dvh-140px)]">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
        {why && <div className="mt-2 max-w-xl text-base leading-7 text-neutral-600">{why}</div>}
        {children && <div className="mt-7">{children}</div>}
      </section>
    </div>
  );
}
// A big choice card.
export function Choice({
  selected,
  onSelect,
  title,
  text,
  value,
  name,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  text: string;
  value: string;
  name: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-4 rounded-2xl bg-[#f5f5f5] p-5 transition-colors has-checked:bg-[#e8eefc]">
      <input type="radio" name={name} checked={selected} onChange={onSelect} className="size-5 shrink-0 accent-[#2f5bd3]" />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold">{title}</span>
        <span className="mt-0.5 block text-sm text-neutral-600">{text}</span>
      </span>
      <span className="text-lg font-semibold">{value}</span>
    </label>
  );
}
export const Alert = ({ text }: { text: string }) =>
  text ? (
    <p role="alert" className="mt-4 text-sm text-red-600">
      {text}
    </p>
  ) : null;

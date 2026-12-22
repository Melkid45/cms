"use client";
import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
export function EditorDisclosure({
  title,
  children,
  defaultOpen = false,
  className,
  open: controlledOpen,
  onOpenChange,
}: {
  title: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [internalOpen, setOpen] = useState(defaultOpen);
  const open = controlledOpen ?? internalOpen;
  const id = useId();
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-neutral-200 bg-white",
        open && "border-neutral-300",
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open);
          onOpenChange?.(!open);
        }}
        className={cn(
          "flex w-full items-center justify-between gap-4 px-4 py-4 text-left text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-neutral-500",
          open
            ? "bg-neutral-200 text-neutral-950 hover:bg-neutral-200/80"
            : "bg-neutral-100 text-neutral-800 hover:bg-neutral-200/70",
        )}
      >
        <span className="min-w-0">{title}</span>
        <span
          aria-hidden="true"
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors",
            open ? "bg-neutral-900 text-white" : "bg-white text-neutral-600",
          )}
        >
          <ChevronDown
            className={cn(
              "size-4 transition-transform duration-200 motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </span>
      </button>
      <div
        id={id}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="border-t border-neutral-200 bg-white p-4">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

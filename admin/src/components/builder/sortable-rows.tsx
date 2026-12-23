"use client";
/* eslint-disable @next/next/no-img-element */
import { GripVertical } from "lucide-react";
import { closestCenter, DndContext, KeyboardSensor, MouseSensor, PointerSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";

// Cards of a block in the client's editor: rows are dragged by the handle on the left (mouse, finger,
// keyboard), photo tiles as a whole (a finger holds the photo for a moment, so the page still scrolls;
// with the keyboard "Earlier / Later" in the opened photo does the same).
export function SortableRows({ id, grid, ids, onMove, children }: { id: string; grid?: boolean; ids: string[]; onMove: (order: string[]) => void; children: React.ReactNode }) {
  const whole = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );
  const handle = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  return (
    <DndContext
      id={id}
      sensors={grid ? whole : handle}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) onMove(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
      }}
    >
      <SortableContext items={ids} strategy={grid ? rectSortingStrategy : verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

export function SortableRow({ id, name, children }: { id: string; name: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("relative flex items-center gap-1 rounded-lg", isDragging && "z-10 bg-white shadow-[0_6px_24px_rgb(0_0_0/0.14)]")}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Move ${name}`}
        className="-ml-2 grid h-11 w-7 shrink-0 cursor-grab touch-none place-items-center rounded-md text-neutral-400 hover:text-neutral-700 active:cursor-grabbing"
      >
        <GripVertical className="size-4" />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function SortableTile({ id, name, number, src, onOpen }: { id: string; name: string; number: number; src: string; onOpen: () => void }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...listeners}
      onClick={onOpen}
      aria-label={`${number}. ${name}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("relative block aspect-square w-full cursor-grab touch-manipulation overflow-hidden rounded-2xl bg-neutral-100 select-none", isDragging && "z-10 cursor-grabbing shadow-[0_10px_32px_rgb(0_0_0/0.28)]")}
    >
      <img src={src} alt="" loading="lazy" draggable={false} className="size-full object-cover [-webkit-touch-callout:none]" />
      <span className="absolute top-2 left-2 grid h-6 min-w-6 place-items-center rounded-full bg-black px-1.5 text-xs font-medium text-white">{number}</span>
    </button>
  );
}

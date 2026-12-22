"use client";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sectionInfo } from "@/lib/builder/section-info";
import type { CmsPage, Section } from "@/lib/builder/types";
import { defaultSectionAccess } from "@/lib/builder/section-info";
import { Switch } from "@/components/ui/switch";
import { EditorDisclosure } from "./editor-disclosure";
function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4 text-sm">
      <span>{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
export function SectionClientAccess({
  section,
  onChange,
}: {
  section: Section;
  onChange: (section: Section) => void;
}) {
  const access = section.clientAccess || defaultSectionAccess;
  return (
    <div className="space-y-5">
      <Toggle
        label="Edit text and links"
        checked={access.text}
        onChange={(text) =>
          onChange({ ...section, clientAccess: { ...access, text } })
        }
      />
      <Toggle
        label="Change images and alt text"
        checked={access.images}
        onChange={(images) =>
          onChange({ ...section, clientAccess: { ...access, images } })
        }
      />
      <Toggle
        label="Move this section"
        checked={access.reorder}
        onChange={(reorder) =>
          onChange({ ...section, clientAccess: { ...access, reorder } })
        }
      />
    </div>
  );
}
export function PageClientAccess({
  page,
  onChange,
}: {
  page: CmsPage;
  onChange: (change: Partial<CmsPage>) => void;
}) {
  const access = page.clientAccess || { edit: true, publish: true };
  return (
    <EditorDisclosure title="Client access">
      <div className="space-y-4">
        <Toggle
          label="Edit this page"
          checked={access.edit}
          onChange={(edit) => onChange({ clientAccess: { ...access, edit } })}
        />
        <Toggle
          label="Publish changes"
          checked={access.publish}
          onChange={(publish) =>
            onChange({ clientAccess: { ...access, publish } })
          }
        />
      </div>
    </EditorDisclosure>
  );
}

export function SectionPermissionsDialog({
  section,
  onClose,
  onChange,
}: {
  section?: Section;
  onClose: () => void;
  onChange: (section: Section) => void;
}) {
  return (
    <Dialog.Root
      open={!!section}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-6 shadow-xl transition-[opacity,scale] duration-200 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="font-semibold">
                Client permissions
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-neutral-500">
                {section ? sectionInfo(section).title : ""}
              </Dialog.Description>
            </div>
            <Dialog.Close
              render={<Button type="button" variant="ghost" size="icon-sm" />}
              aria-label="Close permissions"
            >
              <X />
            </Dialog.Close>
          </div>
          {section && (
            <SectionClientAccess section={section} onChange={onChange} />
          )}
          <div className="mt-6 flex justify-end">
            <Dialog.Close render={<Button type="button" />}>Done</Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

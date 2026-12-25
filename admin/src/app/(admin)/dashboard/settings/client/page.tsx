"use client";
import { useEffect, useState } from "react";
import { Building2, ImageIcon, Inbox } from "lucide-react";
import { useProject } from "@/lib/builder/client";
import type {
  WebsiteSettings,
  FormSettings,
  Project,
} from "@/lib/builder/types";
import { MediaPicker } from "@/components/builder/media-picker";
import { useWorkspace } from "@/components/admin/site-context";
import { Segmented } from "@/components/admin/admin-panel";
import { AdminPanel } from "@/components/admin/admin-panel";
import { HostingReadiness } from "@/components/admin/hosting-readiness";
import { SmtpSettings } from "@/components/admin/smtp-settings";
import { FormMessageFields } from "@/components/admin/form-messages";
import { useAccess } from "@/components/admin/access-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectOption } from "@/components/ui/select";
type Draft = {
  name: string;
  logo: string;
  footerLogo: string;
  favicon: string;
  website: WebsiteSettings;
  forms: FormSettings;
};
export default function ClientSettings() {
  const { project, error } = useProject();
  const workspace = useWorkspace();
  return project ? (
    <WebsiteSettingsEditor
      key={workspace?.site?.id || "default"}
      project={project}
    />
  ) : (
    <p>{error || "Loading settings…"}</p>
  );
}
function WebsiteSettingsEditor({ project }: { project: Project }) {
  const { isOwner } = useAccess();
  const [tab, setTab] = useState("general");
  useEffect(() => {
    const sync = () => {
      const target = window.location.hash.slice(1);
      setTab(["contacts", "email"].includes(target) ? target : "general");
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const { save } = useProject();
  const [draft, setDraft] = useState<Draft | null>(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const defaults = (project: Project): Draft => ({
    name: project.brand.name,
    logo: project.brand.logo,
    footerLogo: project.brand.footerLogo,
    favicon: project.brand.favicon || "",
    website: project.website || {
      url: "",
      contactEmail: "",
      phone: "",
      address: "",
      timeZone: "UTC",
    },
    forms: project.forms || {
      enabled: true,
      recipient: "",
      successMessage: "Thank you. Your message has been received.",
    },
  });
  const value = draft || defaults(project);
  const patch = (data: Partial<Draft>) => {
    setDraft((current) => ({ ...(current || defaults(project)), ...data }));
    setNotice("");
  };
  const website = (data: Partial<WebsiteSettings>) =>
    patch({ website: { ...value.website, ...data } });
  return (
    <AdminPanel title="Website settings" className="space-y-6">
      <Segmented items={[["general", "General"], ["contacts", "Contacts"], ["email", "Email"]]} active={tab} onSelect={(target) => { setTab(target); window.history.replaceState(null, "", `#${target}`); }} className="w-full sm:w-fit" />
      <form
        className="space-y-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setNotice("");
          try {
            await save({
              ...project,
              brand: {
                ...project.brand,
                name: value.name,
                logo: value.logo,
                footerLogo: value.footerLogo,
                ...(isOwner ? { favicon: value.favicon } : {}),
              },
              website: value.website,
              forms: value.forms,
            });
            setDraft(null);
            setNotice("Website settings saved.");
          } catch (e) {
            setNotice(
              e instanceof Error ? e.message : "Could not save settings.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <section hidden={tab !== "general"} className="rounded-xl border bg-white">
          <div className="flex items-center gap-3 border-b border-neutral-100 p-6">
            <Building2 className="size-5 text-neutral-500" />
            <div>
              <h2 className="font-semibold">General</h2>

            </div>
          </div>
          <div className="grid gap-5 p-6 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="website-name">Website name</Label>
              <Input
                id="website-name"
                value={value.name}
                maxLength={100}
                required
                onChange={(e) => patch({ name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="website-url">Public website URL</Label>
              <Input
                id="website-url"
                type="url"
                value={value.website.url}
                onChange={(e) => website({ url: e.target.value })}
                placeholder="https://example.com"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="website-timezone">Time zone</Label>
              <Select
                id="website-timezone"
                value={value.website.timeZone}
                onValueChange={(timeZone) => website({ timeZone })}
              >
                {[
                  ...new Set([
                    value.website.timeZone,
                    "UTC",
                    "Europe/London",
                    "Europe/Berlin",
                    "Europe/Moscow",
                    "Asia/Omsk",
                    "America/New_York",
                  ]),
                ].map((zone) => (
                  <SelectOption key={zone} value={zone}>
                    {zone.replaceAll("_", " ")}
                  </SelectOption>
                ))}
              </Select>

            </div>
          </div>
        </section>
        <section hidden={tab !== "contacts"} className="rounded-xl border bg-white">
          <h2 className="p-6 font-semibold">Contacts</h2>
          <div className="grid gap-5 p-6 pt-0 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="contact-email">Contact email</Label>
              <Input
                id="contact-email"
                type="email"
                value={value.website.contactEmail}
                onChange={(e) => website({ contactEmail: e.target.value })}
                placeholder="hello@example.com"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contact-phone">Phone number</Label>
              <Input
                id="contact-phone"
                type="tel"
                maxLength={100}
                value={value.website.phone}
                onChange={(e) => website({ phone: e.target.value })}
                placeholder="+44 20 7946 0000"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="contact-address">Address</Label>
              <Textarea
                id="contact-address"
                rows={2}
                maxLength={1000}
                value={value.website.address}
                onChange={(e) => website({ address: e.target.value })}
                placeholder="Street, city, country"
              />
            </div>
          </div>
        </section>
        <section hidden={tab !== "general"} className="rounded-xl border bg-white">
          <h2 className="flex items-center gap-3 border-b border-neutral-100 p-6 font-semibold">
            <ImageIcon className="size-5 text-neutral-500" />
            Website logos
          </h2>
          <div className="grid gap-6 p-6 md:grid-cols-2">
            <div className="space-y-3">
              <Label>Header logo</Label>
              <MediaPicker
                value={value.logo}
                onChange={(logo) => {
                  patch({ logo });
                }}
              />
            </div>
            <div className="space-y-3">
              <Label>Footer logo</Label>
              <MediaPicker
                value={value.footerLogo}
                onChange={(footerLogo) => patch({ footerLogo })}
              />
            </div>
            {isOwner && (
              <div className="space-y-3">
                <Label>Favicon</Label>
                <MediaPicker value={value.favicon} onChange={(favicon) => patch({ favicon })} />
              </div>
            )}
          </div>
        </section>
        <section hidden={tab !== "email"} className="rounded-xl border bg-white">
          <h2 className="flex items-center gap-3 border-b border-neutral-100 p-6 font-semibold">
            <Inbox className="size-5 text-neutral-500" />
            Website enquiries
          </h2>
          <div className="space-y-5 p-6">
            <div className="flex items-center justify-between gap-5">
              <div>
                <Label htmlFor="forms-enabled">Accept enquiries</Label>

              </div>
              <Switch
                id="forms-enabled"
                checked={value.forms.enabled}
                onCheckedChange={(enabled) =>
                  patch({ forms: { ...value.forms, enabled } })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="recipient">Enquiry recipient</Label>
              <Input
                id="recipient"
                type="email"
                value={value.forms.recipient}
                onChange={(e) =>
                  patch({
                    forms: { ...value.forms, recipient: e.target.value },
                  })
                }
                placeholder="inbox@example.com"
              />
              <p className="text-xs text-neutral-400">
                Enquiries are always saved in Inbox, even if email delivery
                fails.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="form-success">Confirmation message</Label>
              <Textarea
                id="form-success"
                rows={2}
                required
                maxLength={500}
                value={value.forms.successMessage}
                onChange={(e) =>
                  patch({
                    forms: { ...value.forms, successMessage: e.target.value },
                  })
                }
              />
            </div>
            <FormMessageFields
              project={project}
              forms={value.forms}
              onChange={(forms) => patch({ forms })}
            />
          </div>
        </section>
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save changes"}
          </Button>
          <p role="status" className="text-sm">
            {notice}
          </p>
        </div>
      </form>
      <div hidden={tab !== "email"}><SmtpSettings /></div>
      {isOwner && tab === "general" && (
        <details className="border-t pt-5">
          <summary className="cursor-pointer text-sm font-semibold">
            Hosting readiness
          </summary>
          <div className="pt-5">
            <HostingReadiness />
          </div>
        </details>
      )}
    </AdminPanel>
  );
}

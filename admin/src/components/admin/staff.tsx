"use client";
import { useEffect, useState } from "react";
import { Copy, Plus, RefreshCw } from "lucide-react";
import { AREA_TEXT, STAFF_AREAS, type StaffArea } from "@/lib/builder/staff-areas";
import type { StaffMember } from "@/lib/builder/staff";
import { withSite } from "@/lib/builder/site-client";
import { AdminPanel, subPanel } from "@/components/admin/admin-panel";
import { SmallDialog } from "@/components/admin/small-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Staff of the website: who works with what. Every person signs in with their own e-mail.
async function call(method: string, body?: unknown): Promise<StaffMember[]> {
  const response = await fetch(withSite("/api/builder/staff"), {
    method,
    cache: "no-store",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}
// Easy to dictate: no look-alike letters.
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const newPassword = () => {
  const limit = 256 - (256 % LETTERS.length);
  const out: string[] = [];
  while (out.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < limit && out.length < 16) out.push(LETTERS[b % LETTERS.length]);
  return out.join("").replace(/(.{4})(?=.)/g, "$1-");
};

function Areas({ value, onChange }: { value: StaffArea[]; onChange: (value: StaffArea[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm text-neutral-600">Works with</legend>
      <div className="grid gap-2">
        {STAFF_AREAS.map((area) => {
          const on = value.includes(area);
          return (
            <label key={area} className={cn("flex cursor-pointer items-start gap-3 rounded-2xl px-4 py-3", on ? "bg-[#e8eefc]" : "bg-[#f5f5f5] hover:bg-[#efefef]")}>
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-black" checked={on} onChange={() => onChange(on ? value.filter((a) => a !== area) : [...value, area])} />
              <span>
                <span className="block text-sm font-medium">{AREA_TEXT[area].name}</span>
                <span className="block text-sm text-neutral-600">{AREA_TEXT[area].text}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
function PasswordField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div>
      <label htmlFor="staff-password" className="mb-1.5 block text-sm text-neutral-600">
        Password
      </label>
      <div className="flex gap-2">
        <Input id="staff-password" className="h-11" autoComplete="off" minLength={12} maxLength={256} value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" aria-label="Another password" title="Another password" className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#f5f5f5] hover:bg-[#efefef]" onClick={() => onChange(newPassword())}>
          <RefreshCw className="size-4" />
        </button>
      </div>
    </div>
  );
}
type Login = { name: string; email: string; password: string };

function Person({ person, onClose, onSaved }: { person: StaffMember | null; onClose: () => void; onSaved: (list: StaffMember[], login?: Login) => void }) {
  const [name, setName] = useState(person?.name ?? "");
  const [email, setEmail] = useState(person?.email ?? "");
  const [areas, setAreas] = useState<StaffArea[]>(person?.areas ?? []);
  const [password, setPassword] = useState(() => (person ? "" : newPassword()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);
  async function run(method: string, body: Record<string, unknown>, login?: Login) {
    setBusy(true);
    setError("");
    try {
      onSaved(await call(method, body), login);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }
  const save = () => {
    const login = password ? { name: name.trim(), email: email.trim(), password } : undefined;
    void run(person ? "PATCH" : "POST", person ? { id: person.id, name, areas, ...(password ? { password } : {}) } : { name, email: email.trim(), password, areas }, login);
  };
  return (
    <SmallDialog title={person ? person.name : "New person"} onClose={onClose}>
      <form
        className="-mx-1 max-h-[70vh] space-y-4 overflow-y-auto px-1"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div>
          <label htmlFor="staff-name" className="mb-1.5 block text-sm text-neutral-600">
            Name
          </label>
          <Input id="staff-name" className="h-11" required maxLength={100} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {person ? (
          <p className="text-sm text-neutral-600">Signs in with {person.email}</p>
        ) : (
          <div>
            <label htmlFor="staff-email" className="mb-1.5 block text-sm text-neutral-600">
              Email
            </label>
            <Input id="staff-email" type="email" className="h-11" required maxLength={254} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        )}
        <Areas value={areas} onChange={setAreas} />
        {person && !password ? (
          <Button type="button" variant="outline" className="h-11" onClick={() => setPassword(newPassword())}>
            New password
          </Button>
        ) : (
          <PasswordField value={password} onChange={setPassword} />
        )}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <Button type="submit" className="h-11 w-full" disabled={busy || !areas.length || !name.trim()}>
          {person ? "Save" : "Add"}
        </Button>
        {person && (
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-11 flex-1" disabled={busy} onClick={() => void run("PATCH", { id: person.id, disabled: !person.disabled })}>
              {person.disabled ? "Let in again" : "Stop access"}
            </Button>
            <Button type="button" variant="ghost" className="h-11 flex-1 text-red-700" disabled={busy} onClick={() => (sure ? void run("DELETE", { id: person.id }) : setSure(true))}>
              {sure ? "Yes, delete" : "Delete"}
            </Button>
          </div>
        )}
      </form>
    </SmallDialog>
  );
}

export function StaffScreen() {
  const [people, setPeople] = useState<StaffMember[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<StaffMember | "new" | null>(null);
  const [login, setLogin] = useState<Login | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    call("GET").then(
      (list) => live && setPeople(list),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, []);
  const address = typeof window === "undefined" ? "" : `${window.location.origin}/login`;
  return (
    <AdminPanel
      title="Staff"
      toolbar={
        <>
          <p className="min-w-0 flex-1 basis-60 text-sm text-neutral-600">Everybody signs in with their own email and sees only what you choose.</p>
          <Button className="h-11" onClick={() => setOpen("new")}>
            <Plus className="size-4" /> Add a person
          </Button>
        </>
      }
    >
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {login && (
        <div className={cn(subPanel, "mb-4 p-5 text-sm")}>
          <p className="font-semibold">Send this to {login.name}. The password is not shown again.</p>
          <p className="mt-2 whitespace-pre-line [overflow-wrap:anywhere]">{`${address}\n${login.email}\n${login.password}`}</p>
          <div className="mt-3 flex gap-2">
            <Button
              className="h-11"
              onClick={() =>
                void navigator.clipboard.writeText(`${address}\n${login.email}\n${login.password}`).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                })
              }
            >
              <Copy className="size-4" /> {copied ? "Copied" : "Copy"}
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setLogin(null)}>
              Close
            </Button>
          </div>
        </div>
      )}
      {people?.length === 0 && <p className="text-sm text-neutral-600">Nobody yet. Add a courier, a manager or a person who writes posts.</p>}
      <ul className="grid gap-3">
        {people?.map((person) => (
          <li key={person.id}>
            <button type="button" className={cn(subPanel, "flex w-full flex-wrap items-center gap-x-4 gap-y-1 p-4 text-left hover:bg-[#efefef]")} onClick={() => setOpen(person)}>
              <span className="min-w-0 flex-1 basis-48">
                <span className="block font-medium">{person.name}</span>
                <span className="block text-sm text-neutral-600 [overflow-wrap:anywhere]">{person.email}</span>
              </span>
              <span className="text-sm text-neutral-700">{person.disabled ? "No access" : person.areas.map((a) => AREA_TEXT[a].name).join(", ")}</span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <Person
          person={open === "new" ? null : open}
          onClose={() => setOpen(null)}
          onSaved={(list, fresh) => {
            setPeople(list);
            setOpen(null);
            setLogin(fresh ?? null);
          }}
        />
      )}
    </AdminPanel>
  );
}

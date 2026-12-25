"use client";
import { useEffect, useState } from "react";
import { withSite } from "@/lib/builder/site-client";
import type { WhatsAppStatus } from "@/lib/builder/whatsapp";
import { subPanel } from "@/components/admin/admin-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// The shop connects its own WhatsApp number (BUILDER.md → Order flow).
async function call(method?: string, body?: unknown): Promise<WhatsAppStatus> {
  const response = await fetch(withSite("/api/builder/whatsapp"), {
    cache: "no-store",
    ...(method ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "This did not work. Please try again.");
  return data as WhatsAppStatus;
}
const FIELDS = [
  ["phoneId", "Phone number ID"],
  ["businessId", "WhatsApp Business Account ID"],
  ["token", "Access token"],
  ["pin", "PIN, only if the number already has one"],
] as const;
const empty = { phoneId: "", businessId: "", token: "", pin: "" };

export function WhatsAppConnect() {
  const [state, setState] = useState<WhatsAppStatus | null>(null);
  const [draft, setDraft] = useState(empty);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    call().then(setState, (e: Error) => setError(e.message));
  }, []);
  async function run(method?: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      setState(await call(method, body));
      setDraft(empty);
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "This did not work. Please try again.");
    }
    setBusy(false);
  }
  return (
    <section className={cn(subPanel, "min-w-0 p-5")}>
      <h2 className="text-base font-semibold">WhatsApp from your number</h2>
      <p className="mt-1 text-sm text-neutral-600">
        The buyer gets every step in WhatsApp. Meta charges you for each message. Until you connect a number, the checkout does not offer WhatsApp.
      </p>
      {state?.connected && (
        <div className="mt-4 text-sm">
          <p className="font-medium">{[state.name, state.number].filter(Boolean).join(", ")}</p>
          <p className="mt-1 text-neutral-600">
            {state.ready
              ? "Connected. Buyers can choose WhatsApp when they order."
              : state.refused
                ? "Meta did not accept some of the texts. Open WhatsApp Manager, Message templates, to see why."
                : "Connected. Meta is checking the texts of the messages, this can take a day. After that the checkout offers WhatsApp by itself."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button className="h-11 px-5" disabled={busy} onClick={() => void run()}>
              Check again
            </Button>
            <Button variant="outline" className="h-11 border-0 px-5" disabled={busy} onClick={() => void run("DELETE")}>
              Disconnect
            </Button>
          </div>
        </div>
      )}
      {state && !state.connected && !open && (
        <Button className="mt-4 h-11 px-5" onClick={() => setOpen(true)}>
          Connect WhatsApp
        </Button>
      )}
      {state && !state.connected && open && (
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run("PUT", draft);
          }}
        >
          <p className="text-sm text-neutral-600">You need a phone number that is not used in WhatsApp now, and a Facebook account of your company.</p>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>
              Open{" "}
              <a className="underline" href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">
                Meta for Developers
              </a>
              , press Create app and choose “Connect with customers through WhatsApp”.
            </li>
            <li>In the app open API Setup, add your phone number and confirm it with the code from the SMS or call.</li>
            <li>Copy the Phone number ID and the WhatsApp Business Account ID from the same page.</li>
            <li>
              Open{" "}
              <a className="underline" href="https://business.facebook.com/settings/system-users" target="_blank" rel="noreferrer">
                Business settings, System users
              </a>
              . Add a user and give it full control of the app and of the WhatsApp account.
            </li>
            <li>Press Generate token, choose the longest expiration, and tick business_management, whatsapp_business_management and whatsapp_business_messaging.</li>
            <li>In WhatsApp Manager add your payment card. Meta takes the money for the messages from it.</li>
          </ol>
          {FIELDS.map(([key, label]) => (
            <label key={key} className="block min-w-0">
              <span className="text-sm text-neutral-600">{label}</span>
              <Input
                className="mt-1.5 h-11 bg-white"
                autoComplete="off"
                type={key === "token" ? "password" : "text"}
                inputMode={key === "token" ? undefined : "numeric"}
                maxLength={key === "token" ? 600 : key === "pin" ? 6 : 25}
                required={key !== "pin"}
                value={draft[key]}
                onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
              />
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11 px-5" disabled={busy}>
              {busy ? "Checking…" : "Connect"}
            </Button>
            <Button type="button" variant="outline" className="h-11 border-0 px-5" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {(error || state?.error) && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error || state?.error}
        </p>
      )}
    </section>
  );
}

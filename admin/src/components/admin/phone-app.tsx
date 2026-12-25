"use client";
import { useEffect, useState } from "react";
import { Bell, Check } from "lucide-react";
import { currentPush, pushSupported, testPush, turnOffPush, turnOnPush } from "@/lib/builder/push-client";
import { appHasLock, inPhoneApp, setAppLock, watchAppLock, type AppLock } from "./phone-bridge";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { AdminPanel, Segmented } from "./admin-panel";

interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
}
type Phone = "iphone" | "android";
const LAST = ["Open Harbstone from the home screen", "Open “Phone app” there and turn on notifications"];
const STEPS: Record<Phone, string[]> = {
  iphone: ["Open this address in Safari", "Press Share, then “Add to Home Screen”", ...LAST],
  android: ["Open this address in Chrome", "Press the three dots, then “Add to Home screen” or “Install app”", ...LAST],
};

// The admin as an app on the phone (BUILDER.md → Phone app).
export function PhoneApp() {
  const [phone, setPhone] = useState<Phone>("iphone");
  const [state, setState] = useState({ ready: false, supported: false, installed: false, lock: false, address: "" });
  const [endpoint, setEndpoint] = useState("");
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [lock, setLock] = useState<AppLock | null>(null);
  useEffect(() => watchAppLock(setLock), []);
  useEffect(() => {
    void currentPush()
      .catch(() => null)
      .then((subscription) => {
        if (/android/i.test(navigator.userAgent)) setPhone("android");
        setEndpoint(subscription?.endpoint ?? "");
        setState({ ready: true, supported: pushSupported(), installed: inPhoneApp() || matchMedia("(display-mode: standalone)").matches, lock: inPhoneApp() && !appHasLock(), address: `${location.host}/dashboard/app` });
      });
    const offer = (event: Event) => {
      event.preventDefault();
      setInstall(event as InstallPrompt);
    };
    const done = () => setInstall(null);
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  // work: returns what to tell the person.
  async function act(work: () => Promise<string>) {
    setBusy(true);
    setError("");
    setNote("");
    try {
      setNote(await work());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not complete this operation.");
    }
    setBusy(false);
  }
  const turnOn = async () => {
    setEndpoint((await turnOnPush()).endpoint);
    return "Notifications are on.";
  };
  const turnOff = async () => {
    await turnOffPush();
    setEndpoint("");
    return "Notifications are off.";
  };
  const test = async () => {
    await testPush(endpoint);
    return "Sent. It appears in a few seconds.";
  };
  return (
    <AdminPanel title="Phone app">
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl bg-[#f5f5f5] p-5 sm:p-7">
          <h2 className="text-2xl font-semibold tracking-tight">Harbstone on your phone</h2>
          <p className="mt-2 text-base text-neutral-600">Answer the website chat, see orders and messages. No app store needed.</p>
          {state.installed ? (
            <p className="mt-6 flex items-center gap-2.5 text-base font-medium">
              <Check className="size-5 text-[#2f5bd3]" /> The app is installed.
            </p>
          ) : (
            <>
              {install && (
                <Button className="mt-6 h-11 px-6 text-base" onClick={() => void install.prompt()}>
                  Install the app
                </Button>
              )}
              <Segmented
                onGrey
                className="mt-6"
                active={phone}
                onSelect={(id) => setPhone(id as Phone)}
                items={[
                  ["iphone", "iPhone"],
                  ["android", "Android"],
                ]}
              />
              {state.address && <p className="mt-5 rounded-xl bg-[#fff] px-4 py-3 text-base font-medium wrap-anywhere select-all">{state.address}</p>}
              <ol className="mt-5 list-decimal space-y-3 pl-5 text-base">
                {STEPS[phone].map((step) => (
                  <li key={step} className="pl-1.5">
                    {step}
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
        <section className="rounded-2xl bg-[#f5f5f5] p-5 sm:p-7">
          <h2 className="text-2xl font-semibold tracking-tight">Notifications</h2>
          <p className="mt-2 text-base text-neutral-600">New chat messages, enquiries, orders and bookings, on this device.</p>
          {state.ready && !state.supported && <p className="mt-6 text-base">{inPhoneApp() ? "They work in the new version of the app. Install it over this one." : "On an iPhone notifications work only in the installed app: add it to the home screen first."}</p>}
          {state.supported && (
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              {endpoint ? (
                <>
                  <Button className="h-11 px-6 text-base" disabled={busy} onClick={() => void act(test)}>
                    Send a test
                  </Button>
                  <Button variant="outline" className="h-11" disabled={busy} onClick={() => void act(turnOff)}>
                    Turn off
                  </Button>
                </>
              ) : (
                <Button className="h-11 px-6 text-base" disabled={busy} onClick={() => void act(turnOn)}>
                  <Bell /> Turn on notifications
                </Button>
              )}
            </div>
          )}
          {note && (
            <p role="status" className="mt-4 text-sm text-neutral-600">
              {note}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-4 text-sm text-red-600">
              {error}
            </p>
          )}
        </section>
        {(lock || state.lock) && (
          <section className="rounded-2xl bg-[#f5f5f5] p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <h2 id="lock-title" className="text-2xl font-semibold tracking-tight">
                Fingerprint sign-in
              </h2>
              {lock?.available && <Switch aria-labelledby="lock-title" className="mt-1.5" checked={lock.on} onCheckedChange={setAppLock} />}
            </div>
            <p className="mt-2 text-base text-neutral-600">{state.lock ? "It works in the new version of the app. Install it over this one." : lock?.available ? "Open the app with your fingerprint, face or phone code." : "Set a fingerprint or a code in the settings of your phone first."}</p>
          </section>
        )}
      </div>
    </AdminPanel>
  );
}

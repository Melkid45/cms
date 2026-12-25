// The browser side of phone notifications (server: push.ts, service worker: public/admin-sw.js).
// In the Android app Firebase stands in for the browser: endpoint "fcm:<token>".
import { appHasPush, appPush, inPhoneApp } from "@/components/admin/phone-bridge";

const SCOPE = "/dashboard";
// The token this phone gave to the server. Not there: notifications are off.
const APP_KEY = "harbstone-app-push";
const appToken = () => localStorage.getItem(APP_KEY);
const saveApp = async (token: string) => {
  const endpoint = `fcm:${token}`;
  await post({ action: "on", device: { endpoint } });
  localStorage.setItem(APP_KEY, token);
  return { endpoint };
};
export const pushSupported = () => (inPhoneApp() ? appHasPush() : browserPush());
const browserPush = () => typeof window !== "undefined" && window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function post(body: unknown) {
  const response = await fetch("/api/builder/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Could not complete this operation.");
}
// Firebase changes the token now and then: the server gets the new one when the app is opened.
export async function currentPush(): Promise<{ endpoint: string } | null> {
  if (inPhoneApp()) {
    const saved = appToken();
    if (!saved) return null;
    const { state, token } = await appPush(false);
    if (state === "blocked") return null;
    return token && token !== saved ? saveApp(token) : { endpoint: `fcm:${saved}` };
  }
  return browserSubscription();
}
async function browserSubscription() {
  if (!pushSupported()) return null;
  const worker = await navigator.serviceWorker.getRegistration(SCOPE);
  return (await worker?.pushManager.getSubscription()) ?? null;
}
const save = (subscription: PushSubscription) => {
  const { endpoint, keys } = subscription.toJSON();
  return post({ action: "on", device: { endpoint, keys } });
};
// Must be called from a press: browsers ask for the permission only then.
export async function turnOnPush(): Promise<{ endpoint: string }> {
  if (inPhoneApp()) {
    const { state, token } = await appPush(true);
    if (state === "blocked") throw new Error("Notifications are blocked for this app. Allow them in the settings of your phone or browser.");
    if (!token) throw new Error("The phone did not answer. Check the internet and try again.");
    return saveApp(token);
  }
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are blocked for this app. Allow them in the settings of your phone or browser.");
  const response = await fetch("/api/builder/push", { cache: "no-store" });
  const { key, error } = await response.json();
  if (!response.ok) throw new Error(error);
  await navigator.serviceWorker.register("/admin-sw.js", { scope: SCOPE, updateViaCache: "none" });
  const worker = await navigator.serviceWorker.ready;
  // A subscription made with another key (another installation) cannot be reused.
  await (await worker.pushManager.getSubscription())?.unsubscribe();
  const subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  try {
    await save(subscription);
  } catch (e) {
    await subscription.unsubscribe();
    throw e;
  }
  return subscription;
}
export async function turnOffPush() {
  if (inPhoneApp()) {
    const saved = appToken();
    if (!saved) return;
    await post({ action: "off", endpoint: `fcm:${saved}` }).catch(() => {});
    localStorage.removeItem(APP_KEY);
    return;
  }
  const subscription = await browserSubscription();
  if (!subscription) return;
  await post({ action: "off", endpoint: subscription.endpoint }).catch(() => {});
  await subscription.unsubscribe();
}
export const testPush = (endpoint: string) => post({ action: "test", endpoint });

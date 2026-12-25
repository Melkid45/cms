"use client";
// The Harbstone phone app (cms/mobile) shows these same screens and adds `window.HarbstoneApp`:
// the courier's position goes on with the screen off. In a browser there is no such object.
type Bridge = { postMessage(text: string): void; addEventListener(type: "message", fn: (event: MessageEvent<string>) => void): void; removeEventListener(type: "message", fn: (event: MessageEvent<string>) => void): void };
const bridge = () => (typeof window === "undefined" ? undefined : (window as unknown as { HarbstoneApp?: Bridge }).HarbstoneApp);
export const inPhoneApp = () => !!bridge();

export type AppPosition = { state: "on" | "sent" | "off" | "blocked"; at: number };
const say = (message: object) => bridge()?.postMessage(JSON.stringify(message));
export const startAppPosition = (id: string, api: "deliveries" | "order-flow") => say({ type: "position-start", id, api });
export const stopAppPosition = (id: string) => say({ type: "position-stop", id });
// Fingerprint sign-in (app 1.1+). available: the phone has a fingerprint, a face or a code.
export type AppLock = { on: boolean; available: boolean };
export const appHasLock = () => inPhoneApp() && Number(/HarbstoneApp\/(\d+\.\d+)/.exec(navigator.userAgent)?.[1] ?? 0) >= 1.1;
// Notifications (app 1.3+). ready: they may be shown and the phone has its address for the server.
export type AppPush = { state: "ready" | "off" | "blocked" | "none"; token?: string };
export const appHasPush = () => inPhoneApp() && Number(/HarbstoneApp\/(\d+\.\d+)/.exec(navigator.userAgent)?.[1] ?? 0) >= 1.3;
// ask: the phone shows its question if it was not answered yet.
export const appPush = (ask: boolean) =>
  new Promise<AppPush>((resolve) => {
    const app = bridge();
    if (!app || !appHasPush()) return resolve({ state: "none" });
    const end = (value: AppPush) => {
      clearTimeout(timer);
      app.removeEventListener("message", hear);
      resolve(value);
    };
    const hear = (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as AppPush & { type: string };
        if (data.type === "push") end(data);
      } catch {}
    };
    const timer = setTimeout(() => end({ state: "none" }), ask ? 120000 : 10000);
    app.addEventListener("message", hear);
    say({ type: ask ? "push-on" : "push-state" });
  });
export const setAppLock = (on: boolean) => say({ type: "lock-set", on });
export function watchAppLock(told: (lock: AppLock) => void) {
  const app = bridge();
  if (!app) return () => {};
  const hear = (event: MessageEvent<string>) => {
    try {
      const data = JSON.parse(event.data) as AppLock & { type: string };
      if (data.type === "lock") told(data);
    } catch {}
  };
  app.addEventListener("message", hear);
  say({ type: "lock-state" });
  return () => app.removeEventListener("message", hear);
}
// Tells the current state at once and every change after it.
export function watchAppPosition(id: string, told: (position: AppPosition) => void) {
  const app = bridge();
  if (!app) return () => {};
  const hear = (event: MessageEvent<string>) => {
    try {
      const data = JSON.parse(event.data) as AppPosition & { type: string; id: string };
      if (data.type === "position" && data.id === id) told(data);
    } catch {}
  };
  app.addEventListener("message", hear);
  const ask = () => !document.hidden && say({ type: "position-state", id });
  ask();
  // The app does not talk to a hidden screen.
  document.addEventListener("visibilitychange", ask);
  return () => {
    app.removeEventListener("message", hear);
    document.removeEventListener("visibilitychange", ask);
  };
}

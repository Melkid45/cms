// Phone app of the CMS: shows notifications and opens the right screen. It caches nothing, so the
// app is always the current version. Registered for /dashboard only, never for public websites.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data.json();
  } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title || "Harbstone", {
      body: data.text || "",
      icon: "/app/icon-192.png",
      badge: "/app/badge.png",
      tag: data.tag,
      renotify: !!data.tag,
      data: { href: data.href || "/dashboard", siteId: data.siteId || "" },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { href, siteId } = event.notification.data;
  const url = `/open?${new URLSearchParams({ to: href, site: siteId })}`;
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then(async (windows) => {
      // Not over an editor: unsaved work there would be lost.
      const free = windows.find((w) => !/^\/dashboard\/(pages|catalog)\//.test(new URL(w.url).pathname));
      if (!free) return self.clients.openWindow(url);
      const moved = await free.navigate(url).catch(() => null);
      return moved ? moved.focus() : self.clients.openWindow(url);
    }),
  );
});

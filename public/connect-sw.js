// The shared Worker only stores this explicit public allowlist.
const CACHE_PREFIX = "axonill-connect-public-";
const CACHE = CACHE_PREFIX + "v3";
const OFFLINE = "/connect-offline.html";
const ASSETS = [OFFLINE, "/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-icon.png",
  "/icons/apple-touch-icon.png", "/icons/notification-badge.png"];
const local = (value) => new URL(value, self.location.origin);
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, {cache: "reload"})))));
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const oldConnectCaches = (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE);
    await Promise.all(oldConnectCaches.map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener("message", (event) => {
  if (event.data === "CONNECT_ACTIVATE") event.waitUntil(self.skipWaiting());
  if (event.data === "CONNECT_SIGNED_OUT") event.waitUntil((async () => {
    for (const notice of await self.registration.getNotifications()) notice.close();
    try { await self.navigator.clearAppBadge?.(); } catch { /* Optional browser API. */ }
  })());
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = local(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.search === "" && ASSETS.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(async (cache) => await cache.match(url.pathname) || fetch(request)));
  } else if (request.mode === "navigate" && /^\/(workspace|portal|admin|connect)(\/|$)/.test(url.pathname)) {
    event.respondWith(fetch(request, { cache: "no-store" }).catch(async () => await (await caches.open(CACHE)).match(OFFLINE) || Response.error()));
  } else if (/^\/portal(?:\/|$)/.test(url.pathname)) {
    // Next.js client navigations also fetch private route data, without a document navigation.
    event.respondWith(fetch(request, { cache: "no-store" }));
  }
});
self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let id, device, silent, timestamp, preview, test;
    try { ({ id, device, silent, timestamp, preview, test } = event.data.json()); } catch { return; }
    if (!/^[a-f0-9]{32}$/i.test(id || "") || !/^[a-f0-9-]{36}$/i.test(device || "")) return;
    // The encrypted envelope has no private text. An unavailable session or
    // preview request must not prevent the browser from displaying the push.
    let notice;
    if (preview !== false) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      try {
        const response = await fetch(local("/api/connect/push/" + device + "/" + id), {
          cache: "no-store", credentials: "same-origin", redirect: "error", signal: controller.signal,
        });
        if (response.ok) notice = await response.json();
      } catch { /* Use the generic text below. */ }
      finally { clearTimeout(timer); }
    }
    const options = { body: notice?.body || (test === true ? "Test notification received." : "You have a new workspace update."),
      tag: "connect-" + id, icon: "/icons/icon-192.png", badge: "/icons/notification-badge.png", data: { id },
      timestamp: Number.isFinite(timestamp) && timestamp > 0 ? timestamp : Date.now(),
    };
    if ((notice?.silent ?? silent) === true) options.silent = true;
    else options.vibrate = [120, 60, 120];
    await self.registration.showNotification(notice?.title || "Axonill Connect", options);
    try {
      if (notice?.unread > 0) await self.navigator.setAppBadge?.(notice.unread);
      else if (notice?.unread === 0) await self.navigator.clearAppBadge?.();
    } catch { /* Optional browser API. */ }
  })());
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const id = event.notification.data?.id;
  if (!/^[a-f0-9]{32}$/i.test(id || "")) return;
  const target = local("/connect/open/" + id).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((window) => local(window.url).origin === self.location.origin && /^\/(workspace|portal|admin|connect)(\/|$)/.test(local(window.url).pathname));
    if (existing) {
      try {
        const opened = await existing.navigate(target);
        if (opened) { await opened.focus(); return; }
      } catch { /* Open a new window if the existing one is no longer available. */ }
    }
    await self.clients.openWindow(target);
  })());
});

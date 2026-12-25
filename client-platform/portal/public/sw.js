// Service worker of the Intrinsic Technology Group client portal.
// It keeps the app's own files (HTML, scripts, styles, fonts, icons) so the portal opens fast
// and shows a clear message when there is no connection. It never stores anything from /api:
// requests, messages and documents are always read fresh from the server.
const CACHE = "portal-shell-v1";
const SHELL = ["/", "/manifest.webmanifest", "/favicon.svg", "/icons/icon-192.png"];
// Pages that are not the portal's, where a review demo serves them from the same address
// (deploy/render): the phone app preview and the start page for reviewers. They are left alone.
const NOT_THE_PORTAL = ["/app", "/review"];
const outside = (path) => NOT_THE_PORTAL.some((start) => path === start || path.startsWith(start + "/"));

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (outside(url.pathname)) return;
  if (request.mode === "navigate") {
    // Pages: the network first, the saved app shell when offline. Only a good answer that is a page
    // replaces the saved shell: an error page from a server that is restarting must never be kept.
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok && (response.headers.get("content-type") ?? "").includes("text/html")) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("/", copy));
        }
        return response;
      }).catch(() => caches.match("/").then((hit) => hit ?? Response.error())),
    );
    return;
  }
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    // Built files have a fingerprint in their name, so a saved copy never goes stale.
    event.respondWith(
      caches.match(request).then((hit) => hit ?? fetch(request).then((response) => {
        if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(request, copy)); }
        return response;
      })),
    );
  }
});

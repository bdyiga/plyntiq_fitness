// Opens Plyntiq with no signal. The build (offline/plugin.ts) fills in the two
// constants and publishes this as /sw.js. It keeps only the app's own files:
// never an API answer, a share page or anything about an athlete.
const VERSION = "__VERSION__";
const FILES = __FILES__;

const CACHE = "plyntiq-app-";
const NAME = CACHE + VERSION;
/** On a weak signal, how long to wait for the newest page before opening the kept one. */
const WAIT_MS = 4000;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const files = await Promise.all(["/", ...FILES].map(async (path) => [path, await fetch(path, { cache: "reload" })]));
      for (const [path, res] of files) {
        // A missing file is answered with the app's page, so check the type as well.
        const page = (res.headers.get("content-type") ?? "").includes("text/html");
        if (!res.ok || res.redirected || page !== (path === "/")) throw new Error(`Couldn't keep ${path}`);
      }
      // Mid-deploy the page can be newer than this list; then the next visit tries again.
      const html = await files[0][1].clone().text();
      if ((html.match(/\/assets\/[\w.-]+/g) ?? []).some((path) => !FILES.includes(path))) throw new Error("Page and files don't match");
      const cache = await caches.open(NAME);
      await Promise.all(files.map(([path, res]) => cache.put(path, res)));
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // The version before stays, for a screen that was open during the deploy.
      const old = (await caches.keys()).filter((n) => n.startsWith(CACHE) && n !== NAME);
      await Promise.all(old.slice(0, -1).map((n) => caches.delete(n)));
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== self.location.origin || pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    // Coach links and emailed links need the server anyway, and their addresses are private.
    if (!/^\/(share|auth|account)\//.test(pathname)) event.respondWith(page(request));
  } else if (pathname.startsWith("/assets/") || FILES.includes(pathname)) {
    event.respondWith(asset(request, pathname));
  }
});

async function asset(request, pathname) {
  const kept = (await (await caches.open(NAME)).match(pathname)) ?? (await caches.match(pathname));
  return kept ?? fetch(request);
}

/** The newest page when the server answers in time, so a deploy reaches everyone who has a signal. */
async function page(request) {
  const kept = await (await caches.open(NAME)).match("/");
  if (!kept) return fetch(request);
  const late = new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  const fresh = await Promise.race([fetch(request).catch(() => undefined), late]);
  return fresh && fresh.status < 500 ? fresh : kept;
}

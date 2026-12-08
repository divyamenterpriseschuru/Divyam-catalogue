/**
 * ============================================================================
 * DIVYAM ENTERPRISES (Churu, Rajasthan) — PWA Smart Service Worker (v1.0)
 * ============================================================================
 * Smart Caching Strategy:
 *   1. index.html & data.js (Live Stock & MRP) -> NETWORK-FIRST (always fresh
 *      when online, instant offline fallback when network is slow or OFF).
 *   2. photos/ (Part images & App icons) & Fonts/CSS -> CACHE-FIRST (0.05s
 *      instant load, saves mechanic mobile data, works in Airplane Mode).
 *   3. WhatsApp, Cloudflare Gemini AI & POST calls -> BYPASS (never cached).
 * ============================================================================
 */

const CACHE_VERSION = "divyam-pwa-v1";

const CORE_PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./data.js",
  "./photos/app-icon-192.png",
  "./photos/app-icon-512.png"
];

const TRUSTED_CDN_HOSTS = [
  "cdn.tailwindcss.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com"
];

// Install: Pre-cache core app shell gracefully (never fails if 1 icon is missing)
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(
          CORE_PRECACHE_ASSETS.map((url) =>
            cache.add(new Request(url, { cache: "reload" })).catch(() => {})
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

// Activate: Clean up older cache versions and take immediate control
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Fetch: Route requests with Network-First for Stock/HTML and Cache-First for Photos/CDN
self.addEventListener("fetch", (event) => {
  const req = event.request;

  // Never intercept non-GET requests (e.g. POST to Cloudflare Gemini AI)
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Only handle http/https
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  const isSameOrigin = url.origin === self.location.origin;

  // 1. Same-origin HTML & live stock data.js -> NETWORK-FIRST
  if (
    isSameOrigin &&
    (req.mode === "navigate" ||
      url.pathname.endsWith("/") ||
      url.pathname.endsWith("/index.html") ||
      url.pathname.endsWith("/data.js"))
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_VERSION);
        try {
          const netReq = url.pathname.endsWith("/data.js")
            ? new Request(req, { cache: "no-cache" })
            : req;
          const netResp = await fetch(netReq);
          if (netResp && netResp.status === 200) {
            cache.put(req, netResp.clone()).catch(() => {});
          }
          return netResp;
        } catch (err) {
          const cached = await cache.match(req);
          if (cached) return cached;
          if (req.mode === "navigate") {
            const fallbackIndex = await cache.match("./index.html");
            if (fallbackIndex) return fallbackIndex;
          }
          throw err;
        }
      })()
    );
    return;
  }

  // 2. Same-origin Photos & Manifest -> CACHE-FIRST (instant offline speed)
  if (
    isSameOrigin &&
    (url.pathname.includes("/photos/") || url.pathname.endsWith("/manifest.json"))
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_VERSION);
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const netResp = await fetch(req);
          if (netResp && netResp.status === 200) {
            cache.put(req, netResp.clone()).catch(() => {});
          }
          return netResp;
        } catch (err) {
          return new Response("", { status: 404 });
        }
      })()
    );
    return;
  }

  // 3. Trusted UI CDNs (Tailwind & Google Fonts) -> CACHE-FIRST for Offline UI
  if (TRUSTED_CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_VERSION);
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const netResp = await fetch(req);
          if (netResp && (netResp.status === 200 || netResp.type === "opaque")) {
            cache.put(req, netResp.clone()).catch(() => {});
          }
          return netResp;
        } catch (err) {
          return cached || new Response("", { status: 504 });
        }
      })()
    );
  }
});
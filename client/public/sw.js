// Service worker: makes the app installable and keeps the app shell and images available offline.
// API calls (except images) always go to the network; user data is never cached here.
const VERSION = "ledger-v3";
const SHELL = `${VERSION}-shell`;
const IMAGES = `${VERSION}-img`;
const MAX_IMAGES = 400;

self.addEventListener("install", event => {
	event.waitUntil(caches.open(SHELL).then(c => c.addAll(["/", "/manifest.webmanifest", "/icons/icon-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
	event.waitUntil((async () => {
		for (const key of await caches.keys()) if (!key.startsWith(VERSION)) await caches.delete(key);
		await self.clients.claim();
	})());
});

async function trimImages () {
	const cache = await caches.open(IMAGES);
	const keys = await cache.keys();
	for (let i = 0; i < keys.length - MAX_IMAGES; ++i) await cache.delete(keys[i]);
}

self.addEventListener("fetch", event => {
	const req = event.request;
	if (req.method !== "GET") return;
	const url = new URL(req.url);
	if (url.origin !== self.location.origin) return;

	if (url.pathname.startsWith("/api/img/")) {
		event.respondWith((async () => {
			const cache = await caches.open(IMAGES);
			const hit = await cache.match(req);
			if (hit) return hit;
			const res = await fetch(req);
			// With full storage, the picture still shows.
			if (res.ok) event.waitUntil(cache.put(req, res.clone()).then(trimImages).catch(() => {}));
			return res;
		})());
		return;
	}
	if (url.pathname.startsWith("/api/")) return;

	if (req.mode === "navigate") {
		event.respondWith((async () => {
			let res;
			try {
				res = await fetch(req);
			} catch {
				return (await caches.match("/")) || Response.error();
			}
			// A start without a connection takes the page of the last start, and an update changes this page.
			if (res.ok && url.pathname === "/") {
				const copy = res.clone();
				event.waitUntil(caches.open(SHELL).then(c => c.put("/", copy)).catch(() => {}));
			}
			return res;
		})());
		return;
	}
	if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
		event.respondWith((async () => {
			const cache = await caches.open(SHELL);
			const hit = await cache.match(req);
			if (hit) return hit;
			const res = await fetch(req);
			if (res.ok) event.waitUntil(cache.put(req, res.clone()).catch(() => {}));
			return res;
		})());
	}
});

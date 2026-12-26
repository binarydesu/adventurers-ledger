// The service worker of the hosted edition. It keeps the files of the app and the pictures that the user saw, so the app
// starts without a connection. The build puts the list of the files into this script (scripts/hosted-sw.mjs).
//
// - A start with a connection always takes the page from the web server. So a fault in here cannot keep an old version.
// - Each version has a cache of its own, and the page and its files come from one version. The worker takes a version
//   only when all its files are there and have the right content.
// - The worker of a new version waits until no page has the old one. The old worker finds the files of the new version
//   too, so nobody has to wait for it. Do not call "skipWaiting": Chrome then stops the old worker in the middle of its
//   work, and a page that starts in this moment stays empty.
// - The folder of the page can have other pages in it, such as the test page. This worker answers only for its own
//   files and for the pictures of its own page.
// - When the web server has no such script any more, the worker removes itself. See docs/MAINTENANCE.md.
const BUILD = {version: "", files: {}}; // {address from the folder of the page: integrity}, the page itself is "./"

const PAGE = self.registration.scope;
/** Other pages of this host have caches too. The mark at the end keeps "/ledger/" and "/ledger/test/" apart. */
const PREFIX = `ledger ${new URL(PAGE).pathname} | `;
const FILES = `${PREFIX}files `;
const OWN = FILES + BUILD.version;
const PICTURES = `${PREFIX}pictures`;
/** The page as the web server sent it last. Without a connection, the same version starts again. */
const SEEN = `${PREFIX}seen`;
const MAX_PICTURES = 400;
/** A network without internet often gives no answer at all. */
const WAIT_MS = 4000;

const isPage = url => [PAGE, `${PAGE}index.html`].includes(url.split(/[?#]/)[0]);
const ownCaches = async () => (await caches.keys()).filter(key => key.startsWith(PREFIX));

async function install () {
	const cache = await caches.open(OWN);
	const load = async ([name, integrity]) => {
		// "integrity" refuses a file of another version, for example while the web server gets the new files.
		const request = new Request(new URL(name, PAGE), {cache: "no-cache", integrity});
		const response = await fetch(request);
		if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
		await cache.put(request, response);
	};
	// The page comes last. So a version with a page is complete, also when the browser stops in the middle.
	if (!await cache.match(PAGE)) {
		const {"./": page, ...rest} = BUILD.files;
		try {
			await Promise.all(Object.entries(rest).map(load));
			await load(["./", page]);
		} catch (e) {
			await caches.delete(OWN);
			throw e; // The old version stays. The browser tries again at the next start.
		}
	}
}

/** The cache of the version that ran last with a connection, or null. */
async function seenVersion () {
	const seen = await (await caches.match(PAGE, {cacheName: SEEN}))?.text();
	for (const key of seen ? await ownCaches() : []) {
		if (key.startsWith(FILES) && await (await caches.match(PAGE, {cacheName: key}))?.text() === seen) return key;
	}
	return null;
}

/** A page that is still open can need the files of the version before, and so can the next start without a connection. */
async function activate () {
	const versions = (await ownCaches()).filter(key => key.startsWith(FILES));
	const keep = [OWN, await seenVersion(), versions.filter(key => key !== OWN).at(-1)];
	await Promise.all(versions.filter(key => !keep.includes(key)).map(key => caches.delete(key)));
	// The first page of a new visitor came before this worker.
	const seen = await caches.open(SEEN);
	if (!await seen.match(PAGE)) await seen.put(PAGE, await caches.match(PAGE, {cacheName: OWN}));
	await self.clients.claim();
}

/** The page of a later version, or no page at all, takes the place of this one. */
async function remove () {
	for (const key of await ownCaches()) await caches.delete(key);
	await self.registration.unregister();
}

/** Some web servers send a page with the status 200 for a file that they do not have. */
async function removeWhenGone () {
	const script = await fetch(self.location.href, {method: "HEAD", cache: "no-store"}).catch(() => null);
	if ([404, 410].includes(script?.status) || /html/i.test(script?.headers.get("Content-Type"))) await remove();
}

/** The answer, or null when it does not come in time and there is a kept one to use. */
function inTime (load, kept) {
	return kept ? Promise.race([load.catch(() => null), new Promise(resolve => setTimeout(resolve, WAIT_MS, null))]) : load;
}

async function page (event) {
	const load = fetch(event.request.url, {cache: "no-cache", credentials: "same-origin", redirect: "manual", headers: {Accept: "text/html"}});
	load.catch(() => {}); // "inTime" handles it
	const kept = await caches.match(PAGE, {cacheName: await seenVersion() || OWN});
	const response = await inTime(load, kept);
	if (kept && (!response || response.status >= 500)) return kept;
	// A browser asks for a login only when no worker is between. The next page brings the worker back.
	if (response.status === 401) {
		await self.registration.unregister();
		return Response.redirect(event.request.url);
	}
	const copy = response.ok ? response.clone() : null;
	event.waitUntil((async () => {
		if (copy) await (await caches.open(SEEN)).put(PAGE, copy);
	})().catch(() => {}).then(removeWhenGone));
	return response;
}

/** The address of these files has a hash or a version, so a file is the same in each version that has it. */
async function file (request) {
	for (const key of await ownCaches()) {
		const kept = key.startsWith(FILES) && await caches.match(request.url, {cacheName: key});
		if (kept) return kept;
	}
	return fetch(request);
}

const closed = new Set(); // hosts whose pictures the worker cannot read

async function keepPicture (url, response) {
	const cache = await caches.open(PICTURES);
	await cache.delete(url); // a picture that the user sees again goes to the end of the list
	await cache.put(url, response);
	const keys = await cache.keys();
	await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_PICTURES)).map(key => cache.delete(key)));
}

/**
 * The worker asks for a picture without cookies and without a login, and keeps only such an answer. It must be able to
 * read the answer (CORS): the browser counts about 7 MB of storage for each one that it cannot read.
 */
async function picture (event) {
	const {request} = event;
	const {url: client} = await self.clients.get(event.clientId) || {};
	if (!client || !isPage(client)) return fetch(request);
	const kept = await caches.match(request.url, {cacheName: PICTURES});
	const {origin} = new URL(request.url);
	if (!closed.has(origin)) {
		const response = await inTime(fetch(request.url, {mode: "cors", credentials: "omit", referrerPolicy: "no-referrer"}).catch(() => null), kept);
		if (response?.ok) event.waitUntil(keepPicture(request.url, response.clone()).catch(() => {}));
		if (response?.ok || response?.status === 404) return response;
		if (kept) return kept;
	}
	const response = await fetch(request);
	if (response.type === "opaque") closed.add(origin);
	return response;
}

self.addEventListener("install", event => event.waitUntil(install()));
self.addEventListener("activate", event => event.waitUntil(activate()));
self.addEventListener("fetch", event => {
	const {request} = event;
	if (request.method !== "GET") return;
	// When the storage of the browser fails, everything works as without this worker.
	const answer = response => event.respondWith(response.catch(() => fetch(request)));
	if (request.mode === "navigate") {
		if (isPage(request.url)) answer(page(event));
	} else if (["assets/", "lib/"].some(folder => request.url.startsWith(PAGE + folder))) answer(file(request));
	else if (request.destination === "image" && /^https?:/.test(request.url) && !request.url.startsWith(`${PAGE}icons/`)) answer(picture(event));
});

// A plain file server that stands in for a 5etools site with the page "ledger.html" of the static edition.
//
//   node test/static/site-server.mjs [folder of a 5etools site] [more folders]
//
// Without a folder it writes the synthetic test data to a temporary folder. The first folder that has a file wins.
// PEERJS_FILE=/path/to/5etools/lib/peerjs.js uses the real PeerJS and its public broker in place of fake-peer.js.
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";

const TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json"};
const app = path.resolve(import.meta.dirname, "../../client/dist-static");
await fs.access(path.join(app, "ledger.html")).catch(() => {
	throw new Error("client/dist-static is missing. Run: npm run build:static");
});

let roots = process.argv.slice(2).map(p => path.resolve(p));
if (!roots.length) {
	const dir = await writeFixtures(path.join(await fs.mkdtemp(path.join(os.tmpdir(), "ledger-static-")), "5etools"));
	await writeSite(dir);
	roots = [dir];
}

/** A small stand-in for the frame of the site: a menu, a box that scrolls, and styles that would break the app if they reached it. */
async function writeSite (dir) {
	const files = {
		"index.html": "<!doctype html><title>5etools stand-in</title><a href=\"ledger.html\">Ledger</a>",
		"css/bootstrap.css": ".row { margin: 0 -15px; display: block; } .row::before { content: \" \"; display: table; } .btn, .panel, .card { padding: 40px; background: red; } input, select { width: 100%; } .hidden { display: none !important; } .small { font-size: 50% !important; }",
		"css/main.css": "body { margin: 0; } .viewport-wrapper { position: absolute; inset: 0; overflow: auto; } @media screen and (width <= 991px) { .viewport-wrapper { bottom: auto; min-height: 100vh; } } .container { max-width: 1170px; margin: 0 auto; } .page__header { background: rgb(0, 107, 196); color: white; } table, td { border: 9px solid red; } .ve-night-mode body { background: #1c1c1c; }",
		"css/fontawesome.css": "",
		"js/utils-brew.js": "const read = key => JSON.parse(localStorage.getItem(key) || \"[]\"); globalThis.BrewUtil2 = {pGetBrew: async () => read(\"test-brew\")}; globalThis.ExcludeUtil = {pInitialise: async () => {}, getList: () => read(\"test-blocklist\")};",
		"lib/peerjs.js": await fs.readFile(process.env.PEERJS_FILE || path.join(import.meta.dirname, "fake-peer.js"), "utf8"),
		"js/navigation.js": "addEventListener(\"DOMContentLoaded\", () => { document.getElementById(\"navbar\").innerHTML = \"<li><a href='index.html'>Home</a></li>\"; });",
	};
	for (const [name, text] of Object.entries(files)) {
		await fs.mkdir(path.dirname(path.join(dir, name)), {recursive: true});
		await fs.writeFile(path.join(dir, name), text);
	}
}

async function read (urlPath) {
	const rel = decodeURIComponent(urlPath).replace(/^\/+/, "").replace(/(^|\/)$/, "$1index.html");
	for (const root of [app, ...roots]) {
		const file = path.resolve(root, rel);
		if (!file.startsWith(root + path.sep)) continue;
		try {
			return {body: await fs.readFile(file), type: TYPES[path.extname(file)] || "application/octet-stream"};
		} catch { /* next folder */ }
	}
	return null;
}

/** The broker of fake-peer.js: it passes the messages between the browsers on. */
const peers = new Map();
async function broker (req, res, id) {
	if (req.method === "POST") {
		let text = "";
		for await (const chunk of req) text += chunk;
		const to = peers.get(id);
		to?.write(`data: ${text}\n\n`);
		res.writeHead(to ? 204 : 404);
		return res.end();
	}
	// An event source connects again after an error status, so "taken" is a message.
	res.writeHead(200, {"Content-Type": "text/event-stream", "Cache-Control": "no-store"});
	if (peers.has(id)) return void res.write("data: {\"type\":\"taken\"}\n\n");
	peers.set(id, res);
	res.on("close", () => peers.get(id) === res && peers.delete(id));
	res.write("data: {\"type\":\"open\"}\n\n");
}

const port = Number(process.env.E2E_PORT || 8098);
http.createServer(async (req, res) => {
	const url = new URL(req.url, "http://localhost");
	if (url.pathname === "/broker") return broker(req, res, url.searchParams.get("id"));
	// On the real site, this script runs after the Ledger has started.
	if (url.pathname === "/js/utils-brew.js") await new Promise(resolve => setTimeout(resolve, 300));
	const found = await read(url.pathname).catch(() => null);
	res.writeHead(found ? 200 : 404, {"Content-Type": found?.type || "text/plain", "Cache-Control": "no-cache"});
	res.end(found?.body || "Not found");
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/ledger.html`));

// A plain file server that stands in for a 5etools site with the page "ledger.html" of the static edition.
//
//   node test/static/site-server.mjs [folder of a 5etools site] [more folders]
//
// Without a folder it writes the synthetic test data to a temporary folder. The first folder that has a file wins. The word
// "stand-in" as the first folder is the frame of the site without data, for a second folder that has only the data.
// PEERJS_FILE=/path/to/5etools/lib/peerjs.js uses the real PeerJS and its public broker in place of fake-peer.js.
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {broker} from "./broker.mjs";

const TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json"};
const app = path.resolve(import.meta.dirname, "../../client/dist-static");
await fs.access(path.join(app, "ledger.html")).catch(() => {
	throw new Error("client/dist-static is missing. Run: npm run build:static");
});

const folders = process.argv.slice(2);
const roots = folders.length && folders[0] !== "stand-in" ? [] : [await standIn(folders.length > 1)];
roots.push(...folders.filter(name => name !== "stand-in").map(name => path.resolve(name)));

/** The folder with the frame of the site, and with the synthetic data if no other folder has data. */
async function standIn (onlyFrame) {
	const dir = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "ledger-static-")), "5etools");
	if (!onlyFrame) await writeFixtures(dir);
	await writeSite(dir);
	return dir;
}

/** A small stand-in for the frame of the site: a menu, a box that scrolls, and styles that would break the app if they reached it. */
async function writeSite (dir) {
	const files = {
		"index.html": "<!doctype html><title>5etools stand-in</title><a href=\"ledger.html\">Ledger</a>",
		"css/bootstrap.css": ".row { margin: 0 -15px; display: block; } .row::before { content: \" \"; display: table; } .btn, .panel, .card { padding: 40px; background: red; } input, select { width: 100%; } .hidden { display: none !important; } .small { font-size: 50% !important; }",
		"css/main.css": "body { margin: 0; } .viewport-wrapper { position: absolute; inset: 0; overflow: auto; } @media screen and (width <= 991px) { .viewport-wrapper { bottom: auto; min-height: 100vh; } } .container { box-sizing: border-box; padding: 0 15px; margin: 0 auto; } @media (width > 1200px) { .container { width: 1170px; } } .page__header { background: rgb(0, 107, 196); color: white; } table, td { border: 9px solid red; } .ve-night-mode body { background: #1c1c1c; } .ve-source__TST { color: #ed7c00 !important; }",
		"css/fontawesome.css": "",
		"js/utils.js": `globalThis.StorageUtil = {
			keys: () => Object.keys(localStorage).filter(k => k.startsWith("site:")).map(k => k.slice(5)),
			pGet: async key => JSON.parse(localStorage.getItem("site:" + key)),
			pSet: async (key, value) => localStorage.setItem("site:" + key, JSON.stringify(value)),
			async pGetDump () { return Object.fromEntries(await Promise.all(this.keys().map(async key => [key, await this.pGet(key)]))); },
			async pSetFromDump (dump) {
				for (const key of this.keys()) if (!(key in dump)) localStorage.removeItem("site:" + key);
				for (const key of Object.keys(dump)) await this.pSet(key, dump[key]);
			},
		};`,
		"js/utils-brew.js": "const read = key => JSON.parse(localStorage.getItem(key) || \"[]\"); globalThis.BrewUtil2 = {pGetBrew: async () => read(\"test-brew\"), pGetSourceUrl: async source => (source in JSON.parse(localStorage.getItem(\"test-brew-repo\") || \"{}\") ? source : null), pAddBrewFromUrl: async url => localStorage.setItem(\"test-brew\", JSON.stringify([...read(\"test-brew\"), {head: {}, body: JSON.parse(localStorage.getItem(\"test-brew-repo\"))[url]}]))}; globalThis.PrereleaseUtil = {pGetBrew: async () => read(\"test-prerelease\")}; globalThis.ExcludeUtil = {pInitialise: async () => {}, getList: () => read(\"test-blocklist\")};",
		"js/render.js": await fs.readFile(path.join(import.meta.dirname, "fake-hover.js"), "utf8"),
		"js/utils-brew/utils-brew-ui-manage.js": `export const ManageBrewUi = {pDoManageBrew: async ({brewUtil}) => {
			document.body.insertAdjacentHTML("beforeend", \`<div id="site-window">\${brewUtil === BrewUtil2 ? "homebrew" : "prerelease"}</div>\`);
		}};`,
		"bestiary.html": "<!doctype html><title>Bestiary stand-in</title>",
		"managebrew.html": "<!doctype html><title>Homebrew stand-in</title>",
		"dmscreen.html": "<!doctype html><title>DM Screen stand-in</title><iframe src=\"ledger.html\" style=\"width: 600px; height: 600px\"></iframe>",
		"js/render-dice.js": await fs.readFile(path.join(import.meta.dirname, "fake-roller.js"), "utf8"),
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

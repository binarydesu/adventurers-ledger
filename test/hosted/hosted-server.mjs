// Two web servers for the hosted edition. The first one has only the page, in the folder "/adventurers-ledger/", as
// GitHub Pages has it. The second one, on the next port, stands in for a 5etools copy on another host, with synthetic data:
//
//   /5etools/   other pages may read it (CORS)
//   /closed/    the same data without this permission
//
//   npm run build:hosted && node test/hosted/hosted-server.mjs
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {broker} from "../static/broker.mjs";

const TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png"};
const FOLDER = "/adventurers-ledger/";
const app = path.resolve(import.meta.dirname, "../../client/dist-hosted");
await fs.access(path.join(app, "index.html")).catch(() => {
	throw new Error("client/dist-hosted is missing. Run: npm run build:hosted");
});
const data = await writeFixtures(await fs.mkdtemp(path.join(os.tmpdir(), "ledger-hosted-")));

async function send (res, root, rel, headers = {}) {
	const file = path.resolve(root, decodeURIComponent(rel) || "index.html");
	const body = file.startsWith(root + path.sep) ? await fs.readFile(file).catch(() => null) : null;
	res.writeHead(body ? 200 : 404, {"Content-Type": (body && TYPES[path.extname(file)]) || "text/plain", "Cache-Control": "no-cache", ...headers});
	res.end(body || "Not found");
}

const port = Number(process.env.E2E_PORT || 8096);
http.createServer(async (req, res) => {
	const url = new URL(req.url, "http://localhost");
	if (url.pathname === "/broker") return broker(req, res, url.searchParams.get("id"));
	if (!url.pathname.startsWith(FOLDER)) return send(res, app, "no-such-file");
	const rel = url.pathname.slice(FOLDER.length);
	// The tests need no internet: a stand-in takes the place of PeerJS.
	if (rel === "lib/peerjs.js") return send(res, path.resolve(import.meta.dirname, "../static"), "fake-peer.js");
	return send(res, app, rel);
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}${FOLDER}`));

http.createServer((req, res) => {
	const [, folder, rel] = /^\/([^/]*)\/(.*)$/.exec(new URL(req.url, "http://localhost").pathname) || [];
	if (!["5etools", "closed"].includes(folder)) return send(res, data, "no-such-file");
	return send(res, data, rel, folder === "5etools" ? {"Access-Control-Allow-Origin": "*"} : {});
}).listen(port + 1, "127.0.0.1", () => console.log(`5etools stand-in: http://127.0.0.1:${port + 1}/5etools/`));

// Plain file servers for the hosted edition with synthetic data, each on its own port:
//
//   node test/hosted/page-server.mjs
//
//   8110  the page below /adventurers-ledger/, as on GitHub Pages, and the broker of fake-peer.js
//   8111  a 5etools copy below /tools/ that allows other pages to read its files (CORS)
//   8112  the same copy without CORS
//
// It also writes the ZIP files that the tests load to test-results/hosted-files.
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {writeZip} from "../../scripts/zip.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {TYPES, broker} from "../static/broker.mjs";

const PAGE = "/adventurers-ledger/";
const app = path.resolve(import.meta.dirname, "../../client/dist-hosted");
await fs.access(path.join(app, "index.html")).catch(() => {
	throw new Error("client/dist-hosted is missing. Run: npm run build:hosted");
});
const copy = await writeFixtures(path.join(await fs.mkdtemp(path.join(os.tmpdir(), "ledger-hosted-")), "5etools"));
await fs.writeFile(path.join(copy, "index.html"), "<!doctype html><title>5etools stand-in</title>");

const files = (await fs.readdir(copy, {recursive: true, withFileTypes: true})).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name));
const out = path.resolve(import.meta.dirname, "../../test-results/hosted-files");
const inZip = names => names.map(f => [path.relative(copy, f).split(path.sep).join("/"), f, 0o644]);
await writeZip(path.join(out, "copy.zip"), "5etools-main", inZip(files));
await writeZip(path.join(out, "no-data.zip"), "", inZip(files.filter(f => f.endsWith(".html"))));

async function send (res, root, rel, headers = {}) {
	const file = path.resolve(root, decodeURIComponent(rel).replace(/(^|\/)$/, "$1index.html"));
	const body = file.startsWith(root + path.sep) ? await fs.readFile(file).catch(() => null) : null;
	res.writeHead(body ? 200 : 404, {"Content-Type": body ? TYPES[path.extname(file)] || "application/octet-stream" : "text/plain", "Cache-Control": "no-cache", ...headers});
	res.end(body || "Not found");
}

const port = Number(process.env.E2E_PORT || 8110);
const listen = (n, handler) => new Promise(resolve => http.createServer((req, res) => handler(req, res, new URL(req.url, "http://localhost"))).listen(port + n, "127.0.0.1", resolve));
const copyServer = headers => (req, res, {pathname}) => send(res, copy, pathname.startsWith("/tools/") ? pathname.slice(7) : "missing", headers);
await listen(1, copyServer({"Access-Control-Allow-Origin": "*"}));
await listen(2, copyServer({}));
await listen(0, (req, res, url) => {
	if (url.pathname === "/broker") return broker(req, res, url.searchParams.get("id"));
	return url.pathname.startsWith(PAGE) ? send(res, app, url.pathname.slice(PAGE.length)) : send(res, app, "missing");
});
console.log(`http://127.0.0.1:${port}${PAGE}  5etools copy: http://127.0.0.1:${port + 1}/tools/`);

// Writes the service worker of the hosted edition (client/hosted-sw.js) into a finished build. The worker gets the list
// of the files that the app needs for a start, with the hash of each one. The other files change nothing in the app, or
// they can change after the build (.github/workflows/test-page.yml).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const SOURCE = path.resolve(import.meta.dirname, "../client/hosted-sw.js");

/** `peerjs` is the address of PeerJS from the folder of the page. */
export function writeServiceWorker (dir, peerjs) {
	const hash = file => crypto.createHash("sha256").update(fs.readFileSync(path.join(dir, file))).digest("base64");
	const files = {"./": "index.html", [peerjs]: "lib/peerjs.js"};
	for (const f of fs.readdirSync(path.join(dir, "assets")).sort()) files[`assets/${f}`] = `assets/${f}`;
	const list = Object.fromEntries(Object.entries(files).map(([address, file]) => [address, `sha256-${hash(file)}`]));
	const code = fs.readFileSync(SOURCE, "utf8");
	const version = crypto.createHash("sha256").update(code + JSON.stringify(list)).digest("hex").slice(0, 16);
	const [before, after] = code.split(/^const BUILD = .*$/m);
	fs.writeFileSync(path.join(dir, "sw.js"), `${before}const BUILD = ${JSON.stringify({version, files: list})};${after}`);
}

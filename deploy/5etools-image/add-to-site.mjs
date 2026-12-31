// Adds Adventurer's Ledger to a 5etools site: the files of the unpacked zip, the entry in the menu and the file list of
// the service worker. The Dockerfile next to this file runs it in the build of an own image.
//
//   node add-to-site.mjs <folder of the site> <folder of the unpacked zip> <folder for the new and changed files>
//
// It stops with an error when 5etools changed a place that it edits, and then writes nothing. A second run on its own
// result changes nothing.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const MENU = "js/navigation.js";
const WORKER = "sw.js";
const MENU_LINE = `this._addElement_li({keyPath: [NavBar._CAT_PLAYER], page: "ledger.html", aText: "Adventurer's Ledger"});`;

/** The files that belong to the Ledger in a site. package-site.mjs puts nothing else into the zip. */
const isOfLedger = name => name === "ledger.html" || /^(js|css)\/ledger\//.test(name);
/** 5etools keeps these kinds of files in the browser for use without a connection. */
const isPrecached = name => /\.(html|js|css)$/.test(name);

/** One file in the list of the service worker, minified or not. */
const listEntry = url => String.raw`\{\s*"?revision"?:\s*"[0-9a-f]+",\s*"?url"?:\s*"${url}"\s*\}`;

const md5 = data => crypto.createHash("md5").update(data).digest("hex");

function withMenuEntry (menu) {
	if (menu.includes(`page: "ledger.html"`)) return menu;
	const lines = menu.split("\n");
	const below = lines.flatMap((line, i) => line.includes("_addElement_li(") && line.includes(`page: "statgen.html"`) ? [i] : []);
	if (below.length !== 1) throw new Error(`${MENU} does not have the entry of the Stat Generator exactly once. 5etools changed its menu.`);
	const indent = lines[below[0]].match(/^\s*/)[0];
	lines.splice(below[0] + 1, 0, indent + MENU_LINE);
	return lines.join("\n");
}

/** `files` are [url, content] of all files that the list must name with their new hash. The menu is one of them. */
function withPrecache (worker, menu, files) {
	const withoutLedger = worker.replace(new RegExp(String.raw`\s*,\s*${listEntry(String.raw`(?:ledger\.html|(?:js|css)/ledger/[^"]*)`)}`, "g"), "");
	const menuEntries = withoutLedger.match(new RegExp(listEntry(MENU.replace(".", String.raw`\.`)), "g"));
	if (menuEntries?.length !== 1) throw new Error(`${WORKER} does not list ${MENU} exactly once. 5etools changed its service worker.`);
	const entry = (url, content) => `{revision:"${md5(content)}",url:"${url}"}`;
	const added = [entry(MENU, menu), ...files.map(([url, content]) => entry(url, content))];
	return withoutLedger.replace(menuEntries[0], () => added.join(","));
}

async function readLedger (folder) {
	const found = await fs.readdir(folder, {recursive: true, withFileTypes: true});
	const names = found.filter(e => e.isFile())
		.map(e => path.relative(folder, path.join(e.parentPath, e.name)).split(path.sep).join("/"))
		.filter(isOfLedger)
		.sort();
	if (!names.includes("ledger.html")) throw new Error("The unpacked zip has no ledger.html.");
	return Promise.all(names.map(async name => [name, await fs.readFile(path.join(folder, name))]));
}

async function readIfThere (file) {
	return fs.readFile(file, "utf8").catch(e => {
		if (e.code === "ENOENT") return null;
		throw e;
	});
}

async function addToSite (site, zip, out) {
	const ledger = await readLedger(zip);
	const menu = withMenuEntry(await fs.readFile(path.join(site, MENU), "utf8"));
	const worker = await readIfThere(path.join(site, WORKER));
	const changed = [[MENU, menu]];
	if (worker !== null) changed.push([WORKER, withPrecache(worker, menu, ledger.filter(([name]) => isPrecached(name)))]);
	for (const [name, content] of [...ledger, ...changed]) {
		await fs.mkdir(path.dirname(path.join(out, name)), {recursive: true});
		await fs.writeFile(path.join(out, name), content);
	}
	console.log(`Added the Ledger to the menu${worker === null ? ". The site has no service worker." : " and to the service worker."}`);
}

const [site, zip, out] = process.argv.slice(2);
if (!out) {
	console.error("Usage: node add-to-site.mjs <site> <unpacked zip> <out>");
	process.exit(2);
}
await addToSite(site, zip, out).catch(e => {
	console.error(e.message);
	process.exit(1);
});

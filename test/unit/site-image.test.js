// The step of the image build that adds the Ledger to a 5etools site (deploy/5etools-image). The menu and the service
// worker here are synthetic. They have only the shape of the places that the step changes.
import {test} from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";

const script = path.resolve(import.meta.dirname, "../../deploy/5etools-image/add-to-site.mjs");

const NAV = `class NavBar {
	static init () {
		this._addElement_li({keyPath: [NavBar._CAT_PLAYER], page: "statgen.html", aText: "Stat Generator"});
		this._addElement_divider({keyPath: [NavBar._CAT_PLAYER]});
	}
}
`;
const LINE = `		this._addElement_li({keyPath: [NavBar._CAT_PLAYER], page: "ledger.html", aText: "Adventurer's Ledger"});`;
const LEDGER = {"ledger.html": "<p>ledger</p>", "js/ledger/ledger.js": "1", "js/ledger/data-worker.js": "2", "css/ledger/site.css": "3", "js/ledger/README.md": "text"};
const PRECACHED = ["css/ledger/site.css", "js/ledger/data-worker.js", "js/ledger/ledger.js", "ledger.html"];

const md5 = text => crypto.createHash("md5").update(text).digest("hex");
const entry = (url, text) => `{revision:"${md5(text)}",url:"${url}"}`;
/** As the build of 5etools writes the list of files, once minified and once readable. */
const minified = `var a=1;Ie([${entry("js/navigation.js", NAV)},${entry("index.html", "home")}]);var m=new Map([["img/a.webp","ff"]]);`;
const readable = `  precacheAndRoute([{ "revision": "${md5(NAV)}", "url": "js/navigation.js" }, { "revision": "${md5("home")}", "url": "index.html" }]);\n`;

function write (dir, files) {
	for (const [name, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, name)), {recursive: true});
		fs.writeFileSync(path.join(dir, name), text);
	}
}

/** A site and the unpacked zip in temporary folders. */
function setUp (t, {nav = NAV, sw = minified, ledger = LEDGER} = {}) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "ledger-image-"));
	t.after(() => fs.rmSync(root, {recursive: true, force: true}));
	const site = path.join(root, "site");
	write(site, {"js/navigation.js": nav, ...sw === null ? {} : {"sw.js": sw}});
	write(path.join(root, "zip"), ledger);
	const run = () => spawnSync(process.execPath, [script, site, path.join(root, "zip"), site], {encoding: "utf8"});
	const read = name => fs.readFileSync(path.join(site, name), "utf8");
	return {site, run, read};
}

const revisions = sw => Object.fromEntries([...sw.matchAll(/revision"?:\s*"(\w+)",\s*"?url"?:\s*"([^"]+)"/g)].map(m => [m[2], m[1]]));
/** The list of files of the service worker must still be JavaScript. */
const listOf = sw => new Function(`return ${sw.slice(sw.indexOf("[{"), sw.indexOf("}]") + 2)}`)();

test("site image: the menu gets the entry below the Stat Generator", t => {
	const {run, read} = setUp(t);
	assert.equal(run().status, 0);
	assert.equal(read("js/navigation.js"), NAV.replace(`"Stat Generator"});\n`, `"Stat Generator"});\n${LINE}\n`));
});

test("site image: the files of the zip come to the site", t => {
	const {run, read} = setUp(t);
	run();
	for (const [name, text] of Object.entries(LEDGER)) assert.equal(read(name), text);
});

for (const [shape, sw] of [["minified", minified], ["readable", readable]]) {
	test(`site image: the ${shape} service worker lists the Ledger and the new menu`, t => {
		const {run, read} = setUp(t, {sw});
		assert.equal(run().status, 0);
		const found = revisions(read("sw.js"));
		assert.deepEqual(Object.keys(found).sort(), [...PRECACHED, "index.html", "js/navigation.js"].sort());
		for (const name of [...PRECACHED, "js/navigation.js"]) assert.equal(found[name], md5(read(name)), name);
		assert.equal(listOf(read("sw.js")).length, PRECACHED.length + 2);
	});

	test(`site image: a second run changes nothing (${shape})`, t => {
		const {run, read} = setUp(t, {sw});
		run();
		const first = [read("js/navigation.js"), read("sw.js")];
		assert.equal(run().status, 0);
		assert.deepEqual([read("js/navigation.js"), read("sw.js")], first);
	});
}

test("site image: a newer Ledger replaces the old entries of the service worker", t => {
	const old = `Ie([${entry("js/navigation.js", NAV)},${entry("js/ledger/gone.js", "old")},${entry("ledger.html", "old")}]);`;
	const {run, read} = setUp(t, {sw: old});
	assert.equal(run().status, 0);
	const found = revisions(read("sw.js"));
	assert.equal(found["ledger.html"], md5(LEDGER["ledger.html"]));
	assert.equal(found["js/ledger/gone.js"], undefined);
	assert.equal(listOf(read("sw.js")).length, PRECACHED.length + 1);
});

test("site image: a menu line that is there stays the only one", t => {
	const byHand = NAV.replace("this._addElement_divider", `${LINE.trim()}\n\t\tthis._addElement_divider`);
	const {run, read} = setUp(t, {nav: byHand, sw: null});
	assert.equal(run().status, 0);
	assert.equal(read("js/navigation.js"), byHand);
});

test("site image: a site without a service worker gets the menu entry", t => {
	const {site, run} = setUp(t, {sw: null});
	assert.equal(run().status, 0);
	assert.ok(!fs.existsSync(path.join(site, "sw.js")));
});

for (const [what, options, message] of [
	["a menu without the Stat Generator", {nav: "class NavBar {}\n"}, /navigation\.js.*Stat Generator/],
	["a service worker of an unknown shape", {sw: "self.addEventListener('fetch', () => {});"}, /sw\.js/],
	["a zip without the page", {ledger: {"js/ledger/ledger.js": "1"}}, /ledger\.html/],
]) {
	test(`site image: ${what} stops the build and changes nothing`, t => {
		const {site, run, read} = setUp(t, options);
		const result = run();
		assert.notEqual(result.status, 0);
		assert.match(result.stderr, message);
		assert.equal(read("js/navigation.js"), options.nav ?? NAV);
		assert.ok(!fs.existsSync(path.join(site, "css")));
	});
}

// The colors of the books: from the style sheet of the 5etools site and from homebrew, and readable on each ground (rule R17).
import {test} from "node:test";
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {colorsOfSource, readSourceColors} from "../../shared/source-colors.js";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {FetchLoader} from "../../client/src/backend/static/fetch-loader.js";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";

const CSS = `@layer vetools{.ve-source__TST{color:#ff8800 !important;border-color:#ff8800 !important}.ve-source__TS1,.ve-source__Te_St{color:purple !important}
	.ve-night-mode .ve-source__TST{color:#102030 !important}.other{color:#123456}}`;
const GROUNDS = {day: ["#ffffff", "#f5f5f5", "#e3eef9", "#fdf1dc", "#e9ecda"], night: ["#222222", "#383838", "#2c3a48", "#2e2a22"]};

function contrast (a, b) {
	const [x, y] = [a, b].map(hex => {
		const [r, g, blue] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
		return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
	}).sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
}

test("the style sheet gives the colors of the books, also for a group of them and by name", () => {
	const known = readSourceColors(CSS);
	assert.deepEqual(known.get("tst"), {day: "#ff8800", night: "#102030"});
	assert.deepEqual(known.get("ts1"), {day: "#800080"});
	assert.deepEqual(known.get("te_st"), {day: "#800080"});
	assert.equal(known.size, 3);
	assert.deepEqual(readSourceColors(".sourcePHB{color:#abc}").get("phb"), {day: "#aabbcc"}, "an older version of 5etools");
	for (const broken of [null, undefined, 5, "", ".ve-source__X{color:url(x)}", "{{{".repeat(1e5)]) assert.equal(readSourceColors(broken).size, 0);
});

test("each color can be read on each ground, by day and by night", () => {
	const steps = ["00", "40", "80", "c0", "ff"];
	const all = steps.flatMap(r => steps.flatMap(g => steps.map(b => `#${r}${g}${b}`)));
	for (const hex of all) {
		const colors = colorsOfSource({id: "X", group: "core"}, new Map([["x", {day: hex, night: hex}]]));
		for (const time of ["day", "night"]) for (const ground of GROUNDS[time]) {
			assert.ok(contrast(colors[time], ground) >= 4.5, `${hex} ${time}: ${colors[time]} on ${ground}`);
		}
	}
});

test("a color that can be read stays as it is", () => {
	assert.deepEqual(colorsOfSource({id: "X", group: "core"}, new Map([["x", {day: "#4a3070", night: "#e0c0a0"}]])), {day: "#4a3070", night: "#e0c0a0"});
});

test("homebrew has its own color, or the one of all homebrew", () => {
	const brew = {id: "Brew+", group: "homebrew"};
	assert.deepEqual(colorsOfSource(brew, new Map(), {day: "4a3070", night: "E0C0A0"}), {day: "#4a3070", night: "#e0c0a0"});
	for (const own of [null, {day: "red; }", night: {}}, {day: 7}]) assert.equal(colorsOfSource(brew, new Map(), own), null);
	assert.equal(colorsOfSource({id: "UATest", group: "ua"}, new Map()), null);
	assert.match(colorsOfSource({id: "NEW", group: "core"}, new Map()).day, /^#[0-9a-f]{6}$/, "a book that the style sheet does not name");
});

test("the source list of the data has the colors, and the data works without a style sheet", async t => {
	const root = await fs.mkdtemp(path.join(os.tmpdir(), "ledger-colors-"));
	t.after(() => fs.rm(root, {recursive: true, force: true}));
	await writeFixtures(root);
	const colorOf = async () => (await buildCompendium(new DataLoader({dir: root}), [], () => {})).bundle.sources.find(s => s.id === "TS1").colors;
	const without = await colorOf();
	assert.ok(without.day && without.night);
	await fs.mkdir(path.join(root, "css"), {recursive: true});
	await fs.writeFile(path.join(root, "css/main.css"), CSS);
	assert.equal((await colorOf()).day, "#800080");
});

test("in the browser, a missing style sheet changes nothing for the other files", async () => {
	const asked = [];
	const loader = answer => new FetchLoader("https://site.test/5e/data/", {fetchFile: async url => {
		asked.push(url);
		return answer();
	}});
	assert.equal(await loader(() => ({ok: true, status: 200, text: async () => CSS})).loadStyles(), CSS);
	assert.deepEqual(asked, ["https://site.test/5e/css/main.css"]);
	for (const bad of [() => ({ok: false, status: 404}), () => { throw new TypeError("Failed to fetch"); }]) {
		const one = loader(bad);
		assert.equal(await one.loadStyles(), null);
		assert.equal(one.whole, true);
	}
	assert.equal(await new FetchLoader("https://site.test/demo/data/", {styles: false, fetchFile: () => assert.fail("no request")}).loadStyles(), null);
});

test("every short name of a book on a page takes its color, except in a plain sentence or a native list", () => {
	const folder = new URL("../../client/src/", import.meta.url);
	// A native list cannot color a part of an option, and the other two are one sentence with several names.
	const plain = /<option|options?\b|BlockedParts|PrintSpells/;
	const gray = [];
	for (const file of readdirSync(folder, {recursive: true}).filter(f => f.endsWith(".jsx"))) {
		for (const [i, line] of readFileSync(new URL(file.replaceAll("\\", "/"), folder), "utf8").split("\n").entries()) {
			const badge = /className=.*\bsrc-(badge|text|inline)\b/.test(line) && !/sourceClass|<SourceText|common\.source/.test(line);
			const text = /<(span|div|td|li|small|b)\b[^>]*>[^<]*\{([\w.]*\bsource|sourceText\(.*?\))\}/.test(line) && !/sourceClass/.test(line);
			if ((badge || text) && !plain.test(`${file} ${line}`)) gray.push(`${file}:${i + 1}`);
		}
	}
	assert.deepEqual(gray, []);
});

// Compares the results of this working copy with the ones of an older commit: the sheet, the PDF, the files for Foundry
// VTT, the checked character and the data build. For a change that makes the code easier to read and changes no result.
//   node scripts/compare-results.mjs [commit] [--count 200] [--from 0] [--only sheet]
// The commit is `HEAD` without an argument. The rules data is the synthetic data of the tests, or the 5etools copy of
// FIVETOOLS_DIR. The synthetic data has few classes, so it finds only a part of the errors. The script stores nothing. It
// ends with an error when a result is different.
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {parseArgs} from "node:util";
import {writeFixtures} from "../test/fixtures/make-fixtures.mjs";
import {makeFieldsPdf} from "../test/fixtures/make-form-pdf.mjs";
import {seededRand} from "../test/helpers/helpers.mjs";
import {madeCharacters} from "../test/helpers/made-characters.mjs";

const {values: args, positionals: [commit = "HEAD"]} = parseArgs({
	allowPositionals: true,
	options: {count: {type: "string", default: "200"}, from: {type: "string", default: "0"}, only: {type: "string"}},
});
const SHOWN = 12;
const here = path.resolve(import.meta.dirname, "..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "ledger-compare-"));
process.on("exit", () => fs.rmSync(temp, {recursive: true, force: true}));

const PARTS = ["shared", "server", "client/src/i18n/en.js", "package.json"];
const old = path.join(temp, "old");
fs.mkdirSync(old);
execFileSync("tar", ["-x", "-C", old], {input: execFileSync("git", ["archive", commit, ...PARTS], {cwd: here, maxBuffer: 1 << 28})});

// The same moment and the same random numbers for both, because the ids of new items use them.
let random = seededRand(1);
Math.random = () => random(1e9) / 1e9;
Date.now = () => 1.7e12;

async function load (root) {
	const from = file => import(path.join(root, file));
	// Up to version 0.11.0, sheet-template.js also had the fields of the official sheet.
	const fields = "shared/pdf/sheet-fields.js";
	const modules = await Promise.all([
		"server/data/loader.js", "server/data/compendium.js", "shared/engine/data-index.js", "shared/engine/evaluate.js",
		"shared/engine/decisions.js", "shared/engine/random-character.js", "shared/engine/randomize.js", "shared/character.js",
		"shared/pdf/sheet-pdf.js", "shared/pdf/sheet-template.js", "shared/foundry/export.js", "shared/foundry/import.js",
		...(fs.existsSync(path.join(root, fields)) ? [fields] : []),
	].map(from));
	const texts = await from("client/src/i18n/en.js");
	const words = texts.default;
	const t = (key, params = {}) => String(words[key] ?? key).replace(/\{(\w+)\}/g, (all, name) => params[name] ?? all);
	return Object.assign({t}, ...modules);
}

/** The id of a new item has a counter that runs on, so the result has "(id 1)", "(id 2)" and so on in its place. */
const NEW_ID = new RegExp(`\\bi${Date.now().toString(36)}\\w+`, "g");

/** The value as plain data. A getter gives its value, and a Map keeps its order. */
function plain (v, ids = new Map()) {
	const inside = x => plain(x, ids);
	if (typeof v === "string") return v.replace(NEW_ID, id => ids.get(id) || ids.set(id, `(id ${ids.size + 1})`).get(id));
	if (v instanceof Map) return {"(Map)": [...v].map(inside)};
	if (v instanceof Set) return {"(Set)": [...v].map(inside)};
	if (v instanceof Uint8Array) return Buffer.from(v).toString("latin1").split("\n");
	if (Array.isArray(v)) return v.map(inside);
	if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [inside(k), inside(x)]));
	return typeof v === "function" ? "(function)" : v;
}

/** The places where two plain values differ: [path, old, new]. */
function differences (a, b, at = "", out = []) {
	if (Object.is(a, b) || out.length >= SHOWN) return out;
	const both = [a, b].every(v => v && typeof v === "object") && Array.isArray(a) === Array.isArray(b);
	if (!both) out.push([at, a, b]);
	else for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[k], b[k], `${at}/${k}`, out);
	return out;
}

/** What a call gives, or the message of its error. Each call starts with the same random numbers. */
async function run (fn) {
	random = seededRand(7);
	try {
		return {value: await fn()};
	} catch (e) {
		return {error: `${e.name}: ${e.message}`};
	}
}

const counts = new Map(); // subject -> {all, bad, failed}
let shown = 0;
async function compare (subject, name, first, second) {
	const [before, after] = [await run(first), await run(second)];
	const found = differences(plain(before), plain(after));
	const row = counts.get(subject) || {all: 0, bad: 0, failed: 0};
	counts.set(subject, {all: row.all + 1, bad: row.bad + (found.length ? 1 : 0), failed: row.failed + (before.error ? 1 : 0)});
	const short = v => String(JSON.stringify(v)).slice(0, 160);
	for (const [at, a, b] of found) if (shown++ < SHOWN) console.log(`${subject}, ${name}: ${at}\n  before ${short(a)}\n  after  ${short(b)}`);
	return before.value;
}

const [before, after] = await Promise.all([load(old), load(here)]);
const dir = process.env.FIVETOOLS_DIR || await writeFixtures(path.join(temp, "data"));
const built = await compare("data build", dir, ...[before, after].map(m => async () => {
	const {gzip, etag, json, ...parts} = await m.buildCompendium(new m.DataLoader({dir}), []);
	parts.bundle.meta.builtAt = null;
	return parts;
}));
const idx = before.createIndex(JSON.parse(JSON.stringify(built.bundle)));
const template = makeFieldsPdf(before.templateFields());

for (const {name, char, opts} of madeCharacters(before, idx, {from: Number(args.from), count: Number(args.count)})) {
	const each = async (subject, fn) => (!args.only || subject === args.only) && compare(subject, name, () => fn(before), () => fn(after));
	await each("character", m => m.validateCharacter(structuredClone(char)));
	const result = await each("sheet", m => m.evaluate(char, idx, opts));
	if (!result || args.only) continue;
	const input = m => ({char, result, idx, t: m.t});
	await each("PDF", m => m.buildSheetPdf(input(m)));
	await each("official PDF", m => m.fillOfficialSheet({...input(m), template}));
	const actor = await each("Foundry export", m => m.exportFoundryActor(char, result, idx));
	if (actor) await each("Foundry import", m => m.importFoundryActor(JSON.parse(JSON.stringify(actor)), idx));
	await each("decisions", m => m.fill(char, idx, {rand: seededRand(3)}).char);
}

for (const [subject, {all, bad, failed}] of counts) console.log(`${subject}: ${all} compared, ${bad} different${failed ? `, ${failed} with an error` : ""}`);
if ([...counts.values()].some(c => c.bad)) process.exitCode = 1;

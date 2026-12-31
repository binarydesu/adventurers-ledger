// Counts how much of the rules text the app applies: for each rules version, and for official books, partner content and
// homebrew. For each feature, trait, feat and option, it compares the values that the text names with the sheet.
//   FIVETOOLS_DIR=/path/to/5etools HOMEBREW_DIR=/path/to/files node scripts/rule-coverage.mjs [--every 10]
//   --save before.json     stores the result, --compare before.json names what the app does not apply any more
//   --kinds                also shows the numbers for each kind of value, --list each value that is only text
//   --every 10             takes only each 10th entry, always the same ones. --workers 2 uses less of the computer.
// Without FIVETOOLS_DIR, the script reads the synthetic data of the tests. The same code and the same data always give the
// same numbers. The stored result and the list have names from the books, so keep them outside the repository. The script
// ends with an error when --compare finds a loss. docs/MAINTENANCE.md says what the numbers mean and where they are not exact.
import {createHash} from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {parseArgs} from "node:util";
import {Worker, isMainThread, parentPort, workerData} from "node:worker_threads";
import {DataLoader} from "../server/data/loader.js";
import {buildCompendium} from "../server/data/compendium.js";
import {writeFixtures} from "../test/fixtures/make-fixtures.mjs";
import {readHomebrew} from "../test/helpers/homebrew.mjs";
import {shortLivedDir} from "../test/helpers/old-commit.mjs";
import {bookSets, lostValues, measureCoverage, tableOf} from "../test/helpers/rule-coverage.mjs";

/** A task has about this many entries, so that all workers end at about the same time. */
const ENTRIES = 150;
const SHOWN = 40;

/** A worker reads the data once and then counts one task after the other. */
function work ({json, sets, every}) {
	const bundle = JSON.parse(json);
	parentPort.on("message", ({set, part, parts}) => parentPort.postMessage(measureCoverage(bundle, sets[set], {part, parts, every})));
	parentPort.postMessage([]);
}

/** The tasks, the largest set of books first. */
function tasksOf (bundle, sets) {
	const entries = [bundle.subclass, bundle.race, bundle.subrace, bundle.feat, bundle.optionalfeature, bundle.class].flat();
	const count = new Map();
	for (const {source} of entries) count.set(source.toLowerCase(), (count.get(source.toLowerCase()) || 0) + 1);
	const official = entries.filter(({_brew}) => !_brew).length;
	const sizeOf = ({own}) => (own ? [...own].reduce((sum, source) => sum + (count.get(source) || 0), 0) : official);
	return sets.map(sizeOf).map((size, set) => ({set, size, parts: Math.ceil(size / ENTRIES)}))
		.sort((a, b) => b.size - a.size)
		.flatMap(({set, parts}) => Array.from({length: parts}, (_, part) => ({set, part, parts})));
}

/** Counts all tasks with some workers. The order of the result does not depend on the workers. */
async function measureAll (given, tasks, count) {
	const found = [];
	const waiting = [...tasks];
	await Promise.all(Array.from({length: Math.min(count, tasks.length)}, () => new Promise((resolve, reject) => {
		const worker = new Worker(new URL(import.meta.url), {workerData: given});
		worker.on("error", reject);
		worker.on("exit", resolve);
		worker.on("message", list => {
			found.push(...list);
			const next = waiting.shift();
			if (next) worker.postMessage(next);
			else worker.terminate();
		});
	})));
	return found.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** A short text that is the same for the same files. Two results compare only if it is equal. */
function fingerprintOf (folder, homebrew) {
	const hash = createHash("sha256");
	const files = fs.readdirSync(folder, {recursive: true}).filter(name => name.endsWith(".json")).sort();
	for (const name of files) hash.update(name).update(fs.readFileSync(path.join(folder, name)));
	for (const {name, data} of homebrew) hash.update(name).update(JSON.stringify(data));
	return hash.digest("hex").slice(0, 12);
}

const percent = share => (Number.isNaN(share) ? "-" : `${share.toFixed(1)} %`);

function showTable (found) {
	console.table(tableOf(found).map(row => ({
		rules: row.ruleset, origin: row.origin, features: row.features, full: row.full, part: row.part, "only text": row.text,
		"after a choice": row.decision, "no value": row.none, unknown: row.unknown,
		"in full": percent(row.fullShare), "of the values": percent(row.valueShare), "of lasting values": percent(row.lastingShare),
	})));
}

function showKinds (found) {
	const rows = {};
	for (const {promised, missing, ruleset} of found) {
		for (const kind of promised) {
			const row = rows[kind] ??= {"2014": 0, "2014 only text": 0, "2024": 0, "2024 only text": 0};
			row[ruleset]++;
			if (missing.includes(kind)) row[`${ruleset} only text`]++;
		}
	}
	console.table(rows);
}

/** Names what the app does not apply any more. Returns whether something is lost. */
function showLosses (before, {found, fingerprint, every}) {
	const isSame = before.fingerprint === fingerprint && before.every === every;
	if (!isSame) throw new Error("The stored result is from other data or has another --every, so the numbers do not compare.");
	const [lost, gained] = [lostValues(before.found, found), lostValues(found, before.found)];
	const show = (title, list) => {
		console.log(`${title}: ${list.length} features`);
		for (const {id, kinds} of list.slice(0, SHOWN)) console.log(`  ${id}: ${kinds.join(", ")}`);
	};
	show("Not applied any more", lost);
	show("New on the sheet", gained);
	return lost.length > 0;
}

async function main () {
	const {values: args} = parseArgs({options: {
		save: {type: "string"}, compare: {type: "string"}, every: {type: "string", default: "1"}, kinds: {type: "boolean"}, list: {type: "boolean"},
		workers: {type: "string", default: String(Math.max(1, os.availableParallelism() - 1))},
	}});
	const every = Math.max(1, Number(args.every) || 1);
	const before = args.compare && JSON.parse(fs.readFileSync(args.compare, "utf8"));
	const dir = process.env.FIVETOOLS_DIR || await writeFixtures(path.join(shortLivedDir("ledger-coverage-"), "data"));
	const homebrew = await readHomebrew(process.env.HOMEBREW_DIR);
	const {json} = await buildCompendium(new DataLoader({dir}), homebrew);
	const bundle = JSON.parse(json);
	const sets = bookSets(bundle, homebrew);
	const found = await measureAll({json, sets, every}, tasksOf(bundle, sets), Math.max(1, Number(args.workers) || 1));
	const result = {fingerprint: fingerprintOf(dir, homebrew), every, found};

	console.log(`Data ${result.fingerprint}, ${homebrew.length} homebrew files${every > 1 ? `, each ${every}th entry` : ""}`);
	showTable(found);
	if (args.kinds) showKinds(found);
	if (args.list) for (const {id, missing} of found) if (missing.length) console.log(`${id}: ${missing.join(", ")}`);
	if (args.save) fs.writeFileSync(args.save, JSON.stringify(result));
	if (before && showLosses(before, result)) process.exitCode = 1;
}

if (isMainThread) await main();
else work(workerData);

// Writes a list of every rules text with what the app applies of it: class features, traits, feats, options, spells,
// items, magic variants, backgrounds and the features of sidekicks. docs/MAINTENANCE.md says how to read it.
//   FIVETOOLS_DIR=/path/to/5etools HOMEBREW_DIR=/path/to/files node scripts/rule-list.mjs --out /path/outside [--all | --open]
//   --all                  counts everything again. Without it, a text counts again only when its data changed or when a
//                          reader gives another result for it. A change elsewhere in the engine can need --all.
//   --open                 counts again only what missed a value. It is for the work on one kind of rule.
//   --find "wild shape"    shows the lines with this in the name, --book XPHB, --kind item and --state text,part choose more
//   --texts                also shows the text of these lines. --workers 2 uses less of the computer.
// Without FIVETOOLS_DIR, the script reads the synthetic data of the tests.
// The list has the texts of the books. Keep it outside the repository and do not share it.
import {createHash} from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {parseArgs} from "node:util";
import {gunzipSync, gzipSync} from "node:zlib";
import {Worker, isMainThread, parentPort, workerData} from "node:worker_threads";
import {DataLoader} from "../server/data/loader.js";
import {buildCompendium} from "../server/data/compendium.js";
import {writeFixtures} from "../test/fixtures/make-fixtures.mjs";
import {readHomebrew} from "../test/helpers/homebrew.mjs";
import {here, shortLivedDir} from "../test/helpers/old-commit.mjs";
import {ORIGINS, STATES, bookSets} from "../test/helpers/rule-coverage.mjs";
import {dataPrint, readerPrint, unitsOf} from "../test/helpers/rule-list.mjs";
import {loadReaders} from "../test/helpers/text-readers.mjs";
import {lc} from "../shared/util.js";

/** These files say what counts. After a change of them, no stored line is right any more. */
const COUNTER = ["shared/engine/promises.js", "shared/engine/only-text.js", "test/helpers/rule-coverage.mjs", "test/helpers/rule-list.mjs",
	"test/helpers/text-on-purpose.mjs"];
/** An official book has many units, so each worker takes a part of them. */
const PARTS = 24;
const SHOWN = 200;

const printOf = parts => parts.reduce((hash, part) => hash.update(part), createHash("sha1")).digest("hex").slice(0, 16);
const filesBelow = folder => fs.readdirSync(path.join(here, folder), {recursive: true}).filter(name => name.endsWith(".js")).sort()
	.map(name => path.join(folder, name));
const codePrint = files => printOf(files.map(file => fs.readFileSync(path.join(here, file))));

// ---------- The work of one worker ----------

/** Whether the stored lines of a unit are still right. */
function isSame (known, print, {engine, counter, all, open}) {
	if (all || !known || known.data !== print.data) return false;
	if (open) return !known.misses;
	if (known.counter !== counter) return false;
	return known.engine === engine || known.readers === print.readers();
}

/** The units of a set. The next task of a worker is often from the same set, so it keeps the last ones. */
function unitReader (bundle, sets) {
	let last = {};
	return set => (last.set === set ? last : (last = {set, units: unitsOf(bundle, sets[set])})).units;
}

/** Counts the units of one part of a set. A unit that is the same as before comes back without lines. */
function countPart ({unitsFor, readers, code}, {set, part, parts, known}) {
	return unitsFor(set).filter((_, i) => i % parts === part).map(unit => {
		let readBefore;
		const print = {data: dataPrint(unit), readers: () => (readBefore ??= readerPrint(unit, readers))};
		if (isSame(known?.[unit.id], print, code)) return {id: unit.id};
		return {id: unit.id, data: print.data, readers: print.readers(), engine: code.engine, counter: code.counter, found: unit.measure()};
	});
}

async function work ({json, sets, code}) {
	const given = {unitsFor: unitReader(JSON.parse(json), sets), code, readers: await loadReaders(here)};
	parentPort.on("message", task => parentPort.postMessage({set: task.set, units: countPart(given, task)}));
	parentPort.postMessage(null);
}

/** Gives the tasks to some workers. `take` gets each answer. */
function runAll (given, tasks, count, take) {
	const waiting = [...tasks];
	return Promise.all(Array.from({length: Math.min(count, tasks.length)}, () => new Promise((resolve, reject) => {
		const worker = new Worker(new URL(import.meta.url), {workerData: given});
		worker.on("error", reject);
		worker.on("exit", resolve);
		worker.on("message", answer => {
			if (answer) take(answer);
			const next = waiting.shift();
			if (next) worker.postMessage(next());
			else worker.terminate();
		});
	})));
}

// ---------- The stored list ----------

const fileOf = (out, origin) => path.join(out, `${origin}.json.gz`);
/** {set: {print, units: {id: {data, readers, engine, counter, found}}}} of one origin. */
const readList = (out, origin) => (fs.existsSync(fileOf(out, origin)) ? JSON.parse(gunzipSync(fs.readFileSync(fileOf(out, origin)))) : {});

/** Writes a new file and then puts it in the place of the old one, so that a stop in the middle loses nothing. */
function writeList (out, origin, list) {
	const file = fileOf(out, origin);
	fs.writeFileSync(`${file}.new`, gzipSync(JSON.stringify(list)));
	fs.renameSync(`${file}.new`, file);
}

/** The fingerprint of the data of each set: its own books, the ones that it needs, and the official ones. */
function setPrints (bundle, sets, homebrew) {
	const isAdded = new Set(bundle.sources.filter(source => source.homebrew).map(({id}) => lc(id)));
	const isOfficial = one => one && !one.homebrew && !isAdded.has(lc(one.source ?? one.inherits?.source));
	const official = printOf(Object.values(bundle).filter(Array.isArray).map(list => JSON.stringify(list.filter(isOfficial))));
	const files = new Map();
	for (const {id, data} of homebrew) {
		const print = printOf([JSON.stringify(data)]);
		for (const source of bundle.sources) if (source.homebrew?.brewId === id) files.set(lc(source.id), print);
	}
	return sets.map(({own, others}) => printOf([official, ...[...(own || []), ...others].map(source => `${source} ${files.get(source)}`)]));
}

// ---------- What the script shows ----------

/** All units of the lists, and all of their lines. */
const unitsIn = lists => Object.values(lists).flatMap(list => Object.values(list)).flatMap(({units}) => Object.values(units));
const linesOf = lists => unitsIn(lists).flatMap(({found}) => found);

function showTable (lines) {
	const rows = {};
	for (const {origin, kind, state} of lines) {
		const row = rows[`${origin} ${kind}`] ??= {texts: 0, ...Object.fromEntries(STATES.map(name => [name, 0]))};
		row.texts++;
		row[state]++;
	}
	console.table(rows);
}

function showLines (lines, args) {
	const isIn = (list, value) => !list || lc(list).split(",").includes(lc(value));
	const isWanted = ({name, source, kind, state}) => (
		isIn(args.book, source) && isIn(args.kind, kind) && isIn(args.state, state) && lc(name).includes(lc(args.find || ""))
	);
	const wanted = lines.filter(isWanted);
	console.log(`${wanted.length} lines`);
	for (const {name, source, kind, ruleset, state, promised, missing, text} of wanted.slice(0, SHOWN)) {
		const open = missing.length ? `. Open: ${missing.join(", ")}` : "";
		console.log(`${name} (${source}, ${kind}, ${ruleset}): ${state}. Names ${promised.join(", ") || "nothing"}${open}`);
		if (args.texts) console.log(`  ${String(text).replaceAll("\n", "\n  ")}`);
	}
}

// ---------- The run ----------

/** Whether nothing of a set changed, neither its data nor the code. */
function isUntouched (known, print, {engine, counter, all, open}) {
	return !all && !open && known?.print === print && Object.values(known.units).every(unit => unit.engine === engine && unit.counter === counter);
}

/** The tasks for one set. A worker needs the fingerprints of the stored units, but not their lines. */
function tasksOf (set, own, units = {}) {
	const parts = own ? 1 : PARTS;
	const known = Object.fromEntries(Object.entries(units).map(([id, {found, ...prints}]) =>
		[id, {...prints, misses: found.some(({missing, state}) => missing.length || ["decision", "unknown"].includes(state))}]));
	return Array.from({length: parts}, (_, part) => () => ({set, part, parts, known}));
}

/** Brings the lists up to date: {lists, counted, kept, older}. */
async function update (args) {
	const homebrew = await readHomebrew(process.env.HOMEBREW_DIR);
	const dir = process.env.FIVETOOLS_DIR || await writeFixtures(path.join(shortLivedDir("ledger-list-"), "data"));
	const {json} = await buildCompendium(new DataLoader({dir}), homebrew);
	const bundle = JSON.parse(json);
	const sets = bookSets(bundle, homebrew);
	const prints = setPrints(bundle, sets, homebrew);
	const code = {engine: codePrint(filesBelow("shared")), counter: codePrint(COUNTER), all: Boolean(args.all), open: Boolean(args.open)};
	const origins = ORIGINS.filter(origin => sets.some(set => set.origin === origin));
	const before = Object.fromEntries(origins.map(origin => [origin, readList(args.out, origin)]));
	const lists = Object.fromEntries(origins.map(origin => [origin, {}]));

	const tasks = [];
	const result = {lists, counted: 0, kept: 0};
	sets.forEach(({origin, name, own}, i) => {
		const known = before[origin][name];
		const isKept = isUntouched(known, prints[i], code);
		lists[origin][name] = isKept ? known : {print: prints[i], units: {}};
		if (isKept) result.kept += Object.keys(known.units).length;
		else tasks.push(...tasksOf(i, own, known?.units));
	});
	await runAll({json, sets, code}, tasks, Math.max(1, Number(args.workers) || 1), ({set, units}) => {
		const {origin, name} = sets[set];
		for (const {id, ...unit} of units) {
			lists[origin][name].units[id] = unit.found ? unit : before[origin][name].units[id];
			result[unit.found ? "counted" : "kept"]++;
		}
	});
	fs.mkdirSync(args.out, {recursive: true});
	if (tasks.length) for (const origin of origins) writeList(args.out, origin, lists[origin]);
	return {...result, older: unitsIn(lists).filter(({engine}) => engine !== code.engine).length};
}

async function main () {
	const text = {type: "string"};
	const {values: args} = parseArgs({options: {
		out: text, all: {type: "boolean"}, open: {type: "boolean"}, find: text, book: text, kind: text, state: text, texts: {type: "boolean"},
		workers: {type: "string", default: String(Math.max(1, os.availableParallelism() - 1))},
	}});
	if (!args.out) throw new Error("The script needs --out with a folder for the list.");
	const isInside = !path.relative(here, path.resolve(args.out)).startsWith("..");
	if (isInside) throw new Error("The list has the texts of the books, so its folder must be outside the repository.");
	const start = Date.now();
	const {lists, counted, kept, older} = await update(args);
	const lines = linesOf(lists);
	showTable(lines);
	console.log(`${counted} entries counted, ${kept} kept from before, ${((Date.now() - start) / 1000).toFixed(1)} seconds`);
	if (older) console.log(`${older} entries have a result from older code. Use --all before you trust the numbers.`);
	if (args.find || args.book || args.kind || args.state) showLines(lines, args);
}

if (isMainThread) await main();
else await work(workerData);

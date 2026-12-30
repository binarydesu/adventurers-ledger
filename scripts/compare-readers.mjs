// Compares what the readers of texts read in every feature, trait, feat, option and item with the ones of an older commit.
// It reads each text alone, all features of a class, a subclass or a species together, and each spell. A change of one
// pattern can change a text that nobody thought of, and this script shows each of them.
//   node scripts/compare-readers.mjs [commit] [--only natural-weapons] [--max 40]
// The commit is `HEAD` without an argument. FIVETOOLS_DIR is a 5etools copy, and HOMEBREW_DIR a folder with homebrew files
// that count too. Without FIVETOOLS_DIR, the script reads the synthetic data of the tests, which have few texts. It
// stores nothing. It ends with an error when a value is different.
import path from "node:path";
import {parseArgs} from "node:util";
import {writeFixtures} from "../test/fixtures/make-fixtures.mjs";
import {featureTexts} from "../test/helpers/feature-texts.mjs";
import {readHomebrew} from "../test/helpers/homebrew.mjs";
import {checkOut, differences, here, shortLivedDir} from "../test/helpers/old-commit.mjs";
import {GROUP_READERS, READERS, SPELL_READERS, loadReaders} from "../test/helpers/text-readers.mjs";

const {values: args, positionals: [commit = "HEAD"]} = parseArgs({
	allowPositionals: true,
	options: {only: {type: "string"}, max: {type: "string", default: "40"}},
});
const PLACES = 3;

/** A value as plain data, so that a Map, a Set and a pattern can be compared. */
function plain (value) {
	if (value instanceof Map) return [...value].map(plain);
	if (value instanceof Set) return [...value].map(plain);
	if (Array.isArray(value)) return value.map(plain);
	if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, plain(inner)]));
	return typeof value === "function" ? String(value) : value;
}

const isEmpty = value => value == null || value === "" || value === 0 || value === false || (typeof value === "object" && Object.values(value).every(isEmpty));
/** A new field without a value is no difference. A number counts, also 0. */
const isNoValue = value => typeof value !== "number" && isEmpty(value);
const short = value => String(JSON.stringify(value)).slice(0, 200);

const temp = shortLivedDir("ledger-readers-");
const dir = process.env.FIVETOOLS_DIR || await writeFixtures(path.join(temp, "data"));
const [before, after] = await Promise.all([checkOut(commit, ["shared", "package.json"], temp), here].map(loadReaders));
const {texts, groups, spells, findItem} = await featureTexts(dir, await readHomebrew(process.env.HOMEBREW_DIR));

let shown = 0;
let changed = 0;

/** Compares what one reader gives for a list of {id, given}. `what` names the list in the result. */
function compare (reader, read, list, what) {
	let [filled, different] = [0, 0];
	for (const {id, given} of list) {
		const [was, is] = [before, after].map(m => plain(read(m, given, findItem)));
		if (!isEmpty(is)) filled++;
		const found = differences(was, is, {max: Infinity}).filter(([, a, b]) => !isNoValue(a) || !isNoValue(b)).slice(0, PLACES);
		if (!found.length) continue;
		different++;
		if (shown++ >= Number(args.max)) continue;
		console.log(`${reader}, ${id}`);
		for (const [at, a, b] of found) console.log(`  ${at}\n    before ${short(a)}\n    after  ${short(b)}`);
	}
	changed += different;
	console.log(`${reader}: ${list.length} ${what}, ${filled} with a value, ${different} different`);
}

const isWanted = ([reader]) => !args.only || reader === args.only;
const single = texts.map(one => ({id: one.id, given: one}));
const together = groups.map(({id, named}) => ({id, given: named}));
for (const [reader, read] of Object.entries(READERS).filter(isWanted)) compare(reader, read, single, "texts");
for (const [reader, read] of Object.entries(GROUP_READERS).filter(isWanted)) compare(reader, read, together, "groups");
for (const [reader, read] of Object.entries(SPELL_READERS).filter(isWanted)) compare(reader, read, spells, "spells");
if (changed) process.exitCode = 1;

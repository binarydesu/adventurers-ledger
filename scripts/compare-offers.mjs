// Compares what this working copy and an older commit offer in each rules version: which species, classes, backgrounds,
// feats, options, spells and items a character can take, what a shop sells, and the decisions of each class. For a change
// of `rules-version.js`, of `core-books.js` or of a list of options.
//   node scripts/compare-offers.mjs [commit]
// The commit is `HEAD` without an argument. FIVETOOLS_DIR is a 5etools copy, and HOMEBREW_DIR a folder with homebrew files
// that count too. Without FIVETOOLS_DIR, the script reads the synthetic data of the tests. It stores nothing. It ends with
// an error when a list is different.
import path from "node:path";
import {pathToFileURL} from "node:url";
import {writeFixtures} from "../test/fixtures/make-fixtures.mjs";
import {readHomebrew} from "../test/helpers/homebrew.mjs";
import {checkOut, differences, here, shortLivedDir} from "../test/helpers/old-commit.mjs";
import {entKey, lc} from "../shared/util.js";

const commit = process.argv[2] || "HEAD";
const SHOWN = 10;
const KINDS = {
	race: "races", subrace: "subraces", background: "backgrounds", feat: "feats", optionalfeature: "optionalfeatures", class: "classes",
};
const ITEM_TYPES = [
	"weaponSimple", "weaponMartial", "weaponSimpleMelee", "weaponSimpleRanged", "weaponMartialMelee", "weaponMartialRanged",
	"instrumentMusical", "toolArtisan", "setGaming", "focusSpellcastingArcane", "focusSpellcastingDruidic", "focusSpellcastingHoly",
];
const ENGINE = [
	"data-index", "evaluate", "randomize", "items", "loot-generator", "shop", "conditions", "actions", "mastery-rules", "spell-effects",
	"collect/rules", "collect/language-options",
];

async function load (root) {
	const files = [...ENGINE.map(name => `shared/engine/${name}.js`), "shared/character.js", "server/data/loader.js", "server/data/compendium.js"];
	return Object.assign({}, ...await Promise.all(files.map(file => import(pathToFileURL(path.join(root, file))))));
}

const keyOf = ent => entKey(ent.name, ent.source);
const keysOf = list => [...list].map(keyOf);

/** The decisions of a character with ten levels of a class. The subclass is the first one on offer. */
function decisionsOf (m, idx, ruleset, classKey) {
	const char = {...m.newCharacter({ruleset, name: "Probe"}), levels: Array.from({length: 10}, () => ({class: classKey}))};
	return m.evaluate(char, idx).choices.map(({id, options}) => ({id, options: (options || []).map(o => o.value)}));
}

/** All lists of a rules version: {name: function that makes the list}. */
function offers (m, idx, ruleset) {
	const rules = m.rulesOf(m.newCharacter({ruleset}), idx);
	const items = [...idx.baseitems.values(), ...idx.items.values()];
	const hasItem = uid => idx.items.has(lc(uid)) || idx.baseitems.has(lc(uid));
	const sale = {ruleset, exists: hasItem, yearOf: source => idx.sourceById.get(lc(source))?.edition};
	const policy = {mode: "all", list: []};
	return {
		...Object.fromEntries(Object.entries(KINDS).map(([kind, map]) => [kind, () => keysOf([...idx[map].values()].filter(ent => rules.fits(ent, kind)))])),
		spell: () => keysOf([...idx.spells.values()].filter(rules.allowsSpell)),
		builder: () => {
			const {species, olderSpecies, classes, backgrounds} = m.availableOptions(idx, ruleset, policy);
			return [species, olderSpecies, classes, backgrounds].map(keysOf);
		},
		"common items": () => keysOf(m.baseItemsFor(idx, ruleset)),
		"item types": () => ITEM_TYPES.map(type => m.equipmentTypeOptions(idx, ruleset, type, policy)),
		tools: () => keysOf(m.toolOptionItems(idx, ruleset, "any").map(({item}) => item)),
		"magic forms": () => m.magicForms(idx, ruleset).map(({name, source}) => `${name}|${source}`),
		shop: () => keysOf(items.filter(item => m.forSale(item, sale))),
		languages: () => m.languageOptions(rules).map(({value}) => value),
		conditions: () => keysOf(m.conditionsFor(idx, {ruleset, policy})),
		actions: () => m.standardActions(idx.actions, ruleset).map(({id, source}) => `${id} ${source}`),
		masteries: () => m.lastingMasteries(idx, {ruleset, policy}),
		"spell effects": () => m.offeredSpellEffects(idx, ruleset, policy),
		"decisions of the classes": () => [...idx.classes.keys()].map(key => [key, decisionsOf(m, idx, ruleset, key)]),
	};
}

const plain = value => JSON.parse(JSON.stringify(value ?? null));
let different = 0;
function report (name, was, is) {
	const found = differences(plain(was), plain(is), {max: SHOWN});
	console.log(`${name}: ${found.length ? "DIFFERENT" : "same"}${Array.isArray(is) ? `, ${is.length} entries` : ""}`);
	for (const [at, a, b] of found) console.log(`  ${at}: ${JSON.stringify(a)?.slice(0, 160)} -> ${JSON.stringify(b)?.slice(0, 160)}`);
	different += found.length;
}

const temp = shortLivedDir("ledger-offers-");
const dir = process.env.FIVETOOLS_DIR || await writeFixtures(path.join(temp, "data"));
const homebrew = await readHomebrew(process.env.HOMEBREW_DIR);
const [before, after] = await Promise.all([checkOut(commit, ["shared", "server", "package.json"], temp), here].map(load));

async function build (m) {
	const {bundle, json} = await m.buildCompendium(new m.DataLoader({dir}), structuredClone(homebrew));
	return {idx: m.createIndex(JSON.parse(json)), bundle: {...JSON.parse(json), meta: {...bundle.meta, builtAt: null}}};
}
const old = await build(before);
const now = await build(after);
report("data build", old.bundle, now.bundle);
for (const ruleset of ["2014", "2024"]) {
	const [was, is] = [offers(before, old.idx, ruleset), offers(after, old.idx, ruleset)];
	for (const name of Object.keys(is)) report(`${ruleset}, ${name}`, was[name](), is[name]());
}
if (different) process.exitCode = 1;

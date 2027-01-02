// More of the Foundry VTT export and import: the speeds, the initiative, the points of classes and the charges of items.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {classFeatureId, createIndex, parseClassFeatureRef} from "../../shared/engine/data-index.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {entriesToHtml} from "../../shared/foundry/text.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {FOUNDRY_FLAG, FOUNDRY_LIMITS} from "../../shared/foundry/format.js";
import {importFoundryActor} from "../../shared/foundry/import.js";

let idx, bundle;
before(async () => {
	const fixture = await fixtureIndex();
	({idx} = fixture);
	bundle = fixture.res.json;
});

const make = (opts, extra = {}) => {
	const c = randomCharacter(idx, {level: 5, rand: seededRand(3), ...opts});
	return validateCharacter({...c, ...extra, state: {...c.state, ...extra.state}});
};
const fighter = extra => make({ruleset: "2024", classKey: "fighter|tst"}, extra);
const barbarian = extra => make({ruleset: "2014", classKey: "barbarian|ts1"}, extra);

/** The file of a character. `edit` can change what the sheet has. */
function exportJson (char, edit = () => {}) {
	const res = evaluate(char, idx);
	edit(res);
	return JSON.parse(JSON.stringify(exportFoundryActor(char, res, idx)));
}
const itemOf = (actor, name) => actor.items.find(i => i.name === name);
const modifier = (target, value) => ({id: `m-${target}`, target, value, note: null});

// -------------------------------------------------------------------------------------------------
// The text of features that another feature names

const oakRef = name => ({type: "refSubclassFeature", subclassFeature: `${name}|Fighter|TST|Oak|HB|3`});
/** A level 5 fighter with the subclass "Oak". `start` are the entries of its first feature, `parts` the features that it can name. */
function oak (start, parts) {
	const sub = {source: "HB", className: "Fighter", classSource: "TST", subclassShortName: "Oak", subclassSource: "HB", level: 3};
	const all = JSON.parse(bundle);
	all.subclass.push({name: "Oak", shortName: "Oak", source: "HB", className: "Fighter", classSource: "TST", subclassFeatures: ["Oak|Fighter|TST|Oak|HB|3"]});
	all.subclassFeature.push({...sub, name: "Oak", entries: start}, ...parts.map(f => ({...sub, ...f})));
	const own = createIndex(all);
	const char = fighter({subclasses: {"fighter|tst": "fighter|tst|oak|hb"}});
	const result = evaluate(char, own);
	return {char, result, idx: own, actor: JSON.parse(JSON.stringify(exportFoundryActor(char, result, own)))};
}
const textOf = ({actor}, name = "Oak") => actor.items.find(i => i.type === "feat" && i.name === name).system.description.value;

test("export: the item of a feature has the text of the features that it names", () => {
	const file = oak(["The start.", oakRef("Roots"), "The end."], [{name: "Roots", entries: ["You stand <b>firm</b>.", oakRef("Bark")]}, {name: "Bark", entries: [{type: "list", items: ["Hard", "Dry"]}]}]);
	assert.equal(textOf(file), "<p>The start.</p><p><strong>Roots</strong></p><p>You stand &lt;b&gt;firm&lt;/b&gt;.</p><p><strong>Bark</strong></p><ul><li>Hard</li><li>Dry</li></ul><p>The end.</p>");
	// The item of the subclass has each feature on its own already.
	const whole = file.actor.items.find(i => i.type === "subclass").system.description.value;
	for (const part of ["The start.", "You stand", "Dry"]) assert.equal(whole.split(part).length, 2, part);
});

test("export: a feature that names itself, or an unknown one, does not stop the export", () => {
	const loop = oak([oakRef("Oak"), oakRef("Roots"), oakRef("Nothing"), {type: "refSubclassFeature"}, {type: "refClassFeature", classFeature: 7}], [{name: "Roots", entries: ["Deep.", oakRef("Roots"), oakRef("Oak"), oakRef("Bark")]}, {name: "Bark", entries: [oakRef("Roots"), "Hard."]}]);
	assert.equal(textOf(loop), "<p><strong>Roots</strong></p><p>Deep.</p><p><strong>Bark</strong></p><p>Hard.</p>");
	const chain = Array.from({length: 3000}, (_, i) => ({name: `P${i}`, entries: [oakRef(`P${i + 1}`)]}));
	const {idx: own} = oak([oakRef("P0")], chain);
	assert.ok(entriesToHtml([oakRef("P0")], 1e6, own).endsWith("<p><strong>P59</strong></p>"));
});

test("export: the text of a choice does not have the features that the player can choose from", () => {
	const file = oak(["The start.", {type: "options", count: 1, entries: ["Pick one.", oakRef("Leaf"), oakRef("Thorn")]}, oakRef("Bark")], [{name: "Leaf", entries: ["Soft."]}, {name: "Thorn", entries: ["Sharp."]}, {name: "Bark", entries: ["Hard."]}]);
	assert.equal(textOf(file), "<p>The start.</p><p>Pick one.</p><p><strong>Bark</strong></p><p>Hard.</p>");
});

test("export: a long text stays below the limit", () => {
	const parts = Array.from({length: 40}, (_, i) => ({name: `Part ${i}`, entries: ["word ".repeat(200)]}));
	const text = textOf(oak(["The start.", ...parts.map(p => oakRef(p.name))], parts));
	assert.ok(text.length <= FOUNDRY_LIMITS.featureChars && text.length > FOUNDRY_LIMITS.featureChars * 0.8, `${text.length}`);
	assert.match(text, /…<\/p>$/);
	assert.ok(FOUNDRY_LIMITS.features * FOUNDRY_LIMITS.featureChars < FOUNDRY_LIMITS.fileBytes / 2);
});

// -------------------------------------------------------------------------------------------------
// Speeds

test("export: a walking speed of 0 is 0 at the actor and at the species, and other speeds of 0 stay out", () => {
	const speeds = speed => {
		const actor = exportJson(fighter(), res => { res.sheet.speedWhole = speed; });
		return [actor.system.attributes.movement, actor.items.find(i => i.type === "race").system.movement];
	};
	assert.deepEqual(speeds({walk: 0, fly: 40, swim: 0}), [{units: "ft", walk: 0, fly: 40}, {walk: 0, units: "ft"}]);
	assert.deepEqual(speeds({walk: 25}), [{units: "ft", walk: 25}, {walk: 25, units: "ft"}]);
	// Without a number on the sheet, the species has the usual speed.
	for (const speed of [{fly: 40}, {walk: null, fly: 40}, {walk: "x", fly: 40}]) assert.deepEqual(speeds(speed), [{units: "ft", fly: 40}, {walk: 30, units: "ft"}]);
});

test("export: a custom modifier that takes the whole speed away gives 0", () => {
	const actor = exportJson(fighter({customModifiers: [modifier("speed", -99)]}));
	assert.equal(actor.system.attributes.movement.walk, 0);
	assert.equal(actor.items.find(i => i.type === "race").system.movement.walk, 0);
});

test("export: heavy armor without enough Strength lowers the speed once", () => {
	const flag = {ignoreArmorSpeedReduction: true};
	const wear = (str, {equipped = true, ruleset = "2024", dwarf = false} = {}) => {
		const base = {str, dex: 10, con: 10, int: 10, wis: 10, cha: 10};
		const inventory = [{id: "m", ref: "chain mail|tst", qty: 1, equipped, attuned: false, notes: null}, {id: "s", ref: "shield|tst", qty: 1, equipped: true, attuned: false, notes: null}];
		const c = validateCharacter({...newCharacter({ruleset, name: "Mail"}), species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: null}], abilities: {method: "manual", base, rolled: null}, inventory});
		const own = dwarf ? {...idx, races: new Map([...idx.races].map(([k, r]) => [k, {...r, name: "Test Dwarf"}]))} : idx;
		const result = evaluate(c, own);
		const actor = JSON.parse(JSON.stringify(exportFoundryActor(c, result, own)));
		const {char} = importFoundryActor(actor, own);
		assert.equal(evaluate(char, own).sheet.speed.walk, result.sheet.speed.walk, "after the import");
		return {speed: result.sheet.speed.walk, foundry5: actor.system.attributes.movement.walk, foundry6: speedInFoundry6(actor), flags: actor.flags.dnd5e};
	};
	assert.deepEqual(wear(10), {speed: 20, foundry5: 20, foundry6: 20, flags: flag});
	assert.deepEqual(wear(13), {speed: 30, foundry5: 30, foundry6: 30, flags: undefined});
	assert.deepEqual(wear(10, {equipped: false}), {speed: 30, foundry5: 30, foundry6: 30, flags: undefined});
	// A dwarf of the 2014 rules has its full speed in heavy armor. Foundry does not know this without the flag.
	assert.deepEqual(wear(10, {ruleset: "2014", dwarf: true}), {speed: 30, foundry5: 30, foundry6: 30, flags: flag});
});

/** The speeds and the hit points that dnd5e computes from the file, with what exhaustion does in a world of the ruleset. */
function foundryBody (actor) {
	const {movement, hp, exhaustion} = actor.system.attributes;
	const modern = actor.flags[FOUNDRY_FLAG].ruleset === "2024";
	// The app rounds half a speed down. Foundry keeps it.
	const slow = feet => (modern ? Math.max(0, feet - 5 * exhaustion) : exhaustion >= 5 ? 0 : exhaustion >= 2 ? Math.floor(feet / 2) : feet);
	const max = !modern && exhaustion >= 4 ? Math.floor(hp.max / 2) : hp.max;
	return {speed: Object.fromEntries(Object.entries(movement).filter(([k]) => k !== "units").map(([k, feet]) => [k, slow(feet)])), max, value: Math.min(hp.value, max)};
}
/** The walking speed that version 6.1.1 of dnd5e makes of the file, with what heavy armor does there (`prepareMovement`). */
function speedInFoundry6 (actor) {
	const armor = actor.items.find(i => i.type === "equipment" && i.system.equipped && ["light", "medium", "heavy", "natural"].includes(i.system.type.value));
	const less = (armor?.system.strength ?? 0) > actor.system.abilities.str.value && !actor.flags.dnd5e?.ignoreArmorSpeedReduction ? 10 : 0;
	return Math.max(0, actor.system.attributes.movement.walk - less);
}
const raceSpeed = actor => actor.items.find(i => i.type === "race").system.movement.walk;

test("export: exhaustion counts once, for the speeds and the hit points of both rulesets", () => {
	for (const make of [fighter, barbarian]) {
		const rested = exportJson(make()).system.attributes;
		for (let exhaustion = 0; exhaustion <= 6; ++exhaustion) {
			const c = make({state: {exhaustion}});
			const actor = exportJson(c);
			const {speed, hp} = evaluate(c, idx).sheet;
			const label = `${c.ruleset} level ${exhaustion}`;
			assert.deepEqual(actor.system.attributes.movement, rested.movement, label);
			assert.equal(raceSpeed(actor), rested.movement.walk, label);
			assert.equal(actor.system.attributes.hp.max, rested.hp.max, label);
			const body = foundryBody(actor);
			assert.deepEqual([body.speed.walk, body.max, body.value], [speed.walk, hp.max, hp.max], label);
		}
	}
});

test("export: a condition that stops movement does not stay in the speeds, because the file has no conditions", () => {
	for (const [make, condition] of [[fighter, "grappled|xphb"], [fighter, "restrained|xphb"], [fighter, "paralyzed|xphb"], [barbarian, "stunned|phb"]]) {
		const c = make({state: {conditions: [condition]}});
		assert.equal(evaluate(c, idx).sheet.speed.walk, 0);
		const actor = exportJson(c);
		assert.deepEqual(actor.system.attributes.movement, exportJson(make()).system.attributes.movement);
		assert.ok(raceSpeed(actor) > 0);
	}
});

test("export: a custom modifier and an active effect of the player stay in the speeds", () => {
	const effects = [{id: "slow", name: "Slow", until: "long", changes: [{target: "speed", value: -10}]}];
	const plain = exportJson(fighter()).system.attributes.movement.walk;
	const state = {exhaustion: 1, conditions: ["grappled|xphb"]};
	assert.equal(exportJson(fighter({effects, state: {...state, activeEffects: ["slow"]}})).system.attributes.movement.walk, plain - 10);
	const none = exportJson(fighter({customModifiers: [modifier("speed", -99)], state}));
	assert.deepEqual([none.system.attributes.movement.walk, raceSpeed(none)], [0, 0]);
});

test("round trip: a character with exhaustion has the same hit points and the same exhaustion", () => {
	for (const make of [fighter, barbarian]) {
		const {max} = evaluate(make(), idx).sheet.hp;
		for (const exhaustion of [0, 1, 4, 5]) {
			for (const current of [null, 0, 7, max]) {
				const c = make({state: {exhaustion, hp: {current, temp: 3}}});
				const had = evaluate(c, idx).sheet;
				const {char, result} = importFoundryActor(exportJson(c), idx);
				assert.deepEqual(char.state.hp, {current: Math.min(current ?? had.hp.max, had.hp.max), temp: 3});
				assert.equal(char.state.exhaustion, exhaustion);
				assert.deepEqual([result.sheet.hp.max, result.sheet.speed], [had.hp.max, had.speed]);
			}
		}
	}
	// Foundry stores hit points above the lowered maximum too. The sheet has never more than its maximum.
	const actor = exportJson(barbarian({state: {exhaustion: 4}}));
	actor.system.attributes.hp.value = actor.system.attributes.hp.max;
	const {char, result} = importFoundryActor(actor, idx);
	assert.equal(char.state.hp.current, result.sheet.hp.max);
});

// -------------------------------------------------------------------------------------------------
// Initiative

/** The initiative that dnd5e 6.1.1 computes from the file: Dexterity, the bonus, and what exhaustion takes (2024 rules). */
function foundryInitiative (actor) {
	const {abilities, attributes} = actor.system;
	return Math.floor((abilities.dex.value - 10) / 2) + Number(attributes.init?.bonus ?? 0) - (actor.flags[FOUNDRY_FLAG].ruleset === "2024" ? 2 * attributes.exhaustion : 0);
}
/** A character without a class, so that nothing else changes the initiative. */
const bare = (value, {ruleset = "2024", dex = 14, exhaustion = 0} = {}) => {
	const c = newCharacter({ruleset, name: "Ini"});
	return validateCharacter({...c, abilities: {method: "manual", base: {str: 10, dex, con: 10, int: 10, wis: 10, cha: 10}}, customModifiers: value ? [modifier("initiative", value)] : [], state: {...c.state, exhaustion}});
};

test("export: the initiative of the sheet and of Foundry are the same", () => {
	const actor = exportJson(bare(5));
	assert.equal(evaluate(bare(5), idx).sheet.initiative, 7);
	assert.deepEqual(actor.system.attributes.init, {bonus: "5"});
	assert.equal(foundryInitiative(actor), 7);
	assert.deepEqual(exportJson(bare(-3)).system.attributes.init, {bonus: "-3"});
	// Foundry adds Dexterity by itself, so a character without a bonus has no field.
	for (const dex of [8, 10, 15]) assert.equal(Object.hasOwn(exportJson(bare(0, {dex})).system.attributes, "init"), false);
});

test("export: Foundry takes the exhaustion of the 2024 rules off by itself", () => {
	for (const ruleset of ["2024", "2014"]) {
		for (const value of [5, 0]) {
			const c = bare(value, {ruleset, exhaustion: 2});
			const actor = exportJson(c);
			assert.equal(actor.system.attributes.init?.bonus, value ? "5" : undefined);
			assert.equal(foundryInitiative(actor), evaluate(c, idx).sheet.initiative);
		}
	}
});

test("export: a feat with a bonus to the initiative is in the number, because its item has no active effect", () => {
	const c = fighter();
	const {sheet, features} = evaluate(c, idx);
	assert.ok(features.some(f => f.name === "Alert"));
	assert.equal(sheet.initiative, sheet.mod.dex + sheet.pb);
	const actor = exportJson(c);
	assert.deepEqual(actor.system.attributes.init, {bonus: String(sheet.pb)});
	assert.deepEqual(itemOf(actor, "Alert").effects, []);
	assert.equal(actor.flags.dnd5e, undefined);
	assert.equal(importFoundryActor(actor, idx).result.sheet.initiative, sheet.initiative);
});

test("round trip: the bonus to the initiative counts once, and a number in the file adds nothing", () => {
	const actor = exportJson(bare(5));
	const back = importFoundryActor(actor, idx);
	assert.equal(back.result.sheet.initiative, 7);
	assert.deepEqual(exportJson(back.char).system.attributes.init, {bonus: "5"});
	delete actor.flags[FOUNDRY_FLAG];
	for (const init of [{bonus: "5"}, {bonus: 5, value: 9}, {roll: {bonus: "1d4"}}, null, "x"]) {
		actor.system.attributes.init = init;
		assert.equal(importFoundryActor(actor, idx).result.sheet.initiative, 2);
	}
});

// -------------------------------------------------------------------------------------------------
// The points of classes

/** An index with one more class. It has a column for its points, and the features {name: level}. */
function withClass (name, ruleset, column, features, from = idx) {
	const copy = {...from, classes: new Map(from.classes), classFeatures: new Map(from.classFeatures)};
	const base = {...idx.classes.get("fighter|tst"), name, edition: ruleset === "2024" ? "one" : "classic", featProgression: [], itemMasteriesProgression: undefined};
	const uids = Object.entries(features).map(([feature, level]) => [`${feature}|${name}|TST|${level}`, {name: feature, source: "TST", className: name, classSource: "TST", level, entries: ["Test feature."]}]);
	for (const [uid, feature] of uids) copy.classFeatures.set(classFeatureId(parseClassFeatureRef(uid)), feature);
	copy.classes.set(`${name.toLowerCase()}|tst`, {...base, classTableGroups: [{colLabels: [column], rows: Array.from({length: 20}, (_, i) => [i ? i + 1 : 0])}], classFeatures: uids.map(([uid]) => uid)});
	return copy;
}
/** A level 5 character of these classes, with all points of `spent` spent. */
const pointed = (ruleset, classes, spent = {}, extra = {}) => {
	const c = newCharacter({ruleset, name: "Pat"});
	return validateCharacter({...c, levels: classes.flatMap(([name, n]) => Array.from({length: n}, () => ({class: `${name}|tst`, hp: null}))), ...extra, state: {...c.state, resourcesUsed: spent}});
};
const exported = (char, index) => JSON.parse(JSON.stringify(exportFoundryActor(char, evaluate(char, index), index)));
const usesOf = actor => Object.fromEntries(actor.items.filter(i => i.system.uses).map(i => [i.name, i.system.uses]));

const POINTS = [
	["Monk", "2014", "Ki Points", "Ki", "sr"], ["Monk", "2024", "Focus Points", "Monk's Focus", "sr"],
	["Sorcerer", "2014", "Sorcery Points", "Font of Magic", "lr"], ["Sorcerer", "2024", "Sorcery Points", "Font of Magic", "lr"],
];

test("round trip: the points of a monk and of a sorcerer are at the feature that has them in Foundry", () => {
	for (const [name, ruleset, column, feature, period] of POINTS) {
		const index = withClass(name, ruleset, column, {"Another Feature": 1, [feature]: 2});
		const id = `res:${name.toLowerCase()}|tst:${column.toLowerCase().replace(" ", "-")}`;
		const c = pointed(ruleset, [[name.toLowerCase(), 5]], {[id]: 2});
		const actor = exported(c, index);
		assert.deepEqual(usesOf(actor), {[feature]: {max: "5", spent: 2, recovery: [{period, type: "recoverAll"}]}}, `${name} ${ruleset}`);
		assert.deepEqual(importFoundryActor(actor, index).char.state.resourcesUsed, {[id]: 2});
		// The same for a file from another program.
		delete actor.flags[FOUNDRY_FLAG];
		assert.deepEqual(importFoundryActor(actor, index).char.state.resourcesUsed, {[id]: 2});
	}
});

test("round trip: two classes with a feature of one name have both features and both counters", () => {
	const index = withClass("Paladin", "2024", "Channel Divinity", {"Channel Divinity": 3}, withClass("Cleric", "2024", "Channel Divinity", {"Channel Divinity": 2}));
	const spent = {"res:cleric|tst:channel-divinity": 1, "res:paladin|tst:channel-divinity": 3};
	const actor = exported(pointed("2024", [["cleric", 5], ["paladin", 4]], spent), index);
	const both = actor.items.filter(i => i.name === "Channel Divinity");
	assert.deepEqual(both.map(i => [i.system.requirements, i.system.uses.max, i.system.uses.spent]), [["Cleric 2", "5", 1], ["Paladin 3", "4", 3]]);
	assert.equal(new Set(actor.items.map(i => i._id)).size, actor.items.length);
	assert.deepEqual(importFoundryActor(actor, index).char.state.resourcesUsed, spent);
	// The order of the items does not matter.
	assert.deepEqual(importFoundryActor({...actor, items: [...actor.items].reverse()}, index).char.state.resourcesUsed, spent);
	// A file of an older version has the feature once and without its class. The first counter takes it, as before.
	const old = {...actor, items: actor.items.filter(i => i !== both[1])};
	delete both[0].flags[FOUNDRY_FLAG].classKey;
	assert.deepEqual(importFoundryActor(old, index).char.state.resourcesUsed, {"res:cleric|tst:channel-divinity": 1});
});

test("export: without the feature, or for another class, the points have no item", () => {
	const none = withClass("Monk", "2024", "Focus Points", {"Another Feature": 2, Ki: 2});
	assert.deepEqual(usesOf(exported(pointed("2024", [["monk", 5]]), none)), {});
	// The first level has no points yet.
	const early = withClass("Monk", "2024", "Focus Points", {"Monk's Focus": 1});
	assert.deepEqual(usesOf(exported(pointed("2024", [["monk", 1]]), early)), {});
	// Another class with points of this name does not take the feature of the sorcerer.
	const caller = withClass("Caller", "2024", "Sorcery Points", {"Another Feature": 1});
	const both = withClass("Sorcerer", "2024", "Sorcery Points", {"Font of Magic": 2});
	const index = {...both, classes: new Map([...both.classes, ...caller.classes]), classFeatures: new Map([...both.classFeatures, ...caller.classFeatures])};
	assert.equal(usesOf(exported(pointed("2024", [["caller", 5], ["sorcerer", 3]]), index))["Font of Magic"].max, "3");
	// An own counter of the player with this name is not the points of the class.
	const own = pointed("2024", [["fighter", 5]], {}, {customResources: [{id: "a", name: "Sorcery Points", max: 4, recharge: "long"}]});
	const named = {...idx, classFeatures: new Map(idx.classFeatures)};
	const [key] = [...named.classFeatures.keys()].filter(k => k.startsWith("extra attack|fighter"));
	named.classFeatures.set(key, {...named.classFeatures.get(key), name: "Font of Magic"});
	assert.equal(usesOf(exported(own, named))["Font of Magic"], undefined);
});

// -------------------------------------------------------------------------------------------------
// Charges of items

/** Items with charges, for a copy of the index. */
const CHARGED = {
	"spark stick": {type: "WD", charges: 7, recharge: "dawn", rechargeAmount: "{@dice 1d6 + 1}", rarity: "uncommon"},
	"dusk rod": {type: "RD", charges: 4, recharge: "dusk", rechargeAmount: 3},
	"night ring": {type: "RG", charges: 3, recharge: "midnight", rechargeAmount: "1d3", reqAttune: true},
	"odd eye": {wondrous: true, charges: 2, recharge: "dawn"},
	"rest bell": {charges: 5, recharge: "restLong"},
	"last coin": {charges: 5},
	"spark blade": {type: "M", weapon: true, weaponCategory: "martial", charges: 6, recharge: "dawn", rechargeAmount: "1d6"},
	"deep sack": {wondrous: true, charges: 3, containerCapacity: {weight: [50]}},
	"dull stick": {type: "WD"},
};
const chargedIndex = () => ({...idx, items: new Map([...idx.items, ...Object.entries(CHARGED).map(([name, item]) => [`${name}|tst`, {name, source: "TST", weight: 1, ...item}])])});
/** A character with these items: [id, name, more of the entry]. `spent` has the spent charges of the ids. */
const carrier = (items, spent = {}) => {
	const c = newCharacter({ruleset: "2024", name: "Cara"});
	return validateCharacter({
		...c, inventory: items.map(([id, name, more]) => ({id, ref: `${name}|tst`, qty: 1, equipped: true, attuned: false, notes: null, ...more})),
		state: {...c.state, resourcesUsed: Object.fromEntries(Object.entries(spent).map(([id, n]) => [`item:${id}`, n]))},
	});
};
/** The spent charges of a character in the order of its inventory. */
const spentOf = char => char.inventory.map(e => char.state.resourcesUsed[`item:${e.id}`]);

test("export: an item has the maximum, the spent charges and the recovery of its charges", () => {
	const actor = exported(carrier(Object.keys(CHARGED).map(name => [name.slice(0, 5), name, {attuned: true}]), {spark: 0, "dusk ": 1, night: 3}), chargedIndex());
	const uses = usesOf(actor);
	assert.deepEqual(uses["dusk rod"], {max: "4", spent: 1, recovery: [{period: "dusk", type: "formula", formula: "3"}]});
	assert.deepEqual(uses["night ring"], {max: "3", spent: 3, recovery: [{period: "day", type: "formula", formula: "1d3"}]});
	assert.deepEqual(uses["odd eye"], {max: "2", spent: 0, recovery: [{period: "dawn", type: "recoverAll"}]});
	assert.deepEqual(uses["rest bell"], {max: "5", spent: 0, recovery: [{period: "lr", type: "recoverAll"}]});
	assert.deepEqual(uses["last coin"], {max: "5", spent: 0, recovery: []});
	assert.deepEqual(uses["spark blade"].recovery, [{period: "dawn", type: "formula", formula: "1d6"}]);
	const wand = usesOf(exported(carrier([["w", "spark stick"]], {w: 2}), chargedIndex()));
	assert.deepEqual(wand, {"spark stick": {max: "7", spent: 2, recovery: [{period: "dawn", type: "formula", formula: "1d6+1"}]}});
});

test("export: an item with charges has a type that has uses in Foundry", () => {
	const actor = exported(carrier(Object.keys(CHARGED).map((name, i) => [`i${i}`, name])), chargedIndex());
	assert.deepEqual(Object.fromEntries(actor.items.map(i => [i.name, `${i.type} ${i.system.type?.value ?? ""}`.trim()])), {
		"spark stick": "equipment wand", "dusk rod": "equipment rod", "night ring": "equipment ring", "odd eye": "equipment wondrous", "rest bell": "equipment trinket",
		"last coin": "equipment trinket", "spark blade": "weapon martialM", "deep sack": "container", "dull stick": "equipment wand",
		"Unarmed Strike": "weapon natural",
	});
});

test("export: an item without charges is as before", () => {
	const plain = exported(carrier([["a", "dull stick"], ["b", "cloak of testing"], ["c", "longsword"]]), chargedIndex());
	assert.deepEqual(usesOf(plain), {});
	assert.deepEqual(plain.items.map(i => i.type), ["equipment", "equipment", "weapon", "weapon"], "the last one is the unarmed strike");
	// An entry with no item left has no charges. Bad data gives none.
	assert.deepEqual(usesOf(exported(carrier([["a", "spark stick", {qty: 0}]]), chargedIndex())), {});
	for (const charges of ["many", 0, -1, 2.5, 1e9, null, {}, [7]]) {
		const index = chargedIndex();
		index.items.set("bad|tst", {name: "bad", source: "TST", charges, recharge: {a: 1}, rechargeAmount: [1]});
		assert.deepEqual(usesOf(exported(carrier([["a", "bad"]]), index)), {});
	}
});

test("round trip: each entry keeps its spent charges, also with the same name, in a bag, as a stack and not attuned", () => {
	const index = chargedIndex();
	const c = carrier([
		["w1", "spark stick"], ["w2", "spark stick"], ["w3", "spark stick", {container: "sack"}], ["sack", "deep sack"],
		["many", "last coin", {qty: 4}], ["ring", "night ring"], ["ring2", "night ring", {attuned: true}], ["named", "spark stick", {name: "Old Faithful"}],
	], {w1: 2, w2: 5, w3: 7, sack: 1, many: 3, ring: 2, ring2: 1, named: 4});
	const actor = exported(c, index);
	const {char, result} = importFoundryActor(actor, index);
	assert.deepEqual(spentOf(char), [2, 5, 7, 1, 3, 2, 1, 4]);
	assert.equal(char.inventory[2].container, char.inventory[3].id);
	// The ring that is not attuned has no counter on the sheet. Its charges wait for the attunement.
	assert.equal(evaluate(c, index).sheet.resources.filter(r => r.origin.name === "night ring").length, 1);
	assert.equal(result.sheet.resources.filter(r => r.origin.name === "night ring").length, 1);
	assert.deepEqual(exported(char, index).items.map(i => i.system.uses), actor.items.map(i => i.system.uses));
});

test("import: a file from another program gives the spent charges by name, within the charges of the data", () => {
	const index = chargedIndex();
	const actor = exported(carrier([["w1", "spark stick"], ["w2", "dull stick"]]), index);
	delete actor.flags;
	for (const it of actor.items) delete it.flags;
	const spent = (uses, edit = () => {}) => {
		const next = structuredClone(actor);
		for (const it of next.items) it.system.uses = uses;
		edit(next);
		return spentOf(importFoundryActor(next, index).char);
	};
	assert.deepEqual(spent({spent: 3, max: "@prof"}), [3, undefined]);
	assert.deepEqual(spent({spent: "3"}), [3, undefined]);
	assert.deepEqual(spent({spent: 1e30, max: 1e30}), [7, undefined]);
	for (const uses of [null, 5, "x", [], {}, {spent: null}, {spent: -3}, {spent: "many"}, {spent: {a: 1}}, {spent: [2]}, {spent: 0.5}, JSON.parse('{"__proto__": {"spent": 2}}')]) {
		assert.deepEqual(spent(uses), [undefined, undefined], JSON.stringify(uses));
	}
	// The own item of an unknown name has no charges.
	assert.deepEqual(spent({spent: 3}, next => { next.items[0].name = "Unknown Thing"; }), [undefined, undefined]);
	// The play state has a limit for the counters.
	const many = spent({spent: 1}, next => { next.items = Array.from({length: 450}, () => structuredClone(next.items[0])); });
	assert.equal(many.length, 450);
	assert.equal(many.filter(n => n === 1).length, 200);
});

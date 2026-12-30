// The rules of the Spells tab: casting times, where a granted spell comes from, which ability it uses,
// the level groups of the boxes and the spells that a character could prepare after a long rest.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {classFeatureId, parseClassFeatureRef} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {allowsSlots, castingTimes, grantUsage, itemSpellNumbers, parseAttachedSpells, prepareRule, sheetSpells, spellBoxes, preparableSpells} from "../../shared/engine/spell-list.js";
import {castChoices, defaultChoice} from "../../shared/engine/casting.js";
import {togglePrepared} from "../../shared/engine/decisions.js";
import {makeSourceFilter} from "../../shared/engine/sources.js";
import {newCharacter, newState} from "../../shared/character.js";
import en from "../../client/src/i18n/en.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const SCORES = {str: 10, dex: 10, con: 10, int: 14, wis: 16, cha: 12};
const levels = (cls, n) => Array.from({length: n}, () => ({class: cls, hp: null}));

function priest3 (extra = {}) {
	return {
		...newCharacter({ruleset: "2024", name: "Pri"}),
		abilities: {method: "manual", base: SCORES},
		levels: levels("priest|tst", 3),
		subclasses: {"priest|tst": "priest|tst|dawn|tst"},
		pools: {
			"spells:priest|tst:cantrips": ["kind word|tst"],
			"spells:priest|tst:prepared": ["mend wounds|tst", "smite ward|tst"],
		},
		...extra,
	};
}

function wizard3 (extra = {}) {
	return {
		...newCharacter({ruleset: "2024", name: "Wiz"}),
		abilities: {method: "manual", base: SCORES},
		levels: levels("wizard|tst", 3),
		pools: {
			"spells:wizard|tst:cantrips": ["spark|tst"],
			"spells:wizard|tst:book": ["bolt|tst", "blur test|tst", "veil|tst"],
			"spells:wizard|tst:prepared": ["blur test|tst"],
		},
		...extra,
	};
}

const WAND = {id: "wand", ref: "wand of test sparks|tst", qty: 1, equipped: true, attuned: true};
const RING = {id: "ring", ref: "ring of test veils|tst", qty: 1, equipped: true};
const LAMP = {id: "lamp", ref: "lamp of test light|tst", qty: 1, equipped: true};

const rowsOf = groups => groups.flatMap(g => g.rows);
const rowsFor = (groups, key) => rowsOf(groups).filter(r => r.key === key);
const marks = row => row.from && {name: row.from.name, type: row.from.type, usage: row.usage.map(u => u.id)};

test("casting times: the three action types, longer times, and two times of one spell", () => {
	const of = key => castingTimes(idx.spells.get(key)).map(c => [c.type, c.number]);
	assert.deepEqual(of("mend wounds|tst"), [["action", 1]]);
	assert.deepEqual(of("quick word|tst"), [["bonus", 1]]);
	assert.deepEqual(of("parry ward|tst"), [["reaction", 1]]);
	assert.deepEqual(of("short rite|tst"), [["minute", 1]]);
	assert.deepEqual(of("long prayer|tst"), [["minute", 10]]);
	assert.deepEqual(of("great rite|tst"), [["hour", 1]]);
	assert.deepEqual(of("grow test|tst"), [["action", 1], ["hour", 8]]);
});

test("casting times from untrusted data: no time, an unknown unit and a very long list", () => {
	assert.deepEqual(castingTimes({}), []);
	assert.deepEqual(castingTimes({time: "soon"}), []);
	assert.deepEqual(castingTimes({time: [null, {}, {number: "x", unit: 5}]}), []);
	assert.deepEqual(castingTimes({time: [{number: 2, unit: "action"}]}), [{type: "other", number: 2, unit: "action"}]);
	assert.deepEqual(castingTimes({time: [{unit: "moon phase of a very long name"}]}), [{type: "other", number: 1, unit: "moon phase of a very"}]);
	assert.equal(castingTimes({time: Array(9).fill({number: 1, unit: "action"})}).length, 3);
});

test("usage notes of a granted spell", () => {
	const of = (kind, uses) => grantUsage({kind, uses});
	assert.deepEqual(of("prepared", null), {id: "always"});
	assert.deepEqual(of("prepared", {ritual: true}), {id: "always"});
	assert.deepEqual(of("known", null), {id: "known"});
	assert.deepEqual(of("innate", null), {id: "innate"});
	assert.deepEqual(of("innate", {will: true}), {id: "will"});
	assert.deepEqual(of("innate", {ritual: true}), {id: "ritual"});
	assert.deepEqual(of("known", {ritual: true}), {id: "ritual"});
	assert.deepEqual(of("innate", {per: "daily", count: 1}), {id: "longRest", count: 1});
	assert.deepEqual(of("innate", {per: "rest", count: 2}), {id: "shortRest", count: 2});
	assert.deepEqual(of("innate", {per: "resource", count: 3, resourceName: "Test Points"}), {id: "resource", count: 3, resource: "Test Points"});
	assert.deepEqual(of("innate", {per: "resource", count: 3, resourceName: null}), {id: "resource", count: 3, resource: null});
	assert.deepEqual(of("innate", {per: "weekly", count: 1}), {id: "per", count: 1, per: "weekly"});
});

test("the spells of an item: every form of the data, with uses and an optional ability", () => {
	const of = key => parseAttachedSpells(idx.items.get(key).attachedSpells);
	assert.deepEqual(of("wand of test sparks|tst"), {ability: null, spells: [
		{uid: "spark|tst", usage: {id: "charge", count: 1}, castLevel: null},
		{uid: "fireflies|tst", usage: {id: "charge", count: 3}, castLevel: 5},
	]});
	assert.deepEqual(of("ring of test veils|tst"), {ability: "cha", spells: [
		{uid: "holy flicker|tst", usage: {id: "will"}, castLevel: null},
		{uid: "veil|tst", usage: {id: "day", count: 1}, castLevel: null, limit: {count: 1, recharge: "day", group: null}},
	]});
	assert.deepEqual(of("lamp of test light|tst"), {ability: null, spells: [{uid: "glimmer|tst", usage: {id: "item"}, castLevel: null}]});
	// 0 charges cost nothing, and an amount that is no number counts as 1.
	assert.deepEqual(parseAttachedSpells({charges: {0: ["a"], 1: ["b"], x: ["c"]}}).spells.map(s => [s.uid, s.usage]), [["a", {id: "will"}], ["b", {id: "charge", count: 1}], ["c", {id: "charge", count: 1}]]);
	assert.deepEqual(parseAttachedSpells({rest: {"2e": ["a"]}, limited: {"6": ["b|x#c"]}, other: ["c"]}).spells.map(s => [s.uid, s.usage.id, s.usage.count ?? null]),
		[["a", "shortRest", 2], ["b|x", "uses", 6], ["c", "item", null]]);
});

test("the spells of an item from untrusted data", () => {
	assert.deepEqual(parseAttachedSpells(null), {ability: null, spells: []});
	assert.deepEqual(parseAttachedSpells("fire"), {ability: null, spells: []});
	assert.deepEqual(parseAttachedSpells({ability: "luck", will: "x", daily: ["y"], charges: {"x": [3, null, ""]}}), {ability: null, spells: [{uid: "y", usage: {id: "item"}, castLevel: null}]});
	assert.equal(parseAttachedSpells(Array.from({length: 500}, (_, i) => `s${i}`)).spells.length, 100);
});

test("a subclass spell without an ability in the data uses the ability of the class", () => {
	const sc = evaluate(priest3(), idx).sheet.spellcasting;
	const veil = sc.other.find(g => g.key === "veil|tst");
	assert.equal(veil.ability, "wis");
	assert.equal(veil.dc, 8 + 2 + 3);
	assert.equal(veil.attack, 2 + 3);
});

test("a granted spell with an unknown ability gets no numbers", () => {
	const c = wizard3();
	const idxCopy = {...idx, feats: new Map(idx.feats)};
	idxCopy.feats.set("hedge trick|tst", {name: "Hedge Trick", source: "TST", category: "O", additionalSpells: [{known: {_: ["glimmer|tst#c"]}}]});
	c.species = {key: "testling|tst"};
	c.choices = {"species:feat:0": "hedge trick|tst"};
	const r = evaluate(c, idxCopy);
	const glimmer = r.sheet.spellcasting.other.find(g => g.key === "glimmer|tst");
	assert.deepEqual([glimmer.ability, glimmer.dc, glimmer.attack], [null, null, null]);
	assert.deepEqual([glimmer.origin.type, glimmer.origin.name], ["feat", "Hedge Trick"]);
});

test("the custom modifiers for spells also count for granted spells", () => {
	const c = priest3({customModifiers: [{id: "m1", target: "spellDc", value: 1, label: "DC"}, {id: "m2", target: "spellAttack", value: 2, label: "Atk"}]});
	const sc = evaluate(c, idx).sheet.spellcasting;
	const veil = sc.other.find(g => g.key === "veil|tst");
	assert.deepEqual([veil.dc, veil.attack], [sc.classes[0].dc, sc.classes[0].attack]);
});

test("the items that a character uses give their spells, with the item as the origin", () => {
	const sc = evaluate(wizard3({inventory: [WAND, RING, LAMP]}), idx).sheet.spellcasting;
	assert.deepEqual(sc.itemSpells.map(g => [g.key, g.origin.type, g.origin.name]), [
		["spark|tst", "item", "Wand of Test Sparks"],
		["fireflies|tst", "item", "Wand of Test Sparks"],
		["holy flicker|tst", "item", "Ring of Test Veils"],
		["veil|tst", "item", "Ring of Test Veils"],
		["glimmer|tst", "item", "Lamp of Test Light"],
	]);
	// The wand names no ability, so it gets no numbers. The ring names Charisma.
	const spark = sc.itemSpells.find(g => g.key === "spark|tst");
	assert.deepEqual([spark.ability, spark.dc, spark.attack], [null, null, null]);
	const flicker = sc.itemSpells.find(g => g.key === "holy flicker|tst");
	assert.deepEqual([flicker.ability, flicker.dc], ["cha", 8 + 2 + 1]);
	assert.equal(sc.itemSpells.find(g => g.key === "fireflies|tst").castLevel, 5);
});

test("an item that is not attuned or not equipped gives no spells", () => {
	const sc = evaluate(wizard3({inventory: [{...WAND, attuned: false}, {...RING, equipped: false}]}), idx).sheet.spellcasting;
	assert.deepEqual(sc.itemSpells, []);
});

test("a spell that a class without spellcasting gets from its subclass does not get lost", () => {
	const c = {
		...newCharacter({ruleset: "2024", name: "Blade"}),
		abilities: {method: "manual", base: SCORES},
		levels: levels("fighter|tst", 3),
		subclasses: {"fighter|tst": "fighter|tst|spellblade|tst"},
		choices: {"sub:spellblade:spells:known:3:0": ["bolt|tst"]},
	};
	const sc = evaluate(c, idx).sheet.spellcasting;
	assert.equal(sc.classes.length, 0);
	assert.deepEqual(sc.other.map(g => [g.key, g.kind, g.origin.name, g.ability]), [["bolt|tst", "known", "Spellblade", "int"]]);
});

test("two origins of one spell both stay", () => {
	const idxCopy = {...idx, feats: new Map(idx.feats)};
	idxCopy.feats.set("hedge trick|tst", {name: "Hedge Trick", source: "TST", category: "O", additionalSpells: [{known: {_: ["glimmer|tst#c"]}}]});
	const c = wizard3({species: {key: "testling|tst"}, choices: {"species:feat:0": "hedge trick|tst"}, inventory: [LAMP]});
	idxCopy.races = new Map(idx.races);
	idxCopy.races.set("testling|tst", {...idx.races.get("testling|tst"), additionalSpells: [{known: {_: ["glimmer|tst#c"]}, ability: "cha"}]});
	const {boxes} = spellBoxes(evaluate(c, idxCopy), idxCopy);
	assert.deepEqual(rowsFor(boxes[0].groups, "glimmer|tst").map(r => r.from.name).sort(), ["Hedge Trick", "Lamp of Test Light", "Testling"]);
});

test("one caster class: every granted spell goes into the level groups of its box", () => {
	const result = evaluate(priest3({inventory: [WAND]}), idx);
	const {boxes, other} = spellBoxes(result, idx);
	assert.equal(other, null);
	assert.equal(boxes.length, 1);
	assert.deepEqual(boxes[0].groups.map(g => g.level), [0, 1, 2, 3]);
	// Spells of the player first, then the granted ones by name.
	assert.deepEqual(boxes[0].groups[1].rows.map(r => r.key), ["mend wounds|tst", "bolt|tst", "parry ward|tst", "veil|tst"]);
	const [mend] = rowsFor(boxes[0].groups, "mend wounds|tst");
	assert.equal(mend.from, null);
	assert.deepEqual(marks(rowsFor(boxes[0].groups, "bolt|tst")[0]), {name: "Dawn", type: "subclass", usage: ["always"]});
	assert.deepEqual(marks(rowsFor(boxes[0].groups, "veil|tst")[0]), {name: "Dawn", type: "subclass", usage: ["longRest"]});
	assert.deepEqual(marks(rowsFor(boxes[0].groups, "parry ward|tst")[0]), {name: "Dawn", type: "subclass", usage: ["will"]});
	assert.deepEqual(marks(rowsFor(boxes[0].groups, "holy flicker|tst")[0]), {name: "Dawn", type: "subclass", usage: ["always"]});
	assert.deepEqual(marks(rowsFor(boxes[0].groups, "fireflies|tst")[0]), {name: "Wand of Test Sparks", type: "item", usage: ["charge"]});
	assert.equal(rowsFor(boxes[0].groups, "fireflies|tst")[0].castLevel, 5);
	// Every row has a key of its own for the list.
	const ids = rowsOf(boxes[0].groups).map(r => r.id);
	assert.equal(new Set(ids).size, ids.length);
});

test("one origin with two usages for one spell makes one row", () => {
	const idxCopy = {...idx, races: new Map(idx.races)};
	idxCopy.races.set("testling|tst", {...idx.races.get("testling|tst"), additionalSpells: [{ability: "wis", prepared: {_: ["veil|tst"]}, innate: {_: {daily: {"1": ["veil|tst"]}}}}]});
	const {boxes} = spellBoxes(evaluate(wizard3({species: {key: "testling|tst"}}), idxCopy), idxCopy);
	const rows = rowsFor(boxes[0].groups, "veil|tst");
	assert.equal(rows.length, 1);
	assert.deepEqual(marks(rows[0]), {name: "Testling", type: "species", usage: ["always", "longRest"]});
});

/** The spells of a species with these `additionalSpells`: the rows of the sheet and the counters. */
function speciesSpells (block, {ruleset = "2024", char = wizard3} = {}) {
	const races = new Map(idx.races).set("testling|tst", {...idx.races.get("testling|tst"), additionalSpells: [{ability: "wis", ...block}]});
	const copy = {...idx, races};
	const result = evaluate(char({ruleset, species: {key: "testling|tst"}}), copy);
	const {boxes, other} = spellBoxes(result, copy);
	const rows = rowsOf([...boxes.flatMap(b => b.groups), ...(other?.groups || [])]).filter(r => r.from?.type === "species");
	return {result, usage: Object.fromEntries(rows.map(r => [r.key, r.usage.map(u => u.id)])), counters: result.sheet.resources.map(r => r.name)};
}

test("a prepared spell with free uses inside the prepared list stays prepared and has a counter", () => {
	for (const ruleset of ["2014", "2024"]) {
		const {usage, counters} = speciesSpells({prepared: {_: {daily: {"1e": ["veil|tst", "bolt|tst"]}}, 3: {rest: {1: ["mend wounds|tst"]}}, 9: {daily: {1: ["burst|tst"]}}}}, {ruleset});
		assert.deepEqual(usage, {"veil|tst": ["always", "longRest"], "bolt|tst": ["always", "longRest"], "mend wounds|tst": ["always", "shortRest"]});
		assert.deepEqual(counters.filter(n => /Veil|Bolt|Mend/.test(n)).length, 3);
	}
});

test("a character without a spellcasting class gets the free uses of a prepared list too", () => {
	const fighter = extra => ({...newCharacter({ruleset: "2024"}), abilities: {base: SCORES}, levels: levels("fighter|tst", 1), ...extra});
	assert.deepEqual(speciesSpells({prepared: {_: {daily: {1: ["veil|tst"]}}}}, {char: fighter}).usage, {"veil|tst": ["always", "longRest"]});
});

test("a known spell with free uses has these uses, and a spell at will in a prepared list is at will", () => {
	assert.deepEqual(speciesSpells({known: {1: {rest: {1: ["veil|tst"]}}}}).usage, {"veil|tst": ["shortRest"]});
	assert.deepEqual(speciesSpells({prepared: {_: {will: ["veil|tst"]}}}).usage, {"veil|tst": ["always", "will"]});
});

test("the choice of a prepared spell with a free use is one Decision", () => {
	const {result} = speciesSpells({prepared: {_: {daily: {1: [{choose: "level=1", count: 1}]}}}});
	assert.equal(result.choices.filter(c => c.kind === "spell" && c.origin?.type === "species").length, 1);
});

test("a granted spell shows its own numbers only when they differ from the numbers of the box", () => {
	const result = evaluate(priest3({inventory: [RING, WAND]}), idx);
	const {boxes} = spellBoxes(result, idx);
	const own = rowsFor(boxes[0].groups, "holy flicker|tst");
	const fromDawn = own.find(r => r.from.name === "Dawn");
	const fromRing = own.find(r => r.from.name === "Ring of Test Veils");
	assert.deepEqual([fromDawn.ability, fromDawn.differs], ["wis", false]);
	assert.deepEqual([fromRing.ability, fromRing.differs, fromRing.dc], ["cha", true, 11]);
	const [spark] = rowsFor(boxes[0].groups, "spark|tst");
	assert.deepEqual([spark.ability, spark.dc, spark.attack], [null, null, null]);
});

test("two caster classes: one box for the other spells, grouped by level", () => {
	const c = priest3({inventory: [WAND]});
	c.levels = [...c.levels, ...levels("wizard|tst", 1)];
	c.abilities.base = {...SCORES, int: 14, wis: 16};
	const {boxes, other} = spellBoxes(evaluate(c, idx), idx);
	assert.equal(boxes.length, 2);
	assert.deepEqual(other.groups.map(g => g.level), [0, 1, 3]);
	assert.deepEqual(other.groups[1].rows.map(r => r.key), ["parry ward|tst", "veil|tst"]);
	// Without a head with numbers, every spell with a known ability shows its own numbers.
	assert.ok(rowsOf(other.groups).every(r => r.from && r.differs === Boolean(r.ability)));
	assert.ok(rowsOf(other.groups).some(r => r.differs) && rowsOf(other.groups).some(r => !r.differs));
	// The spells that are always prepared stay in the box of their class, in their level groups.
	const priestBox = boxes.find(b => b.block.classKey === "priest|tst");
	assert.deepEqual(marks(rowsFor(priestBox.groups, "burst|tst")[0]), {name: "Dawn", type: "subclass", usage: ["always"]});
	assert.ok(rowsOf(boxes.find(b => b.block.classKey === "wizard|tst").groups).every(r => !r.from));
});

test("no caster class: the granted spells have a box of their own", () => {
	const c = {...newCharacter({ruleset: "2024"}), abilities: {base: SCORES}, levels: levels("fighter|tst", 1), inventory: [LAMP]};
	const {boxes, other} = spellBoxes(evaluate(c, idx), idx);
	assert.equal(boxes.length, 0);
	assert.deepEqual(other.groups.map(g => [g.level, g.rows.map(r => r.key)]), [[0, ["glimmer|tst"]]]);
	assert.deepEqual(spellBoxes(evaluate({...c, inventory: []}, idx), idx), {boxes: [], other: null});
});

// -------------------------------------------------------------------------------------------------
// Spells to prepare after a long rest

const prepares = (extra = {}) => ({preparedSpellsProgression: [4], preparedSpellsChange: "restLong", ...extra});
const text = t => [{name: "Spellcasting", entries: ["Intro.", {type: "list", items: [t]}]}];

test("which classes change their prepared spells on a long rest", () => {
	assert.equal(prepareRule(prepares(), []), "all");
	assert.equal(prepareRule(prepares({preparedSpellsChange: "level"}), []), null);
	assert.equal(prepareRule({spellsKnownProgression: [2]}, []), null);
	// The 2014 wizard has no field for the change. It prepares from a spellbook.
	assert.equal(prepareRule({preparedSpells: "<$level$> + <$int_mod$>", spellsKnownProgressionFixed: [6]}, []), "all");
	assert.equal(prepareRule({preparedSpells: "<$level$> + <$int_mod$>"}, []), null);
	// A field that says "level" wins over a spellbook.
	assert.equal(prepareRule(prepares({preparedSpellsChange: "level", spellsKnownProgressionFixed: [6]}), []), null);
});

test("a class that replaces only one spell per long rest says so in the text of a feature", () => {
	assert.equal(prepareRule(prepares(), text("After a {@variantrule Long Rest|XPHB} you may replace one spell on your list by a Test spell.")), "one");
	assert.equal(prepareRule(prepares(), text("A Long Rest lets you replace one cantrip. The same Long Rest lets you prepare all spells anew.")), "all");
});

test("a priest could prepare the whole class list up to the highest level it can prepare", () => {
	const result = evaluate(priest3(), idx);
	const book = preparableSpells(result, idx, "priest|tst");
	assert.deepEqual([book.rule, book.maxLevel, book.limit, book.count, book.fromBook], ["all", 2, 6, 2, false]);
	const keys = book.rows.map(r => r.key);
	assert.ok(keys.includes("quick word|tst") && keys.includes("great rite|tst"));
	assert.ok(!keys.includes("high rite|tst"), "level 3 is too high");
	assert.ok(!keys.includes("kind word|tst") && !keys.includes("holy flicker|tst"), "a cantrip is not prepared");
	assert.ok(!keys.includes("blur test|tst"), "another class list");
	const row = key => book.rows.find(r => r.key === key);
	assert.deepEqual([row("mend wounds|tst").prepared, row("mend wounds|tst").always], [true, null]);
	assert.deepEqual([row("quick word|tst").prepared, row("quick word|tst").always], [false, null]);
	// The always prepared spells of the subclass are on the list, also when the class list does not have them.
	assert.deepEqual([row("bolt|tst").prepared, row("bolt|tst").always], [false, "Dawn"]);
	assert.deepEqual([row("burst|tst").always, row("burst|tst").level], ["Dawn", 2]);
});

test("a wizard could prepare the spells of the spellbook", () => {
	const book = preparableSpells(evaluate(wizard3(), idx), idx, "wizard|tst");
	assert.deepEqual([book.rule, book.fromBook], ["all", true]);
	assert.deepEqual(book.rows.map(r => [r.key, r.prepared]).sort(), [["blur test|tst", true], ["bolt|tst", false], ["veil|tst", false]]);
});

test("the spells to prepare follow the allowed sources", () => {
	const policy = {mode: "blacklist", list: ["TST"]};
	const allow = makeSourceFilter(policy);
	assert.equal(allow("TST"), false);
	const result = evaluate(priest3(), idx, {sourcePolicy: policy});
	const book = preparableSpells(result, idx, "priest|tst");
	assert.ok(!book || book.rows.every(r => r.always), "no spell of a source that is not allowed");
});

test("a class that cannot change its spells on a long rest has no such list", () => {
	const idxCopy = {...idx, classes: new Map(idx.classes)};
	idxCopy.classes.set("priest|tst", {...idx.classes.get("priest|tst"), preparedSpellsChange: "level"});
	const result = evaluate(priest3(), idxCopy);
	assert.equal(result.sheet.spellcasting.classes[0].prepareChange, null);
	assert.equal(preparableSpells(result, idxCopy, "priest|tst"), null);
	assert.equal(preparableSpells(evaluate(priest3(), idx), idx, "wizard|tst"), null, "a class that the character does not have");
});

test("every casting time, usage note and origin type has its text", () => {
	// The tab builds these keys from ids, so the test of the literal keys does not see them.
	const times = ["action", "bonus", "reaction", "round", "minute", "hour", "day", "other", "or"].map(id => `sheet.time.${id}`);
	const uses = ["always", "known", "innate", "will", "ritual", "longRest", "shortRest", "slots", "day", "charge", "charges", "uses", "resource", "points", "per", "item"].map(id => `sheet.use.${id}`);
	const origins = ["class", "subclass", "species", "background", "feat", "optionalfeature", "item"].map(id => `sheet.fromType.${id}`);
	assert.deepEqual([...times, ...uses, ...origins].filter(key => !en[key]), []);
});

test("\"inherit\" on a subclass that casts for a class without spellcasting takes the ability of the subclass", () => {
	const idxCopy = {...idx, subclasses: new Map(idx.subclasses)};
	const blade = idx.subclasses.get("fighter|tst|spellblade|tst");
	idxCopy.subclasses.set("fighter|tst|spellblade|tst", {...blade, casterProgression: "1/3", spellcastingAbility: "int", cantripProgression: Array(20).fill(2), preparedSpellsProgression: Array(20).fill(3), additionalSpells: [{ability: "inherit", innate: {3: {daily: {"1": ["veil|tst"]}}}}]});
	const c = {...newCharacter({ruleset: "2024"}), abilities: {base: SCORES}, levels: levels("fighter|tst", 3), subclasses: {"fighter|tst": "fighter|tst|spellblade|tst"}};
	const sc = evaluate(c, idxCopy).sheet.spellcasting;
	assert.deepEqual(sc.other.map(g => [g.key, g.ability]), [["veil|tst", "int"]]);
});

test("togglePrepared changes the choice of the builder, within the limit", () => {
	const POOL = "spells:priest|tst:prepared";
	const char = priest3();
	const book = preparableSpells(evaluate(char, idx), idx, "priest|tst");
	const on = togglePrepared(char, idx, book, "quick word|tst");
	assert.deepEqual(on.char.pools, {...char.pools, [POOL]: ["mend wounds|tst", "smite ward|tst", "quick word|tst"]});
	assert.equal(preparableSpells(on.result, idx, "priest|tst").count, 3, "the result belongs to the new document");
	assert.deepEqual(togglePrepared(char, idx, book, "mend wounds|tst").char.pools[POOL], ["smite ward|tst"]);
	assert.equal(togglePrepared(char, idx, book, "bolt|tst"), null, "always prepared");
	assert.equal(togglePrepared(char, idx, book, "blur test|tst"), null, "not on the list");
	assert.equal(togglePrepared(char, idx, {...book, limit: 2}, "quick word|tst"), null, "over the limit");
	assert.deepEqual(char, priest3(), "the input document is not changed");
});

test("an always prepared spell takes no place, and counts again without the grant", () => {
	const subclasses = new Map(idx.subclasses);
	const dawn = idx.subclasses.get("priest|tst|dawn|tst");
	subclasses.set("priest|tst|dawn|tst", {...dawn, additionalSpells: [{prepared: {3: ["long prayer|tst"]}}]});
	const data = {...idx, subclasses};
	const char = priest3({pools: {"spells:priest|tst:prepared": ["long prayer|tst", "mend wounds|tst"]}});
	const result = evaluate(char, data);
	const book = preparableSpells(result, data, "priest|tst");
	assert.deepEqual([book.count, book.limit], [1, 6]);
	assert.equal(result.pools.find(p => p.id === book.poolId).value.length, 1, "the builder counts the same");
	const row = book.rows.find(r => r.key === "long prayer|tst");
	assert.deepEqual([row.prepared, row.always], [false, "Dawn"]);
	assert.equal(rowsFor(spellBoxes(result, data).boxes[0].groups, "long prayer|tst").length, 1);
	// The old Answer is still stored, so the spell counts again without the subclass.
	const without = {...char, subclasses: {}};
	assert.equal(preparableSpells(evaluate(without, data), data, "priest|tst").count, 2);

	// A species that keeps a spell of the class list prepared.
	const races = new Map(idx.races);
	races.set("testling|tst", {...idx.races.get("testling|tst"), additionalSpells: [{prepared: {_: ["mend wounds|tst"]}}]});
	const species = {...idx, races};
	const own = preparableSpells(evaluate(priest3({species: {key: "testling|tst"}}), species), species, "priest|tst");
	assert.deepEqual([own.count, own.rows.find(r => r.key === "mend wounds|tst").always], [1, "Testling"]);

	// A grant of another class is a spell of that class only, so the wizard still prepares its own.
	const classes = priest3({
		levels: [...levels("priest|tst", 3), ...levels("wizard|tst", 3)],
		pools: {"spells:wizard|tst:book": ["bolt|tst"], "spells:wizard|tst:prepared": ["bolt|tst"]},
	});
	const wizard = preparableSpells(evaluate(classes, idx), idx, "wizard|tst");
	assert.deepEqual([wizard.count, wizard.rows.find(r => r.key === "bolt|tst").always], [1, null]);
});

test("a granted spell that the named book does not have is the successor, or the spell with that name", () => {
	const species = (uid, kind = "known", more = []) => {
		const races = new Map(idx.races);
		const list = kind === "innate" ? {innate: {_: {daily: {1: [uid]}}}} : {[kind]: {_: [uid]}};
		races.set("testling|tst", {...idx.races.get("testling|tst"), additionalSpells: [list]});
		return {...idx, races, spells: new Map([...idx.spells, ...more])};
	};
	const keys = (data, ruleset = "2024") => evaluate({...wizard3({species: {key: "testling|tst"}}), ruleset, levels: levels("fighter|tst", 1), pools: {}}, data).sheet.spellcasting.other.map(g => g.key).filter(key => data.spells.has(key));
	assert.deepEqual(keys(species("veil")), ["veil|tst"], "the same name");
	assert.deepEqual(keys(species("veil|tst")), ["veil|tst"]);
	assert.deepEqual(keys(species("veil|nope")), ["veil|tst"], "homebrew can name the wrong book");
	const twin = ["veil|two", {...idx.spells.get("veil|tst"), source: "TWO"}];
	assert.deepEqual(keys(species("veil|two", "known", [twin])), ["veil|two"], "the named book comes first");
	const old = ["old veil|phb", {...idx.spells.get("veil|tst"), name: "Old Veil", source: "PHB", reprintedAs: ["Bolt|TST"]}];
	assert.deepEqual(keys(species("old veil", "known", [old])), ["bolt|tst"], "the successor");
	assert.deepEqual(keys(species("old veil", "known", [old]), "2014"), ["old veil|phb"], "2014 has the spell itself");
	// The counter of a limited spell follows the spell.
	const counters = evaluate({...wizard3({species: {key: "testling|tst"}}), levels: levels("fighter|tst", 1), pools: {}}, species("old veil", "innate", [old])).sheet.resources;
	assert.deepEqual(counters.filter(r => r.origin.spell === "bolt|tst").map(r => [r.name, r.max]), [["Bolt", 1]]);
});

test("the spells for paper: each spell once, with what gives it", () => {
	const paper = char => sheetSpells(evaluate(char, idx), idx).map(s => [s.block?.className || null, s.ready.map(r => [r.key, ...r.from].join(" ")), s.book.map(r => r.key)]);
	// The ring gives "Veil", which is in the spellbook too.
	const wizard = paper(wizard3({inventory: [RING]}));
	assert.deepEqual(wizard[0], ["Wizard", ["spark|tst", "blur test|tst"], ["bolt|tst"]]);
	assert.deepEqual(wizard[1], [null, ["holy flicker|tst Ring of Test Veils", "veil|tst Ring of Test Veils"], []]);
	const fighter = paper({...wizard3({inventory: [LAMP]}), levels: levels("fighter|tst", 1), pools: {}});
	assert.equal(fighter.length, 1, "no caster class, but a spell part");
	assert.equal(fighter[0][0], null);
	assert.match(fighter[0][1][0], /Lamp of Test Light$/);
	const priest = paper(priest3());
	assert.ok(priest[0][1].some(r => r.endsWith(" Dawn")), "the spells of the subclass name it");
	const all = priest.flatMap(s => [...s[1].map(r => r.split("|")[0]), ...s[2]]);
	assert.equal(new Set(all).size, all.length);
	assert.deepEqual(paper({...newCharacter({ruleset: "2024"}), levels: levels("fighter|tst", 1)}), []);
});

test("a spell of an item or a species does not hide the ritual of the spellbook", () => {
	const spells = new Map(idx.spells);
	spells.set("veil|tst", {...idx.spells.get("veil|tst"), meta: {ritual: true}});
	const classes = new Map(idx.classes);
	const classFeatures = new Map(idx.classFeatures);
	classes.set("wizard|tst", {...idx.classes.get("wizard|tst"), classFeatures: ["Ritual Adept|Wizard|TST|1", "Ritual Casting|Wizard|TST|1"]});
	for (const name of ["Ritual Adept", "Ritual Casting"]) classFeatures.set(classFeatureId(parseClassFeatureRef(`${name}|Wizard|TST|1`)), {name, source: "TST", className: "Wizard", classSource: "TST", level: 1, entries: ["Rituals from the spellbook."]});
	const races = new Map(idx.races);
	races.set("testling|tst", {...idx.races.get("testling|tst"), additionalSpells: [{innate: {_: {daily: {1: ["veil|tst"]}}}}]});
	const data = {...idx, spells, classes, classFeatures, races};
	const veils = (char, ruleset = "2024") => rowsFor(spellBoxes({...evaluate(char, data), ruleset}, data).boxes[0].groups, "veil|tst").map(r => r.from?.type || "chosen").sort();
	assert.deepEqual(veils(wizard3()), ["spellbook"]);
	assert.deepEqual(veils(wizard3({inventory: [RING]})), ["item", "spellbook"]);
	const prepared = {"spells:wizard|tst:book": ["veil|tst"], "spells:wizard|tst:prepared": ["veil|tst"]};
	assert.deepEqual(veils(wizard3({inventory: [RING], pools: prepared})), ["chosen", "item"]);
	// 2024 casts a spell of a species as a ritual, 2014 does not.
	const species = {species: {key: "testling|tst"}};
	assert.deepEqual(veils(wizard3(species)), ["species"]);
	assert.deepEqual(veils(wizard3(species), "2014"), ["species", "spellbook"]);
});

test("a wizard with Ritual Adept can cast the unprepared rituals of the spellbook as rituals", () => {
	const idxCopy = {...idx, classes: new Map(idx.classes), classFeatures: new Map(idx.classFeatures)};
	idxCopy.classes.set("wizard|tst", {...idx.classes.get("wizard|tst"), classFeatures: [...idx.classes.get("wizard|tst").classFeatures, "Ritual Adept|Wizard|TST|1"]});
	idxCopy.classFeatures.set(classFeatureId(parseClassFeatureRef("Ritual Adept|Wizard|TST|1")), {name: "Ritual Adept", source: "TST", className: "Wizard", classSource: "TST", level: 1, entries: ["Rituals from the book."]});
	const c = wizard3({pools: {"spells:wizard|tst:book": ["bolt|tst", "practice spell a|tst"], "spells:wizard|tst:prepared": ["bolt|tst"]}});
	const {boxes} = spellBoxes(evaluate(c, idxCopy), idxCopy);
	assert.deepEqual(marks(rowsFor(boxes[0].groups, "practice spell a|tst")[0]), {name: "", type: "spellbook", usage: ["ritual"]});
	// Without the feature, an unprepared spell of the book has no row.
	assert.equal(rowsFor(spellBoxes(evaluate(c, idx), idx).boxes[0].groups, "practice spell a|tst").length, 0);
});

test("the text of an origin says whether its spells also work with spell slots", () => {
	const says = text => allowsSlots([{type: "entries", name: "Gift", entries: [text]}]);
	assert.equal(says("The Test spell also works using any spell slots you have that fit."), true);
	assert.equal(says("You can also cast these spells using {@variantrule spell slots|TST} you have."), true);
	assert.equal(says("Or use any spell slots you have for it."), true);
	assert.equal(says("If you have spell slots, a test says you can cast Spark with them."), true);
	assert.equal(says("One free cast without a spell slot, then wait for a long rest."), false);
	assert.equal(says("You can cast it once using a test spell slot."), false);
	assert.equal(allowsSlots(undefined), false);
});

test("a granted spell with a free use also offers spell slots, but only where the text allows them", () => {
	const gifted = text => {
		const races = new Map(idx.races);
		races.set("testling|tst", {...idx.races.get("testling|tst"), entries: [text], additionalSpells: [{innate: {_: {daily: {1: ["veil|tst"]}, will: ["quick word|tst"]}}}]});
		return {...idx, races};
	};
	const choicesOf = (char, data, key = "veil|tst") => {
		const result = evaluate(char, data);
		const {boxes, other} = spellBoxes(result, data);
		const [row] = rowsFor([...boxes.flatMap(b => b.groups), ...(other?.groups || [])], key);
		return {row, ...castChoices({spell: data.spells.get(key), row, sheet: result.sheet, state: char.state, ruleset: char.ruleset})};
	};
	const ids = r => r.choices.map(c => c.id);
	const open = gifted("One cast needs no spell slot. More casts work using any spell slots you have.");
	const closed = gifted("One cast needs no spell slot.");
	const spent = {...newState(), resourcesUsed: {"res:spell:veil-tst": 1}};
	const wizard = state => wizard3({species: {key: "testling|tst"}, pools: {}, state});

	const fresh = choicesOf(wizard(newState()), open);
	assert.deepEqual(fresh.row.usage.map(u => u.id), ["longRest", "slots"]);
	assert.deepEqual(ids(fresh), ["use:res:spell:veil-tst", "slot:1", "slot:2", "dice"]);
	assert.equal(defaultChoice(fresh.choices).id, "use:res:spell:veil-tst", "the free use is the first choice");
	assert.equal(defaultChoice(choicesOf(wizard(spent), open).choices).id, "slot:1", "the slots stay after the free use");
	// A spell at will costs nothing, so it has no note about slots.
	assert.deepEqual(choicesOf(wizard(newState()), open, "quick word|tst").row.usage.map(u => u.id), ["will"]);

	const without = choicesOf(wizard(spent), closed);
	assert.deepEqual([without.row.usage.map(u => u.id), ids(without)], [["longRest"], ["dice"]]);

	// A character without spell slots gets no note about them and no warning that none is free.
	const fighter = choicesOf({...wizard(newState()), levels: levels("fighter|tst", 3)}, open);
	assert.deepEqual([fighter.row.usage.map(u => u.id), ids(fighter), fighter.slotsFit], [["longRest"], ["use:res:spell:veil-tst"], false]);
});

test("always prepared spells of a subclass come with the slots of the class, also in a list without class levels", () => {
	const always = (list, level, cls = {}) => {
		const classes = new Map(idx.classes);
		classes.set("priest|tst", {...idx.classes.get("priest|tst"), ...cls});
		const subclasses = new Map(idx.subclasses);
		subclasses.set("priest|tst|dawn|tst", {...idx.subclasses.get("priest|tst|dawn|tst"), additionalSpells: [list]});
		const char = {...newCharacter({ruleset: "2024", name: "A"}), species: {key: "testling|tst"}, levels: Array(level).fill({class: "priest|tst", hp: null}), subclasses: {"priest|tst": "priest|tst|dawn|tst"}};
		const {sheet} = evaluate(char, {...idx, classes, subclasses});
		return {spells: sheet.spellcasting.classes[0].alwaysPrepared.map(key => idx.spells.get(key).level), missing: sheet.spellcasting.missing.map(m => m.name)};
	};
	const bySlot = {prepared: {s0: ["holy flicker|tst#c"], s1: ["bolt|tst"], s2: ["burst|tst"], s3: ["veil|tst", "gone|zzz"]}};
	const flat = {prepared: {_: ["holy flicker|tst#c", "bolt|tst", "burst|tst"]}};
	const highest = level => ({spells: [0, 1, 2].slice(0, level + 1), missing: []});
	assert.deepEqual(always(bySlot, 4), highest(2));
	assert.deepEqual(always(flat, 4), highest(2));
	// Pact slots: the level of the slots counts, not their number.
	const pact = {casterProgression: "pact", classTableGroups: [{colLabels: ["Spell Slots", "Slot Level"], rows: Array.from({length: 20}, (_, i) => [2, i < 4 ? "1st" : "2nd"])}]};
	assert.deepEqual(always(bySlot, 4, pact), highest(1));
	assert.deepEqual(always(flat, 4, pact), highest(1));
	assert.deepEqual(always(bySlot, 5, pact), highest(2));
	// A class level in the data is the rule of the subclass, so the slots do not count there.
	assert.deepEqual(always({prepared: {3: ["bolt|tst", "burst|tst"]}}, 4, pact).spells, [1, 2]);
});

test("the text of an item gives the numbers of its spells", () => {
	assert.deepEqual(itemSpellNumbers(["You cast it (save {@dc 15}) from the wand."]), {dc: 15});
	assert.deepEqual(itemSpellNumbers([{type: "entries", entries: ["You cast it ({@hit 5} to hit)."]}]), {attack: 5});
	assert.deepEqual(itemSpellNumbers(["You cast it, using your spell save DC."]), {own: true});
	// Two numbers: the text does not say which spell has which. A check is no save.
	assert.deepEqual(itemSpellNumbers(["One (save {@dc 15}).", "Two (save {@dc 17})."]), {});
	assert.deepEqual(itemSpellNumbers(["Make a {@dc 12} check."]), {});
	// The books have two more forms.
	assert.deepEqual([itemSpellNumbers(["You cast it (save DC 16) at will."]), itemSpellNumbers(["You cast the spell {@dc 13} from it."])], [{dc: 16}, {dc: 13}]);
	for (const bad of [null, 5, {a: {b: null}}]) assert.deepEqual(itemSpellNumbers(bad), {});
});

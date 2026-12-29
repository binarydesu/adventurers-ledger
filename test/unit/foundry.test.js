import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {open} from "../../shared/engine/decisions.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {exportFoundryActor, isFoundryActor, FOUNDRY_FLAG} from "../../shared/foundry/export.js";
import {importFoundryActor, parseFoundryText, FoundryImportError} from "../../shared/foundry/import.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

/** A level 5 Fighter with every decision answered (same as in decisions.test.js). */
function fighter5 () {
	return {
		...newCharacter({ruleset: "2024", name: "Fig"}),
		species: {key: "testling|tst"},
		background: {key: "sentinel|tst"},
		abilities: {method: "manual", base: {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10}},
		levels: Array.from({length: 5}, (_, i) => ({class: "fighter|tst", hp: i === 2 ? 7 : null})),
		subclasses: {"fighter|tst": "fighter|tst|champion|tst"},
		choices: {
			"species:size": ["M"],
			"species:skill:0": ["perception"],
			"species:feat:0": "tough|tst",
			"bg:ability:alt": 0,
			"bg:ability": {str: 2, con: 1},
			"bg:tool:0": ["dice set"],
			"origin:languages": ["elvish", "dwarvish"],
			"L1:class:skill:0": ["athletics", "survival"],
			"L1:fp:fighting-style:0": "defense|tst",
			"L4:asi": "ability score improvement|tst",
			"feat:L4:asi:ability:alt": 0,
			"feat:L4:asi:ability": {str: 2},
		},
		pools: {mastery: ["longsword|tst", "dagger|tst", "longbow|tst"]},
		inventory: [
			{id: "a1", ref: "longsword|tst", qty: 1, equipped: true, attuned: false, notes: null},
			{id: "a2", ref: "chain mail|tst", qty: 1, equipped: true, attuned: false, notes: null},
			{id: "a3", ref: "shield|tst", qty: 1, equipped: true, attuned: false, notes: null},
			{id: "a4", ref: "cloak of testing|tst", qty: 1, equipped: true, attuned: true, notes: null},
			{id: "a5", variant: "+1 weapon|tst", base: "dagger|tst", qty: 2, equipped: false, attuned: false, notes: null},
			{id: "a6", custom: {name: "Odd <b>stone</b>", description: "A stone.", weight: 2}, qty: 3, equipped: false, attuned: false, notes: null},
		],
		currency: {cp: 1, sp: 2, ep: 0, gp: 345, pp: 6},
		details: {alignment: "Neutral", age: "30", personality: "Calm", ideals: "Order", bonds: "Home", flaws: "Proud", backstory: "Line one.\nLine <two> & more.", allies: "Friends", notes: "Note", player: "Pat"},
		state: {hp: {current: 20, temp: 3}, deathSaves: {success: 1, fail: 2}, hitDiceUsed: {d10: 2}, slotsUsed: [0, 0, 0, 0, 0, 0, 0, 0, 0], pactUsed: 0, resourcesUsed: {}, conditions: [], exhaustion: 1, concentration: null, inspiration: true},
	};
}

function wizard3 () {
	return randomCharacter(idx, {ruleset: "2024", level: 3, classKey: "wizard|tst", speciesKey: "testling|tst", backgroundKey: "sentinel|tst", rand: seededRand(11)});
}

function barbarian2014 () {
	return randomCharacter(idx, {ruleset: "2014", level: 2, classKey: "barbarian|ts1", speciesKey: "oldling|ts1", backgroundKey: "clerk|ts1", rand: seededRand(5)});
}

const decisionsOf = c => ({
	name: c.name, ruleset: c.ruleset, species: c.species, background: c.background, levels: c.levels, subclasses: c.subclasses,
	choices: c.choices, pools: c.pools, abilities: c.abilities.base,
});
const items = actor => actor.items.filter(i => i.type !== "spell");

/** What a file from another source looks like: no flags of this app, and no item that only the flags can name. */
function foreign (actor) {
	delete actor.flags[FOUNDRY_FLAG];
	actor.items = actor.items.filter(i => i.name !== "+1 Dagger" && !i.name.startsWith("Odd"));
	for (const it of actor.items) delete it.flags;
	return actor;
}

function exportJson (char) {
	const res = evaluate(char, idx);
	return JSON.parse(JSON.stringify(exportFoundryActor(char, res, idx)));
}

test("export: the token has a width and a height, from which Foundry computes its depth", () => {
	// The size of a token in squares, as the dnd5e system has it for each creature size.
	for (const [size, squares] of [["T", 0.5], ["S", 1], ["M", 1], ["L", 2], ["H", 3], ["G", 4]]) {
		const char = fighter5();
		const res = evaluate(char, idx);
		res.sheet.species = {...res.sheet.species, size};
		const token = JSON.parse(JSON.stringify(exportFoundryActor(char, res, idx))).prototypeToken;
		// A file without a core version goes through every migration of Foundry. The one of 14.353 does this. Without
		// both numbers the result is NaN, and Foundry refuses the actor: "prototypeToken.depth: must be a number".
		const migrated = Math.min(token.width, token.height);
		assert.ok(Number.isFinite(migrated), `${size}: Foundry computes the depth ${migrated}`);
		assert.deepEqual([token.width, token.height, token.depth], [squares, squares, squares], size);
	}
});

test("export: the actor has the shape that the dnd5e system reads", () => {
	const c = fighter5();
	const actor = exportJson(c);
	const res = evaluate(c, idx);
	assert.equal(actor.type, "character");
	assert.equal(actor.name, "Fig");
	assert.equal(actor._stats.systemId, "dnd5e");
	assert.match(actor._id, /^[A-Za-z0-9]{16}$/);
	for (const ab of ["str", "dex", "con", "int", "wis", "cha"]) assert.equal(actor.system.abilities[ab].value, res.sheet.scores[ab]);
	assert.equal(actor.system.abilities.str.proficient, 1);
	assert.equal(actor.system.abilities.dex.proficient, 0);
	assert.equal(actor.system.attributes.hp.max, res.sheet.hp.max);
	assert.equal(actor.system.attributes.hp.value, 20);
	assert.equal(actor.system.attributes.hp.temp, 3);
	assert.equal(actor.system.attributes.ac.flat, res.sheet.ac.value);
	assert.equal(actor.system.attributes.inspiration, true);
	assert.equal(actor.system.skills.ath.value, 1);
	assert.equal(actor.system.skills.arc.value, 0);
	assert.deepEqual(actor.system.currency, {cp: 1, sp: 2, ep: 0, gp: 345, pp: 6});
	assert.ok(actor.system.traits.languages.value.includes("elvish"));
	assert.deepEqual(actor.system.traits.armorProf.value.sort(), ["hvy", "lgt", "med", "shl"]);
	const types = new Set(actor.items.map(i => i.type));
	for (const t of ["class", "subclass", "race", "background", "feat", "weapon", "equipment", "loot"]) assert.ok(types.has(t), `item type ${t}`);
	const cls = actor.items.find(i => i.type === "class");
	assert.equal(cls.name, "Fighter");
	assert.equal(cls.system.levels, 5);
	assert.equal(cls.system.hd.denomination, "d10");
	assert.equal(cls.system.hd.spent, 2);
	assert.equal(actor.system.details.originalClass, cls._id);
	assert.equal(actor.system.details.race, actor.items.find(i => i.type === "race")._id);
	assert.equal(actor.system.details.background, actor.items.find(i => i.type === "background")._id);
	assert.equal(actor.items.find(i => i.type === "subclass").system.classIdentifier, "fighter");
	// Every item has an own 16 character id.
	const ids = actor.items.map(i => i._id);
	assert.equal(new Set(ids).size, ids.length);
	for (const id of ids) assert.match(id, /^[A-Za-z0-9]{16}$/);
	assert.ok(isFoundryActor(actor));
});

test("export: game text comes from the data index, and HTML in free text is escaped", () => {
	const actor = exportJson(fighter5());
	const longsword = actor.items.find(i => i.name === "Longsword");
	assert.equal(longsword.system.type.value, "martialM");
	assert.equal(longsword.system.equipped, true);
	const champion = actor.items.find(i => i.type === "subclass");
	assert.match(champion.system.description.value, /Test subclass\./);
	const alert = actor.items.find(i => i.type === "feat" && i.name === "Tough");
	assert.match(alert.system.description.value, /More HP\./);
	const stone = actor.items.find(i => i.name.startsWith("Odd"));
	assert.equal(stone.name, "Odd <b>stone</b>");
	assert.ok(!stone.system.description.value.includes("<b>"));
	assert.match(actor.system.details.biography.value, /<p>Line &lt;two&gt; &amp; more\.<\/p>/);
	const c = fighter5();
	c.details = {...c.details, backstory: "<script>alert(1)</script>"};
	assert.match(exportJson(c).system.details.biography.value, /&lt;script&gt;/);
	assert.ok(!JSON.stringify(exportJson(c)).includes("<script"));
	// The picture is not part of the actor.
	const withPortrait = {...fighter5(), portrait: "data:image/png;base64,AAAA"};
	assert.ok(!JSON.stringify(exportJson(withPortrait)).includes("data:image"));
});

test("export: spells become spell items with preparation state and slot counts", () => {
	const c = wizard3();
	const res = evaluate(c, idx);
	const actor = exportJson(c);
	const spells = actor.items.filter(i => i.type === "spell");
	const known = new Set(res.pools.filter(p => p.kind === "spell").flatMap(p => p.value));
	assert.ok(known.size > 3);
	assert.equal(new Set(spells.map(s => s.name)).size, spells.length);
	for (const s of spells) assert.ok([...known].some(k => k.startsWith(`${s.name.toLowerCase()}|`)), s.name);
	const cantrip = spells.find(s => s.system.level === 0);
	assert.ok(cantrip);
	assert.equal(cantrip.system.method, "spell");
	assert.ok(spells.some(s => s.system.level === 1 && s.system.prepared === 1));
	assert.equal(actor.system.spells.spell1.override, res.sheet.spellcasting.slots[0]);
	assert.equal(actor.system.spells.spell1.value, res.sheet.spellcasting.slots[0]);
	assert.equal(actor.system.attributes.spellcasting, "int");
	assert.equal(actor.items.find(i => i.type === "class").system.spellcasting.progression, "full");
});

test("round trip: export then import gives the same decisions", () => {
	for (const make of [fighter5, wizard3, barbarian2014]) {
		const c = validateCharacter(make());
		const before = evaluate(c, idx);
		const actor = exportJson(c);
		const {char, result, report} = importFoundryActor(actor, idx);
		assert.deepEqual(decisionsOf(char), decisionsOf(c), c.name);
		assert.equal(result.sheet.hp.max, before.sheet.hp.max);
		assert.equal(result.sheet.ac.value, before.sheet.ac.value);
		assert.deepEqual(result.sheet.scores, before.sheet.scores);
		assert.equal(result.pending, before.pending);
		assert.deepEqual(report.unmatched, []);
		assert.deepEqual(open(result), open(before));
		assert.deepEqual(char.inventory.map(({id, ...e}) => e), c.inventory.map(({id, ...e}) => e));
		assert.deepEqual(char.currency, c.currency);
		assert.deepEqual(char.details, c.details);
		assert.deepEqual(char.customModifiers, c.customModifiers);
	}
});

test("round trip: play state that Foundry stores comes back", () => {
	const c = fighter5();
	const {char} = importFoundryActor(exportJson(c), idx);
	assert.equal(char.state.hp.current, 20);
	assert.equal(char.state.hp.temp, 3);
	assert.deepEqual(char.state.deathSaves, {success: 1, fail: 2});
	assert.equal(char.state.exhaustion, 1);
	assert.equal(char.state.inspiration, true);
	assert.deepEqual(char.state.hitDiceUsed, {d10: 2});
	assert.equal("xp" in char.state, false, "a group that does not count the XP");
	// An effect of the player raises the maximum of the hit points, so the current ones can be above the plain maximum.
	const strong = fighter5();
	strong.effects = [{id: "effect01", name: "Strong", changes: [{target: "hp", value: 10}]}, {id: "effect02", name: "Off", changes: [{target: "ac", value: 1}]}];
	strong.state = {...strong.state, xp: 7000, activeEffects: ["effect01"], hp: {current: null, temp: 0}};
	strong.state.hp.current = evaluate(validateCharacter(strong), idx).sheet.hp.max;
	const again = importFoundryActor(exportJson(strong), idx);
	assert.deepEqual([again.char.state.xp, again.char.state.activeEffects, again.char.state.hp.current], [7000, ["effect01"], evaluate(validateCharacter(strong), idx).sheet.hp.max]);
	const w = wizard3();
	w.state = {...w.state, slotsUsed: [2, 0, 0, 0, 0, 0, 0, 0, 0]};
	const back = importFoundryActor(exportJson(w), idx).char;
	assert.deepEqual(back.state.slotsUsed, [2, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("import without the app flags matches class, species, background, feats and spells by name", () => {
	for (const make of [fighter5, wizard3]) {
		const c = make();
		const actor = foreign(exportJson(c));
		const {char, result, report} = importFoundryActor(actor, idx);
		assert.equal(char.ruleset, c.ruleset);
		assert.equal(char.species.key, c.species.key);
		assert.equal(char.background.key, c.background.key);
		assert.deepEqual(char.levels.map(l => l.class), c.levels.map(l => l.class));
		assert.deepEqual(char.subclasses, c.subclasses);
		assert.deepEqual(report.unmatched, []);
		assert.equal(char.currency.gp, c.currency.gp);
		assert.ok(char.inventory.some(e => e.ref === "longsword|tst") || make === wizard3);
		// Skills, feats and spells that the actor lists answer the matching Decisions.
		if (make === fighter5) {
			// The actor does not say which source gave which skill, so only the skills as a whole must agree.
			const skillsOf = r => Object.entries(r.sheet.skills).filter(([, s]) => s.prof).map(([k]) => k).sort();
			assert.deepEqual(skillsOf(result), skillsOf(evaluate(c, idx)));
			assert.equal(char.choices["L1:fp:fighting-style:0"], "defense|tst");
			assert.deepEqual(char.choices["species:feat:0"], c.choices["species:feat:0"]);
			assert.deepEqual(char.pools.mastery.sort(), c.pools.mastery.slice().sort());
		} else {
			for (const [id, value] of Object.entries(c.pools)) assert.deepEqual([...(char.pools[id] || [])].sort(), [...value].sort(), id);
		}
		// Foundry stores the final ability scores. The importer keeps them as base scores.
		assert.deepEqual(result.sheet.scores.str >= c.abilities.base.str, true);
	}
});

test("import reports names that the data does not know", () => {
	const actor = foreign(exportJson(fighter5()));
	const spell = structuredClone(actor.items.find(i => i.type === "feat"));
	actor.items.push({...spell, _id: "AAAAAAAAAAAAAAAA", type: "spell", name: "Nonexistent Spell", system: {level: 1}});
	actor.items.push({...spell, _id: "BBBBBBBBBBBBBBBB", type: "feat", name: "Imaginary Feat", system: {type: {value: "feat"}}});
	actor.items.push({...spell, _id: "CCCCCCCCCCCCCCCC", type: "weapon", name: "Vorpal Banana", system: {quantity: 2, weight: {value: 3}}});
	actor.items.push({...spell, _id: "DDDDDDDDDDDDDDDD", type: "class", name: "Mystic", system: {levels: 2}});
	const {char, report} = importFoundryActor(actor, idx);
	const names = report.unmatched.map(u => `${u.kind}:${u.name}`).sort();
	assert.deepEqual(names, ["class:Mystic", "feat:Imaginary Feat", "item:Vorpal Banana", "spell:Nonexistent Spell"]);
	// An unknown weapon stays in the inventory as a named custom item.
	const banana = char.inventory.find(e => e.custom?.name === "Vorpal Banana");
	assert.equal(banana.qty, 2);
	assert.equal(char.levels.length, 5);
});

test("import: hostile files are refused or their bad fields ignored", () => {
	const base = exportJson(fighter5());
	// Not an actor, or not a character.
	for (const raw of [null, 5, "x", [], {}, {type: "npc", system: {}, items: []}, {type: "character", system: [], items: []}, {type: "character", system: {}, items: "x"}]) {
		assert.throws(() => importFoundryActor(raw, idx), FoundryImportError, JSON.stringify(raw));
	}
	// Too many items.
	assert.throws(() => importFoundryActor({...base, items: Array.from({length: 5000}, () => ({type: "loot", name: "x", system: {}}))}, idx), FoundryImportError);
	// Wrong types and out of range values are ignored or clamped.
	const bad = structuredClone(base);
	bad.name = {a: 1};
	bad.system.abilities.str.value = "9999999";
	bad.system.abilities.dex.value = {x: 1};
	bad.system.abilities.con.value = -4;
	bad.system.abilities.int.value = NaN;
	bad.system.currency = {gp: "lots", pp: -5, sp: 1e30, cp: 3.7};
	bad.system.attributes.hp = [1, 2];
	bad.system.skills = "none";
	bad.system.details.biography = 7;
	bad.system.details.alignment = "x".repeat(100000);
	bad.items.push(null, 5, "s", [], {type: 5, name: 5}, {type: "spell", name: ["a"], system: 4}, {type: "weapon", name: "y".repeat(100000), system: {quantity: "many"}});
	for (const it of bad.items.filter(i => i && i.type === "class")) it.system.levels = 999;
	const {char} = importFoundryActor(bad, idx);
	assert.equal(typeof char.name, "string");
	assert.ok(char.name.length <= 80);
	for (const v of Object.values(char.abilities.base)) assert.ok(Number.isInteger(v) && v >= 1 && v <= 30);
	for (const v of Object.values(char.currency)) assert.ok(Number.isInteger(v) && v >= 0 && v <= 1e9);
	assert.ok(char.levels.length <= 20);
	assert.ok((char.details.alignment || "").length <= 500);
	assert.ok(char.inventory.every(e => !e.custom || e.custom.name.length <= 80));
});

test("import: __proto__ and constructor keys have no effect", () => {
	const text = JSON.stringify(exportJson(fighter5()));
	const hostile = JSON.parse(text.replace(/^\{/, '{"__proto__": {"polluted": true}, "constructor": {"prototype": {"polluted2": true}}, '));
	hostile.system = JSON.parse(`{"__proto__": {"polluted3": true}, "abilities": {"__proto__": {"x": 1}, "str": {"value": 12}}, "currency": {"__proto__": {"gp": 5}}}`);
	hostile.flags = JSON.parse(`{"adventurers-ledger": {"format": 1, "choices": {"__proto__": {"polluted4": true}}, "pools": {"constructor": ["a"]}}}`);
	hostile.items = [
		{type: "spell", name: "__proto__", system: {level: 1}},
		{type: "feat", name: "constructor", system: {type: {value: "feat"}}},
		{type: "weapon", name: "toString", system: {}},
		JSON.parse('{"type": "class", "name": "Fighter", "system": {"levels": 3, "__proto__": {"polluted5": true}}}'),
	];
	const {char, report} = importFoundryActor(hostile, idx);
	for (const k of ["polluted", "polluted2", "polluted3", "polluted4", "polluted5"]) assert.equal(({})[k], undefined, k);
	assert.equal(Object.hasOwn(char.choices, "__proto__"), false);
	assert.equal(char.levels.length, 3);
	const kinds = report.unmatched.map(u => u.kind).sort();
	assert.deepEqual(kinds, ["feat", "item", "spell"]);
});

test("import: a wrong or hostile app flag is ignored and reported, never trusted", () => {
	const base = exportJson(fighter5());
	const flagged = structuredClone(base);
	flagged.flags[FOUNDRY_FLAG].choices = {"L1:class:skill:0": ["not a skill"], "nonsense:id": ["x"], "species:feat:0": {a: {b: {c: {d: {e: {f: 1}}}}}}};
	const {char, report} = importFoundryActor(flagged, idx);
	assert.ok(!("nonsense:id" in char.choices));
	assert.ok(report.notes.includes("flagIgnored"));
	const huge = structuredClone(base);
	huge.flags[FOUNDRY_FLAG].choices = Object.fromEntries(Array.from({length: 50000}, (_, i) => [`k${i}`, [1]]));
	const res = importFoundryActor(huge, idx);
	assert.ok(Object.keys(res.char.choices).length < 100);
});

test("parseFoundryText: size limit and JSON errors", () => {
	assert.throws(() => parseFoundryText("x".repeat(9 * 1024 * 1024)), FoundryImportError);
	assert.throws(() => parseFoundryText("{not json"), FoundryImportError);
	assert.equal(parseFoundryText('{"a": 1}').a, 1);
});

test("isFoundryActor does not take the app's own character files", () => {
	assert.equal(isFoundryActor({app: "adventurers-ledger", data: newCharacter({name: "x"})}), false);
	assert.equal(isFoundryActor(newCharacter({name: "x"})), false);
	assert.equal(isFoundryActor(null), false);
	assert.equal(isFoundryActor({type: "character", system: {}, items: []}), true);
});

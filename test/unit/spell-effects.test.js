// The ready-made effects such as Bless: what they change, when they end, and how the play state keeps them. The spells of
// the tests have the names of the list, but their texts are made up.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {SPELL_EFFECTS} from "../../shared/engine/curated.js";
import {adjustRoll, isRollTarget, shownEffects} from "../../shared/engine/roll-mods.js";
import {setConcentration} from "../../shared/engine/concentration.js";
import {applyCast} from "../../shared/engine/casting.js";
import {restChanges, restState} from "../../shared/engine/rest.js";
import {activeSpellEffects, cleanSpellEffects, endSpellEffect, offeredSpellEffects, putSpellEffect} from "../../shared/engine/spell-effects.js";
import {applyFields, diffFields} from "../../shared/character-fields.js";
import {newCharacter, newState, validateCharacter, validateState} from "../../shared/character.js";

let idx;
const HELD = {duration: [{type: "timed", duration: {type: "minute", amount: 1}, concentration: true}]};
before(async () => {
	const fixture = await fixtureIndex();
	const make = (name, source, more = {}) => [`${name}|${source}`.toLowerCase(), {name, source, level: 1, school: "A", time: [], duration: [{type: "instant"}], entries: ["A test spell."], ...more}];
	const spells = new Map([...fixture.idx.spells, ...[make("Bless", "XPHB", HELD), make("Bless", "PHB", HELD), make("Bane", "PHB", HELD), make("Resistance", "PHB", HELD), make("Resistance", "XPHB", HELD), make("Guidance", "XPHB", HELD), make("Shield", "XPHB"), make("Foresight", "XPHB")]]);
	idx = Object.assign(Object.create(fixture.idx), {spells});
});

const hero = (extra = {}, state = {}) => ({
	...newCharacter({ruleset: "2024", name: "Effy"}), levels: [1, 2, 3].map(() => ({class: "fighter|tst", hp: null})),
	abilities: {method: "manual", base: {str: 16, dex: 14, con: 12, int: 10, wis: 10, cha: 8}}, ...extra, state: {...newState(), ...state},
});
const sheetOf = (state, extra) => evaluate(hero(extra, state), idx).sheet;
const rolled = (sheet, ...tags) => adjustRoll({expression: "1d20+5", tags}, sheet.rollMods);

test("Bless adds its die to weapon attacks, spell attacks and saves, and to nothing else", () => {
	const [off, on] = [sheetOf({}), sheetOf({spellEffects: {"bless|xphb": {}}})];
	for (const tags of [["attack"], ["spellAttack"], ["save", "save.wis"]]) assert.equal(rolled(on, ...tags).expression, "1d20+5+1d4", tags.join());
	for (const tags of [["check", "skill.stealth"], ["check", "ability"], ["initiative", "check"], ["damage"]]) assert.equal(rolled(on, ...tags).expression, "1d20+5", tags.join());
	assert.deepEqual([on.ac.value, on.saves, on.skills, on.speed], [off.ac.value, off.saves, off.skills, off.speed]);
	assert.deepEqual(on.spellEffects.map(e => [e.key, e.name, e.own]), [["bless|xphb", "Bless", false]]);
});

test("the same effect counts once, also in two versions or beside an own effect with its name", () => {
	const two = sheetOf({spellEffects: {"bless|xphb": {}, "bless|phb": {}}});
	assert.equal(rolled(two, "attack").expression, "1d20+5+1d4");
	const own = {effects: [{id: "b", name: "bless", until: null, changes: [{target: "save", dice: "1d4"}]}]};
	const both = sheetOf({activeEffects: ["b"], spellEffects: {"bless|xphb": {}}}, own);
	assert.equal(rolled(both, "save").expression, "1d20+5+1d4");
	const s = newState();
	putSpellEffect(s, "bless|phb");
	putSpellEffect(s, "bless|xphb");
	putSpellEffect(s, "bless|xphb");
	assert.deepEqual(s.spellEffects, {"bless|xphb": {}});
});

test("an own effect ends with the concentration, and the one of another character stays", () => {
	const cast = (s, key) => applyCast(s, {kind: "slot", level: 1}, {key, concentration: true});
	const s = newState();
	cast(s, "bless|xphb");
	putSpellEffect(s, "bless|xphb");
	putSpellEffect(s, "shield|xphb");
	assert.deepEqual(validateState(s).spellEffects, {"bless|xphb": {own: true}, "shield|xphb": {}});
	const other = structuredClone(s);
	cast(other, "bane|phb");
	assert.deepEqual(other.spellEffects, {"shield|xphb": {}}, "another concentration spell");
	const again = structuredClone(s);
	cast(again, "bless|xphb");
	assert.deepEqual(again.spellEffects, {"shield|xphb": {}}, "a new cast can be for others");
	setConcentration(s, null);
	assert.deepEqual(s.spellEffects, {"shield|xphb": {}});
	// A device that knew nothing of the effect ended the concentration: the effect does not count, and the server drops it.
	const late = {concentration: null, spellEffects: {"bless|xphb": {own: true}}};
	assert.deepEqual([activeSpellEffects(late, idx), "spellEffects" in validateState(late)], [[], false]);

	// The Bless of another character is on already. The own cast does not make it end earlier.
	const foreign = {...newState()};
	putSpellEffect(foreign, "bless|xphb");
	cast(foreign, "bless|xphb");
	putSpellEffect(foreign, "bless|xphb");
	setConcentration(foreign, null);
	assert.deepEqual(foreign.spellEffects, {"bless|xphb": {}});
	endSpellEffect(foreign, "bless|xphb");
	assert.equal("spellEffects" in foreign, false);
});

test("an effect with a choice needs it, and changes only this skill", () => {
	const s = newState();
	putSpellEffect(s, "guidance|xphb");
	assert.equal(s.spellEffects, undefined);
	putSpellEffect(s, "guidance|xphb", "skill.stealth");
	const sheet = sheetOf(validateState(s));
	assert.equal(rolled(sheet, "check", "skill.stealth").expression, "1d20+5+1d4");
	assert.equal(rolled(sheet, "check", "skill.arcana").expression, "1d20+5");
	putSpellEffect(s, "guidance|xphb", "skill.arcana");
	assert.deepEqual(s.spellEffects, {"guidance|xphb": {choice: "skill.arcana"}});
});

test("a rest ends the effects, and the preview names them", () => {
	const char = hero({}, {concentration: "bless|xphb", spellEffects: {"bless|xphb": {own: true}, "shield|xphb": {}, "foresight|xphb": {}}});
	const sheet = evaluate(char, idx).sheet;
	assert.equal(sheet.ac.value, sheetOf({}).ac.value + 5);
	const short = restState(char, sheet, "short");
	assert.deepEqual(short.spellEffects, {"bless|xphb": {own: true}, "foresight|xphb": {}});
	assert.deepEqual(restChanges(char.state, short, sheet).filter(c => c.kind === "effect").map(c => c.name), ["Shield"]);
	assert.equal("spellEffects" in restState(char, sheet, "long"), false);
});

test("the dialog offers only spells of the data, with the version of the ruleset first", () => {
	assert.deepEqual(offeredSpellEffects(idx, "2024").map(e => [e.key, e.concentration]), [["bane|phb", true], ["bless|xphb", true], ["foresight|xphb", false], ["guidance|xphb", true], ["magic weapon|xphb", true], ["shield|xphb", false]]);
	assert.equal(offeredSpellEffects(idx, "2014").find(e => e.name === "Bless").key, "bless|phb");
	// The new Resistance does something else, so a 2024 character gets no row for it.
	assert.equal(offeredSpellEffects(idx, "2014").find(e => e.name === "Resistance").key, "resistance|phb");
	assert.deepEqual(offeredSpellEffects({spells: new Map()}, "2024"), []);
	assert.deepEqual(sheetOf({spellEffects: {"pass without trace|xphb": {}}}).spellEffects, [], "the data does not have it");
});

test("the document keeps only well-formed effects, and an older one has no such field", () => {
	assert.equal("spellEffects" in validateCharacter(hero()).state, false);
	const messy = JSON.parse('{"bless|xphb":{"own":false,"x":1},"__proto__":{},"toString":{},"made up|tst":{},"shield|xphb":5,"guidance|xphb":{"choice":"ac"},"bane|phb":{"choice":"skill.arcana"}}');
	assert.deepEqual(validateState({spellEffects: messy}).spellEffects, {"bless|xphb": {}, "made up|tst": {}});
	// A spell of homebrew can have an effect in its text. One that the data does not have changes nothing.
	assert.deepEqual(sheetOf({spellEffects: {"made up|tst": {}}}).spellEffects, []);
	for (const bad of [null, 5, "x", [{}], {}]) assert.equal("spellEffects" in validateState({spellEffects: bad}), false);
	const [a, b] = [hero(), hero({}, {spellEffects: {"shield|xphb": {}}})];
	const changes = diffFields(a, b);
	assert.deepEqual(changes, [{field: "state.spellEffects/shield|xphb", old: null, value: {}}]);
	assert.deepEqual(validateCharacter(applyFields(a, changes)).state.spellEffects, {"shield|xphb": {}});
	assert.equal("spellEffects" in validateCharacter(applyFields(b, diffFields(b, a))).state, false);
});

test("a value shows the die and the roll mode of the effects, and a condition can cancel the mode", () => {
	const sheet = sheetOf({spellEffects: {"bless|xphb": {}, "foresight|xphb": {}}});
	assert.deepEqual(shownEffects(sheet.rollMods, ["attack"]), {dice: "+1d4", mode: "advantage", fails: false, names: ["Bless", "Foresight"]});
	assert.deepEqual(shownEffects(sheet.rollMods, ["damage"]), {dice: "", mode: null, fails: false, names: []});
	const poisoned = sheetOf({spellEffects: {"foresight|xphb": {}}, conditions: ["poisoned|tst"]});
	assert.equal(shownEffects(poisoned.rollMods, ["attack"]).mode, null);
	assert.deepEqual(shownEffects(sheetOf({conditions: ["poisoned|tst"]}).rollMods, ["attack"]), {dice: "", mode: "disadvantage", fails: false, names: ["Poisoned"]});
	assert.equal(shownEffects(sheetOf({spellEffects: {"bane|phb": {}}}).rollMods, ["save"]).dice, "-1d4");
});

test("every row of the list has changes that the effects can express", () => {
	for (const [key, row] of Object.entries(SPELL_EFFECTS)) {
		assert.match(key, /^[a-z'/ ]+\|[a-z0-9]+$/);
		assert.ok(row.changes || row.values || row.options || row.boost, key);
		assert.equal(Boolean(row.onWeapon), Boolean(row.boost || row.options?.some(option => option.boost)), `${key}: a boost needs a weapon`);
		const changes = [...(row.changes || []), ...(row.options || []).flatMap(option => option.changes || [])];
		for (const c of changes) assert.ok(Number.isInteger(c.value) || (row.choice ? c.target === row.choice : isRollTarget(c.target)), `${key}: ${c.target}`);
	}
});

test("an effect belongs to the concentration on another version of its spell", () => {
	for (const [cast, effect] of [["bless|phb", "bless|xphb"], ["bless|xphb", "bless|phb"]]) {
		const s = {concentration: cast};
		putSpellEffect(s, effect);
		assert.deepEqual(s.spellEffects, {[effect]: {own: true}}, effect);
		assert.deepEqual(cleanSpellEffects(s.spellEffects, cast), s.spellEffects);
		for (const other of [null, "bane|phb"]) assert.equal(cleanSpellEffects(s.spellEffects, other), null);
		// An effect of somebody else stays, also when it is the other version.
		const helped = {concentration: cast, spellEffects: {[cast]: {}}};
		putSpellEffect(helped, effect);
		assert.deepEqual(helped.spellEffects, {[effect]: {}});
	}
});

test("a flat bonus to the damage with melee weapons reaches these attacks only", () => {
	const row = SPELL_EFFECTS["ode to wrath|northlandsworldbook"];
	assert.equal(row.options.length, 6);
	assert.equal(row.options[2].values.rules[0].attackBoost.damage(), 3);
});

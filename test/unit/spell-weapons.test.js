// The effects of spells that change one weapon, and the other kinds of change that a spell of the list can have: notes for
// rolls, proficiencies, a highest speed and a penalty that gets smaller. The spells have the names of the list, but their
// texts are made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureData} from "../helpers/keeper.mjs";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {restState} from "../../shared/engine/rest.js";
import {addedDice, adjustRoll, d20Tags} from "../../shared/engine/roll-mods.js";
import {activeSpellEffects, helpfulOptions, isHarmful, offeredSpellEffects, putSpellEffect, spellEffect, weaponsForSpell} from "../../shared/engine/spell-effects.js";
import {spellValues} from "../../shared/engine/spell-values.js";
import {newCharacter, newState, validateState} from "../../shared/character.js";

const RULES = [["2014", "PHB"], ["2024", "XPHB"]];
const HOUR = [{type: "timed", duration: {type: "hour", amount: 1}}];
const spell = (name, source, entries = ["Words."], duration = HOUR) => ({name, source, level: 1, school: "A", time: [{number: 1, unit: "action"}],
	range: {type: "point", distance: {type: "touch"}}, components: {v: true}, duration, entries});

const SCORES = {str: 10, dex: 14, con: 12, int: 10, wis: 18, cha: 8};
/** A hero with a longsword (id "sword") and a bow (id "bow"), and with these effects: [[key, choice, weapon], ...]. */
function heroWith (ruleset, spells, on = [], level = 1) {
	const data = fixtureData();
	data.spell.push(...spells);
	const idx = createIndex(data);
	const state = newState();
	for (const [key, choice = null, weapon = null] of on) putSpellEffect(state, key, choice, weapon);
	const char = {
		...newCharacter({ruleset, name: "Hero"}), abilities: {method: "manual", base: SCORES},
		levels: Array.from({length: level}, () => ({class: "fighter|tst", hp: null})),
		inventory: [["sword", "longsword|tst"], ["bow", "longbow|tst"]].map(([id, ref]) => ({id, ref, qty: 1, equipped: true})),
		state: validateState(state),
	};
	return {idx, char, sheet: evaluate(char, idx).sheet};
}
const weapon = (sheet, id) => sheet.attacks.find(a => a.id === id);
const numbers = ({toHit, damage, extra = []}) => [toHit, damage, extra.map(({dice, type}) => `${dice} ${type}`).join()];
const named = (name, source) => `${name}|${source}`.toLowerCase();

test("Magic Weapon makes only the weapon better that the player picks, and the sheet says why", () => {
	for (const [ruleset, source] of RULES) {
		const [spells, key] = [[spell("Magic Weapon", source)], named("Magic Weapon", source)];
		const {sheet: off, idx} = heroWith(ruleset, spells);
		const {sheet: on} = heroWith(ruleset, spells, [[key, "plus-2", "sword"]]);
		const [[hit], [better, damage]] = [off, on].map(sheet => numbers(weapon(sheet, "sword")));
		assert.deepEqual([better - hit, damage], [2, "1d8+2"], ruleset);
		assert.deepEqual(numbers(weapon(on, "bow")), numbers(weapon(off, "bow")));
		assert.ok(weapon(on, "sword").toHitParts.some(({name, value}) => name === "Magic Weapon" && value === 2));
		assert.equal(offeredSpellEffects(idx, ruleset).find(row => row.key === key).onWeapon, "any");
	}
});

test("Elemental Weapon and Holy Weapon add dice with their own type", () => {
	for (const [ruleset, source] of RULES) {
		const {sheet} = heroWith(ruleset, [spell("Elemental Weapon", source)], [[named("Elemental Weapon", source), "cold-5", "bow"]]);
		assert.deepEqual(numbers(weapon(sheet, "bow"))[2], "2d4 cold", ruleset);
		assert.equal(weapon(sheet, "bow").extra[0].from, "Elemental Weapon");
		const holy = heroWith(ruleset, [spell("Holy Weapon", "XGE")], [["holy weapon|xge", null, "sword"]]).sheet;
		assert.equal(numbers(weapon(holy, "sword"))[2], "2d8 radiant", ruleset);
	}
});

test("Shillelagh uses the ability for spells, and its die grows only in the 2024 rules", () => {
	const swing = (ruleset, source, level) => {
		const {sheet} = heroWith(ruleset, [spell("Shillelagh", source)], [[named("Shillelagh", source), "wis", "sword"]], level);
		const {damage, ability} = weapon(sheet, "sword");
		return [damage, ability];
	};
	assert.deepEqual([swing("2014", "PHB", 1), swing("2014", "PHB", 5)], [["1d8+4", "wis"], ["1d8+4", "wis"]]);
	assert.deepEqual([swing("2024", "XPHB", 1), swing("2024", "XPHB", 5)], [["1d8+4", "wis"], ["1d10+4", "wis"]]);
});

test("a spell for one weapon offers the weapons that fit, and never the fist", () => {
	const {sheet} = heroWith("2024", []);
	const names = kind => weaponsForSpell(sheet.attacks, kind).map(({id}) => id);
	assert.deepEqual([names("any"), names("melee"), names("ranged")], [["sword", "bow"], ["sword"], ["bow"]]);
	// Without a weapon the effect is on, but no attack is better. An id that no attack has changes nothing.
	const lost = heroWith("2024", [spell("Holy Weapon", "XGE")], [["holy weapon|xge", null, "gone"]]).sheet;
	assert.equal(lost.attacks.some(a => a.extra), false);
	const state = weaponId => validateState({spellEffects: {"holy weapon|xge": {weapon: weaponId}}}).spellEffects;
	assert.deepEqual([state("sword"), state(5), state("<b>")], [{"holy weapon|xge": {weapon: "sword"}}, {"holy weapon|xge": {}}, {"holy weapon|xge": {}}]);
	assert.deepEqual(validateState({spellEffects: {"shield|xphb": {weapon: "sword"}}}).spellEffects, {"shield|xphb": {}}, "a spell without a weapon");
});

test("a spell of homebrew can give dice to one kind of attack, in both rules", () => {
	const thorns = spell("Thorn Fists", "HB", ["For the duration, the target's melee weapon attacks deal an extra {@damage 1d6} poison damage on a hit."]);
	for (const [ruleset] of RULES) {
		const {sheet} = heroWith(ruleset, [thorns], [["thorn fists|hb"]]);
		assert.deepEqual(["sword", "bow"].map(id => numbers(weapon(sheet, id))[2]), ["1d6 poison", ""], ruleset);
	}
});

test("the penalty after a return from the dead gets smaller with each long rest", () => {
	for (const [ruleset, source] of RULES) {
		const spells = [spell("Raise Dead", source, undefined, [{type: "instant"}])];
		const key = named("Raise Dead", source);
		const {char, idx, sheet} = heroWith(ruleset, spells, [[key, "minus-2"]]);
		const {saves} = heroWith(ruleset, spells).sheet;
		assert.equal(sheet.saves.wis.total, saves.wis.total - 2, ruleset);
		assert.deepEqual(restState(char, sheet, "short").spellEffects, {[key]: {choice: "minus-2"}});
		const rested = restState(char, sheet, "long");
		assert.deepEqual(rested.spellEffects, {[key]: {choice: "minus-1"}});
		const next = {...char, state: rested};
		assert.equal("spellEffects" in restState(next, evaluate(next, idx).sheet, "long"), false);
	}
});

test("a spell can give proficiencies, a highest speed and notes for rolls", () => {
	for (const [ruleset, source] of RULES) {
		const lore = spell("Lore", "HB", ["For the duration, the target gains proficiency in one skill of your choice."]);
		const spells = [lore, spell("Skill Empowerment", "XGE"), spell("Tenser's Transformation", "XGE"), spell("Power Word Pain", "XGE"), spell("Glibness", source)];
		const off = heroWith(ruleset, spells).sheet;
		const sheetOn = (key, choice, ...more) => heroWith(ruleset, spells, [[key, choice], ...more]).sheet;
		const arcana = (...on) => sheetOn(...on).skills.arcana.total - off.skills.arcana.total;
		// Skill Empowerment needs a skill with proficiency.
		assert.deepEqual([arcana("lore|hb", "arcana"), arcana("lore|hb", "arcana", ["skill empowerment|xge", "arcana"]), arcana("skill empowerment|xge", "arcana")],
			[off.pb, off.pb * 2, 0], ruleset);
		const tenser = sheetOn("tenser's transformation|xge");
		assert.ok(["str", "con"].every(ability => tenser.saves[ability].prof), ruleset);
		assert.equal(sheetOn("power word pain|xge").speed.walk, 10);
		const [glib] = sheetOn(named("Glibness", source)).rollNotes.filter(({name}) => name === "Glibness");
		assert.deepEqual([glib.kind, glib.targets, glib.value], ["lowest", ["check.cha"], 15]);
	}
});

test("the caster gets no offer for what only weakens, and only the helpful options of the rest", () => {
	for (const [, source] of RULES) {
		assert.equal(isHarmful(spellEffect(named("Slow", source))), true, source);
		assert.equal(isHarmful(spellEffect(named("Bestow Curse", source))), true);
		assert.deepEqual(helpfulOptions(spellEffect(named("Hex", source))).map(({value}) => value), ["hits"]);
		assert.equal(isHarmful(spellEffect(named("Haste", source))), false);
	}
	// "On you" shows it in the color of what is bad, also when no roll is worse.
	const {sheet} = heroWith("2024", [spell("Spirit Guardians", "XPHB"), spell("Hex", "XPHB")], [["spirit guardians|xphb"], ["hex|xphb", "hits"]]);
	assert.deepEqual(sheet.spellEffects.map(({name, harmful}) => [name, harmful]), [["Spirit Guardians", true], ["Hex", false]]);
});

test("Hunter's Mark gives the extra damage and the note, in both rules", () => {
	for (const [ruleset, source] of RULES) {
		const {sheet, char, idx} = heroWith(ruleset, [spell("Hunter's Mark", source)], [[named("Hunter's Mark", source)]]);
		assert.equal(adjustRoll({expression: "1d8", tags: ["damage"]}, sheet.rollMods).expression, "1d8+1d6", ruleset);
		assert.deepEqual(addedDice(sheet.rollMods, d20Tags.damage), [{name: "Hunter's Mark", dice: "+1d6", note: "marked"}]);
		assert.ok(sheet.rollNotes.some(({name, targets}) => name === "Hunter's Mark" && targets.includes("skill.survival")));
		assert.equal(activeSpellEffects(char.state, idx)[0].name, "Hunter's Mark");
	}
});

const read = (text, more) => spellValues({...spell("Glow", "HB", [text].flat()), ...more});

test("the text of a spell can weaken, and such a spell is not for the caster", () => {
	const slime = read("On a failed save, the target's speed is halved, and it takes a -2 penalty to AC and Dexterity saving throws until the spell ends.");
	assert.deepEqual([slime.values.rules, slime.changes.map(({target, value}) => [target, value]), slime.harmful], [[{speedTimes: 0.5}], [["ac", -2], ["save.dex", -2]], true]);
	assert.deepEqual(read("For the duration, the target subtracts 1d4 from its attack rolls.").changes.map(({dice}) => dice), ["-1d4", "-1d4"]);
	assert.equal(read("For the duration, the target gains a +1 bonus to AC.").harmful, undefined);
});

test("what ends at the next turn, or is for one roll, is no effect of a longer spell", () => {
	for (const text of [
		"As an action, the target has advantage on attack rolls until the end of its next turn.",
		"The target gains a +2 bonus to the attack roll.",
		"With at least one stone in the air, you have half cover.",
	]) assert.equal(read(text), null, text);
	const round = [{type: "timed", duration: {type: "round", amount: 1}}];
	assert.deepEqual(read("Until the start of your next turn, you have a +5 bonus to AC.", {duration: round}).values.rules, [{ac: 5}]);
});

test("cover, dice for hits and notes come from the text, and the rolls of enemies do not", () => {
	assert.deepEqual(read("While the mote is present, you have half cover.").values.rules, [{cover: "half"}]);
	assert.deepEqual(read("For the duration, your weapon attacks deal an extra {@damage 1d4} fire damage.").changes, [{target: "damage", dice: "1d4"}]);
	const [note] = read("For the duration, the target has advantage on saving throws against being charmed.").values.notes;
	assert.deepEqual([note.kind, note.targets, note.condition], ["advantage", ["save"], "against being charmed"]);
	assert.equal(read("For the duration, creatures have disadvantage on attack rolls against the target."), null);
});

test("the cover of a spell and the cover of the player do not add up, and a spell can make jumps longer", () => {
	for (const [ruleset, source] of RULES) {
		const spells = [spell("Moss Wall", source, ["For the duration, you have half cover."]), spell("Flea Legs", source, ["The target's jump distance is tripled until the spell ends."])];
		const {sheet: off} = heroWith(ruleset, spells);
		const {sheet, char, idx} = heroWith(ruleset, spells, [[named("Moss Wall", source)], [named("Flea Legs", source)]]);
		const both = evaluate({...char, state: {...char.state, cover: "half"}}, idx).sheet;
		assert.deepEqual([sheet.ac.value - off.ac.value, both.ac.value - off.ac.value, sheet.cover.by], [2, 2, "Moss Wall"], ruleset);
		assert.deepEqual([off.jumps.long.run, sheet.jumps.long.run], [10, 30]);
		assert.deepEqual(sheet.spellEffects.map(({gives}) => gives), [[{kind: "cover", value: "half"}], [{kind: "jumpTimes", value: 3}]]);
	}
});

test("the stages of a curse are options, not one sum", () => {
	const stage = (n, ability) => ({type: "entries", name: `Stage ${n}`, entries: [`The target has disadvantage on ${ability} saving throws.`]});
	const curse = read(["The target is cursed.", stage(1, "Strength"), stage(2, "Dexterity")]);
	assert.deepEqual([curse.changes, curse.options.map(({label}) => label)], [[], ["Stage 1", "Stage 2"]]);
});

test("Silence protects from thunder in both rules, and only the Friends of the 2014 rules helps with checks", () => {
	for (const [ruleset, source] of RULES) {
		const {sheet, idx} = heroWith(ruleset, [spell("Silence", source), spell("Friends", source)], [[named("Silence", source)]]);
		assert.deepEqual(sheet.immune, ["thunder"], ruleset);
		assert.equal(offeredSpellEffects(idx, ruleset).some(({name}) => name === "Friends"), ruleset === "2014");
	}
});

test("the extra damage of a mark in homebrew names its target too, and the one for all attacks has no note", () => {
	const [mark] = read("Until the spell ends, you deal an extra {@damage 1d8} cold damage to the target whenever you hit it with a weapon attack.").changes;
	assert.deepEqual(mark, {target: "damage", dice: "1d8", note: "marked"});
	assert.equal(read("For the duration, you deal an extra {@damage 1d8} cold damage when you hit with a weapon attack.").changes[0].note, undefined);
});

test("what weakens the target does not count for the caster of the same spell", () => {
	const leech = read("On a failed save, the creature takes a -2 penalty to AC and you gain a +2 bonus to AC for the duration of the spell.");
	assert.deepEqual([leech.values, leech.changes, leech.harmful], [{rules: [{ac: 2}]}, [], undefined]);
	const duel = read("For the duration, you gain a +2 bonus to AC, the target has disadvantage on attack rolls against creatures other than you, and the first time the target flees, they must succeed on a Charisma saving throw.");
	assert.deepEqual(duel.values, {rules: [{ac: 2}]});
	// One creature can have both.
	const bone = read("For the duration, the target's speed is halved, and it has resistance to piercing damage.");
	assert.deepEqual(bone.values, {resist: ["piercing"], rules: [{speedTimes: 0.5}]});
});

test("an effect that goes on in the next sentence ends at the next turn too", () => {
	const mist = "must succeed on a Charisma saving throw or be sad until the end of its next turn. An affected creature's speed is halved, and it has disadvantage on attack rolls.";
	assert.equal(read(`Each creature in the mist ${mist}`), null);
	assert.equal(read("Each target can be affected for the duration. An affected target's speed is halved.").values.rules[0].speedTimes, 0.5);
});

test("a form that the data has inside the other one is an option of its own", () => {
	const warrior = {type: "entries", name: "Red Form", entries: ["You gain a +1 bonus to AC."]};
	const scholar = {type: "entries", name: "Blue Form", entries: ["You have advantage on Wisdom saving throws.", warrior]};
	const {values, changes, options} = read(["You choose one of the following forms: Blue Form or Red Form.", scholar]);
	assert.deepEqual([values, changes, options.map(({label}) => label)], [{}, [], ["Blue Form", "Red Form"]]);
});

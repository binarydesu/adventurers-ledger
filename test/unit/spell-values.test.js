// The effect of a spell that is not in the list: the app reads it from the text of the spell. All texts are made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureData} from "../helpers/keeper.mjs";
import {spellValues} from "../../shared/engine/spell-values.js";
import {offeredSpellEffects, putSpellEffect} from "../../shared/engine/spell-effects.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {SPELL_EFFECTS} from "../../shared/engine/curated.js";
import {newCharacter, newState, validateState} from "../../shared/character.js";

const HOUR = [{type: "timed", duration: {type: "hour", amount: 1}, concentration: true}];
const spell = (name, entries, more = {}) => ({name, source: "HB", level: 1, school: "A", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "touch"}},
	components: {v: true}, duration: HOUR, entries: [entries].flat(), ...more});
const read = (entries, more) => spellValues(spell("Glow", entries, more));

/** A sheet with these spells in the data and on the character. */
function sheetWith (spells, {ruleset = "2024", char = {}, on = {}} = {}) {
	const data = fixtureData();
	data.spell.push(...spells);
	const idx = createIndex(data);
	const effects = Object.fromEntries(Object.entries(on).map(([key, choice]) => [key, choice ? {choice} : {}]));
	const state = validateState({...newState(), spellEffects: effects});
	return {idx, sheet: evaluate({...newCharacter({ruleset, name: "Hero"}), ...char, state}, idx).sheet};
}

test("the text of a spell gives what its target has", () => {
	assert.deepEqual(read("You touch a willing creature. Until the spell ends, the target gains a +2 bonus to AC, and its speed increases by 10 feet.").values, {rules: [{ac: 2}, {speed: 10}]});
	assert.deepEqual(read("For the duration, the target has resistance to cold damage and has advantage on Strength saving throws."), {
		...read("For the duration, the target has resistance to cold damage."), changes: [{target: "save.str", mode: "advantage"}],
	});
});

test("a spell without a lasting effect, or with one for somebody else, has none", () => {
	for (const text of [
		"The target takes 2d6 cold damage.",
		"You summon a wolf. It has resistance to cold damage.",
		"The floor moves with you, is 2 inches thick, and is immune to acid damage.",
		"Each creature in the area that fails its save has its speed halved.",
	]) assert.equal(read(text), null, text);
	assert.equal(read("The target gains a +2 bonus to AC.", {duration: [{type: "instant"}]}), null);
	assert.equal(spellValues(undefined), null);
});

test("the creature can hold an object, stand in a place or be \"it\" in the next sentence", () => {
	const modes = text => read(text).changes.map(({target, mode}) => `${mode} ${target}`);
	assert.deepEqual(modes("Any creature holding the pebble has Advantage on Charisma checks."), ["advantage check.cha"]);
	assert.deepEqual(modes("A creature holding the pebble has Advantage on Strength checks and on Strength saving throws."), ["advantage check.str", "advantage save.str"]);
	assert.deepEqual(modes("You can choose yourself or a willing creature within 30 feet of yourself to have Advantage on Dexterity (Stealth) checks."),
		["advantage skill.stealth"]);
	assert.deepEqual(modes("While another creature carries the pebble, that creature has Advantage on Charisma checks."), ["advantage check.cha"]);
	assert.deepEqual(read("Creatures in the sphere (including you) can't gain moss levels and have immunity to necrotic damage.").values, {immune: ["necrotic"]});
	assert.deepEqual(read("The target has resistance to cold damage. In addition, it has a Fly Speed of 30 feet.").values,
		{resist: ["cold"], speeds: [{mode: "fly", feet: 30}]});
	assert.deepEqual(read("You touch a willing creature. It grows green fins and gains a swimming speed equal to its walking speed.").values, {speeds: [{mode: "swim", feet: null}]});
});

test("a bonus in other words, and a sentence without a period in front of the next one, count", () => {
	assert.deepEqual(read("Until the spell ends, the target gains a +1 bonus to AC As a bonus action, it can take the Dash action.").values, {rules: [{ac: 1}]});
	const veil = read("The target gains a +1 bonus to their armor class and makes Stealth checks with advantage for the duration of the spell.");
	assert.deepEqual([veil.values, veil.changes], [{rules: [{ac: 1}]}, [{target: "skill.stealth", mode: "advantage"}]]);
	assert.deepEqual(read("Increase your Speed by 20 feet.").values, {rules: [{speed: 20}]});
	assert.deepEqual(read("The target's Speed doubles, and creatures that make Opportunity Attacks against the target have Disadvantage.").values, {rules: [{speedTimes: 2}]});
});

test("options never come together, also when nobody named them", () => {
	const picks = {type: "list", items: ["{@b Bat.} You gain {@sense blindsight} out to 10 feet.", "{@b Owl.} You gain {@sense darkvision} out to 60 feet."]};
	const {values, options} = read(["Choose one of the following options.", picks]);
	assert.deepEqual([values, options.map(({label}) => label)], [{}, ["Bat", "Owl"]]);
	const list = {type: "list", items: ["You sprout wings. You gain a flying speed of 30 feet.", "You gain a swimming speed of 30 feet."]};
	assert.equal(read(["You can select one of the following properties:", list]), null);
	assert.equal(read(["You gain the following benefits:", list]).values.speeds.length, 2);
	assert.equal(read("Choose a type of damage among the following: acid, cold, or fire. The target has resistance to the chosen damage type.").options.length, 3);
});

test("a spell of homebrew stands in the list of effects and changes the sheet, in both rules", () => {
	const bark = spell("Moss Coat", "Until the spell ends, the target has resistance to cold damage and gains a +1 bonus to AC.");
	for (const ruleset of ["2014", "2024"]) {
		const {idx, sheet} = sheetWith([bark], {ruleset});
		assert.ok(offeredSpellEffects(idx, ruleset).some(({key}) => key === "moss coat|hb"), ruleset);
		const on = sheetWith([bark], {ruleset, on: {"moss coat|hb": null}}).sheet;
		assert.deepEqual([on.resist, on.ac.value - sheet.ac.value], [["cold"], 1], ruleset);
		assert.deepEqual(on.spellEffects.map(({name, gives}) => [name, gives.map(({kind}) => kind)]), [["Moss Coat", ["resist", "ac"]]]);
	}
});

test("the list of effects has only allowed books and the own version of the rules", () => {
	const bark = (source, name = "Moss Coat") => ({...spell(name, "Until the spell ends, the target gains a +1 bonus to AC."), source});
	const data = fixtureData();
	data.sources = [...(data.sources || []), {id: "OLD", edition: "2014"}, {id: "NEW", edition: "2024"}, {id: "HB", homebrew: true}];
	data.spell.push(bark("OLD"), bark("NEW"), bark("HB", "Bark Coat"), bark("PHB", "Shield"), bark("XPHB", "Shield"), bark("HB", "Shield"));
	const idx = createIndex(data);
	const made = new Set(["moss coat", "bark coat", "shield"]);
	const keysOf = (ruleset, policy) => offeredSpellEffects(idx, ruleset, policy).map(({key}) => key).filter(key => made.has(key.split("|")[0]));
	const only = (...list) => ({mode: "whitelist", list});
	for (const [ruleset, own, handbook] of [["2014", "old", "phb"], ["2024", "new", "xphb"]]) {
		assert.deepEqual(keysOf(ruleset), ["bark coat|hb", `moss coat|${own}`, `shield|${handbook}`], ruleset);
		assert.deepEqual(keysOf(ruleset, only(own)), [`moss coat|${own}`], ruleset);
		// The version of a homebrew book counts when the book of the rules is not allowed.
		assert.deepEqual(keysOf(ruleset, only("HB")), ["bark coat|hb", "shield|hb"], ruleset);
		assert.deepEqual(keysOf(ruleset, {mode: "blacklist", list: ["HB"]}), [`moss coat|${own}`, `shield|${handbook}`], ruleset);
	}
});

test("a spell with a choice needs one of its options", () => {
	const ward = spell("Ward", "For the duration, the target has resistance to one damage type of your choice: acid, cold, or fire.");
	const {idx} = sheetWith([ward]);
	const row = offeredSpellEffects(idx, "2024").find(({key}) => key === "ward|hb");
	assert.deepEqual(row.options.map(({value}) => value), ["acid", "cold", "fire"]);
	const resist = choice => sheetWith([ward], {on: {"ward|hb": choice}}).sheet.resist;
	assert.deepEqual([resist("cold"), resist("lies"), resist(null)], [["cold"], [], []]);
	const state = {};
	putSpellEffect(state, "ward|hb", "fire");
	assert.deepEqual(state.spellEffects, {"ward|hb": {choice: "fire"}});
});

test("the list has the numbers of spells such as Haste, Barkskin and Mage Armor in each version", () => {
	const names = {haste: "Haste", barkskin: "Barkskin", "mage armor": "Mage Armor", stoneskin: "Stoneskin"};
	const spells = Object.entries(names).flatMap(([, name]) => ["PHB", "XPHB"].map(source => ({...spell(name, "Text."), source})));
	const values = (key, ruleset) => {
		assert.ok(SPELL_EFFECTS[key], key);
		const {sheet} = sheetWith(spells, {ruleset, on: {[key]: null}});
		return {ac: sheet.ac.value, walk: sheet.speed.walk, resist: sheet.resist};
	};
	for (const [ruleset, source, bark] of [["2014", "phb", 16], ["2024", "xphb", 17]]) {
		const none = sheetWith(spells, {ruleset}).sheet;
		assert.deepEqual(values(`haste|${source}`, ruleset), {ac: none.ac.value + 2, walk: none.speed.walk * 2, resist: []});
		assert.equal(values(`barkskin|${source}`, ruleset).ac, bark);
		assert.equal(values(`mage armor|${source}`, ruleset).ac, 13);
		assert.match(values(`stoneskin|${source}`, ruleset).resist.join(), /slashing/);
	}
});

test("both versions of a spell in the list change the same kind of values", () => {
	const book = {"2014": "PHB", "2024": "XPHB"};
	for (const ruleset of ["2014", "2024"]) {
		const on = (name, choice = null, more = {}) => {
			const others = Object.keys(more).map(other => spell(other, ["Words."], {source: book[ruleset]}));
			const keys = Object.fromEntries([[name, choice], ...Object.entries(more)].map(([one, pick]) => [`${one}|${book[ruleset]}`.toLowerCase(), pick]));
			return sheetWith([spell(name, ["Words."], {source: book[ruleset]}), ...others], {ruleset, on: keys}).sheet;
		};
		const [plain, slow] = [sheetWith([], {ruleset}).sheet, on("Slow")];
		assert.deepEqual([slow.ac.value, slow.speed.walk], [plain.ac.value - 2, plain.speed.walk / 2], ruleset);
		assert.ok(slow.speedParts.some(({name}) => name === "Slow"), "the sheet says why");
		assert.equal(on("Slow", null, {Haste: null}).speed.walk, plain.speed.walk);
		assert.deepEqual(on("Aura of Purity").resist, ["poison"]);
		const targets = sheet => sheet.rollMods.filter(({mode}) => mode === "disadvantage").flatMap(mod => mod.targets);
		assert.deepEqual([targets(on("Hex", "wis")), targets(on("Bestow Curse", "str"))], [["check.wis"], ["check.str", "save.str"]]);
		const feast = on("Heroes' Feast");
		assert.deepEqual([feast.immune, feast.resist], ruleset === "2014" ? [["poison"], []] : [[], ["poison"]]);
	}
	const old = name => sheetWith([spell(name, ["Words."], {source: "PHB"})], {ruleset: "2014", on: {[`${name.toLowerCase()}|phb`]: null}}).sheet;
	assert.deepEqual([old("Mind Blank").immune, old("Aura of Life").resist, old("True Seeing").senses.truesight], [["psychic"], ["necrotic"], 120]);
});

test("the text says how long an effect lasts when the data calls it special or instantaneous", () => {
	const SPECIAL = {duration: [{type: "special"}]};
	assert.deepEqual(read("You have advantage on Dexterity saving throws. The blessing ends after 10 minutes.", SPECIAL).changes, [{target: "save.dex", mode: "advantage"}]);
	assert.deepEqual(read("While the spell lasts, you have advantage on Dexterity checks and Dexterity saves.", {duration: [{type: "instant"}]}).changes,
		[{target: "check.dex", mode: "advantage"}, {target: "save.dex", mode: "advantage"}]);
	assert.equal(read("You have advantage on Dexterity saving throws.", {duration: [{type: "instant"}]}), null);
	assert.deepEqual(read("For the duration of the spell, you gain a flying speed of 60 feet and a new attack action: Moss Breath.").values, {speeds: [{mode: "fly", feet: 60}]});
});

test("a spell gives immunity to all damage but some types", () => {
	for (const text of ["The target is immune to all damage types except psychic.", "Choose a creature you can see. It is immune to all damage types except psychic.",
		"You have immunity to all damage except psychic damage."]) assert.deepEqual(read(text).values, {immune: ["all damage except psychic"]}, text);
	assert.deepEqual(read("You have immunity to all damage.").values, {immune: ["all damage"]});
	// A feature in the same words, in both rules.
	for (const ruleset of ["2014", "2024"]) {
		const ward = spell("Ward", "The target is immune to all damage types except psychic.");
		assert.deepEqual(sheetWith([ward], {ruleset, on: {"ward|hb": null}}).sheet.immune, ["all damage except psychic"]);
	}
});

test("a bonus to the AC against some attackers is a note", () => {
	assert.deepEqual(read("You gain a +2 Bonus to your AC against attacks made by Large creatures, and you do not provoke attacks from them.").values, {
		notes: [{targets: ["ac"], kind: "bonus", value: 2, condition: "against attacks made by large creatures"}],
	});
});

test("when the caster gets worse and the other creature better, the better half is the effect", () => {
	const found = read("While another creature carries the oak, that creature has Advantage on D20 Tests, and you have Disadvantage on D20 Tests.");
	assert.equal(found.harmful, undefined);
	assert.ok(found.changes.length && found.changes.every(({mode}) => mode === "advantage"));
});

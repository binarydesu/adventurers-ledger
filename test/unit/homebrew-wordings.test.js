// Wordings that homebrew uses for critical hits, vulnerabilities and bonuses. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {criticalExtras, deathSaveCritical} from "../../shared/engine/critical-rolls.js";
import {criticalRuleOf, criticalRules} from "../../shared/engine/text-criticals.js";
import {d20Tags, rollReasons} from "../../shared/engine/roll-mods.js";
import {stripTags} from "../../shared/util.js";
import {keeperCase, runKeeper} from "../helpers/keeper.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";

const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const sheetOf = (ruleset, options) => runKeeper({ruleset, ...options}).sheet;
const effectsOf = features => features.flatMap(named => criticalRules(named.entries).map(rule => ({rule, named})));
const list = (...items) => ({type: "list", items});
const block = (name, ...entries) => ({type: "entries", name, entries});

test("other words for the additional dice of a critical hit", () => {
	const countOf = sentence => criticalRuleOf(sentence)?.criticalDice.count ?? null;
	assert.equal(countOf("You now roll three additional weapon damage dice when determining the extra damage for a critical hit with a melee attack."), 3);
	assert.equal(countOf("When you score a critical hit with a weapon, you add an additional damage die."), 1);
	assert.equal(countOf("When you critically hit a creature with a melee weapon attack, you can roll one of the weapon's damage dice one additional time and add it to the damage."), 1);
	assert.equal(countOf("Starting at 9th level when you score a critical hit with a melee attack, you can roll two additional damage dice."), 2);
	assert.equal(countOf("While wearing this charm, you can roll one additional weapon damage die when determining the extra damage for a critical hit with a melee attack."), 1);
	assert.equal(countOf("When you score a critical hit with a weapon attack, you can roll one of the weapon's damage dice an additional time and add it if the target is prone."), null);
	const {criticalDice: withStrike} = criticalRuleOf("When you score a critical hit on an attack roll made with a weapon or an unarmed strike, you can roll two additional damage dice and add them to the total damage dealt.");
	assert.deepEqual([withStrike.count, /unarmed/.test(withStrike.attack)], [2, true]);
});

test("a feature that the player picks from a list gives no dice by itself", () => {
	const savage = "When you score a critical hit with a melee weapon attack, you can roll one additional weapon damage die.";
	const named = [{name: "Mixed Blood", entries: ["Choose three Mixed Blood traits from the list below.", list({type: "item", name: "Savage", entries: [savage]})]}];
	assert.deepEqual(criticalExtras(effectsOf(named)), []);
	assert.deepEqual(criticalExtras(effectsOf([{name: "Gifts", entries: ["You can choose two of the following features and one more at 7th level.", list(savage)]}])), []);
	assert.equal(criticalExtras(effectsOf([{name: "Gifts", entries: ["You have the following features.", list(savage)]}])).length, 1);
});

test("other words for a lower number that counts as a 20 on a death save", () => {
	const fromOf = text => deathSaveCritical(effectsOf([{name: "Back Again", entries: [text]}])).from;
	assert.equal(fromOf("When you roll a death saving throw, you can treat a roll of 18 as if you rolled a 20 on the die."), 18);
	assert.equal(fromOf("When you make death saving throws a 17 or better counts as if you had rolled a natural 20."), 17);
	assert.equal(fromOf("When you fail a death saving throw, you can choose to instead treat the result as if it were a 20."), 20);
});

both("an item gives the additional dice while it is in use", ruleset => {
	const belt = {name: "Boar Belt", entries: ["While wearing this belt, you can roll one additional weapon damage die when determining the extra damage for a critical hit with a melee attack."]};
	const extrasOf = equipped => {
		const {char, idx} = keeperCase({ruleset, items: [belt, {name: "Club", type: "M", weapon: true, dmg1: "1d4", dmgType: "B", weaponCategory: "simple"}]});
		char.inventory[0].equipped = equipped;
		return evaluate(char, idx).sheet.attacks.find(one => one.name === "Club").criticalDice;
	};
	assert.deepEqual(extrasOf(true), [{name: "Boar Belt", count: 1}]);
	assert.equal(extrasOf(false), undefined);
});

both("a vulnerability in the text of a trait is on the sheet with its name", ruleset => {
	const vulnerableOf = (text, more = {}) => sheetOf(ruleset, {species: {entries: [block("Dry Bark", text)], ...more}}).defenseSources.vulnerable;
	assert.deepEqual(vulnerableOf("You are vulnerable to fire damage."), {fire: ["Dry Bark"]});
	assert.deepEqual(vulnerableOf("You have vulnerability to fire damage, and cannot regain hit points in the rain."), {fire: ["Dry Bark"]});
	assert.deepEqual(vulnerableOf("You are vulnerable to fire damage.", {vulnerable: ["fire"]}), {fire: ["Folk"]});
	assert.deepEqual(vulnerableOf("You have vulnerability to fire damage until you finish a long rest."), {});
});

both("a trait with a vulnerability and a resistance gives both", ruleset => {
	const text = "You are vulnerable to bludgeoning damage, but resistant to slashing and piercing damage.";
	const {defenseSources: {resist, vulnerable}} = sheetOf(ruleset, {features: [{name: "Bones", entries: [text]}]});
	assert.deepEqual({resist, vulnerable}, {resist: {slashing: ["Bones"], piercing: ["Bones"]}, vulnerable: {bludgeoning: ["Bones"]}});
});

both("a vulnerability of an item counts while it is in use", ruleset => {
	const vulnerableOf = item => sheetOf(ruleset, {items: [{name: "Night Blade", ...item}]}).defenseSources.vulnerable;
	assert.deepEqual(vulnerableOf({entries: ["While wearing this belt, you have immunity to cold damage but you are vulnerable to fire damage."]}), {fire: ["Night Blade"]});
	const radiant = {vulnerable: ["radiant"]};
	assert.deepEqual(vulnerableOf({...radiant, entries: ["You have vulnerability to radiant damage while you're attuned to this weapon."]}), {radiant: ["Night Blade"]});
	assert.deepEqual(vulnerableOf({...radiant, entries: ["As long as you remain cursed, you have {@variantrule Vulnerability|XPHB} to Radiant damage."]}), {radiant: ["Night Blade"]});
	assert.deepEqual(vulnerableOf({...radiant, entries: ["When you drink this, you have vulnerability to radiant damage for 1 hour."]}), {});
});

both("a brew that the player learns is no lasting value", ruleset => {
	const brews = [block("Ember", "You have resistance to cold damage, and you have vulnerability to fire damage.")];
	const learned = sheetOf(ruleset, {features: [{name: "Brews", entries: ["You can learn a brew when you meet its prerequisites.", ...brews]}]});
	assert.deepEqual([learned.defenseSources.vulnerable, learned.defenseSources.resist], [{}, {}]);
});

both("a bonus of an effect that the player starts is no note, and one for each of something has its words", ruleset => {
	const notesOf = (...entries) => (sheetOf(ruleset, {features: [{name: "Focus", entries}]}).rollNotes || []).filter(note => note.kind === "bonus");
	assert.equal(notesOf("You gain a +2 bonus to saving throws against spells.").length, 1);
	assert.deepEqual(notesOf("Each time you cast a cantrip on a friend, you gain a +1 bonus to ability checks to a maximum of +3."), []);
	assert.deepEqual(notesOf("For each broken curse, you gain a +1 bonus to any attack roll you make.").map(note => note.condition), ["for each broken curse"]);
	assert.deepEqual(notesOf("You can use a bonus action to focus. When you do, you gain the following benefits for the next minute:", list("You gain a +1 bonus to saving throws against spells.")), []);
	assert.deepEqual(notesOf("You mark one creature, gaining the following effects:", list("You gain a +2 bonus to attack rolls against the target."), "This effect lasts up to 8 hours."), []);
	const form = "As a bonus action, you can expend one use of your Wild Shape feature to become a tree, gaining the option's benefits:";
	assert.deepEqual(notesOf(form, block("Oak", "You gain a +1 bonus to saving throws against spells.")), []);
});

both("the note of a weapon says that it is about this weapon", ruleset => {
	const {rollNotes} = sheetOf(ruleset, {items: [{name: "Wyrm Club", type: "M", weapon: true, dmg1: "1d4", dmgType: "B", weaponCategory: "simple", entries: ["You gain a +4 bonus to attack rolls against dragons."]}]});
	assert.equal(rollNotes.find(note => note.kind === "bonus").condition, "with this weapon against dragons");
});

both("a bonus counts when the text says the use of the item behind the checks", ruleset => {
	const partOf = (text, read) => read(sheetOf(ruleset, {items: [{name: "Moss Hood", entries: [text]}]})).parts.some(part => part.name === "Moss Hood");
	const hood = "You gain a +2 bonus to any Dexterity ({@skill Stealth}) or Wisdom ({@skill Perception}) checks you make while wearing the hood.";
	assert.ok(partOf(hood, sheet => sheet.skills.stealth) && partOf(hood, sheet => sheet.skills.perception));
	assert.ok(!partOf(hood, sheet => sheet.skills.arcana));
	assert.ok(partOf("You gain a +1 bonus to Dexterity ({@skill Sleight of Hand}) checks made while wearing this bag.", sheet => sheet.skills["sleight of hand"]));
	const sickle = "You gain a +1 bonus to any Intelligence check or Intelligence saving throw you make while attuned to the sickle.";
	assert.ok(partOf(sickle, sheet => sheet.skills.arcana) && partOf(sickle, sheet => sheet.saves.int));
	assert.ok(!partOf(sickle, sheet => sheet.saves.wis));
});

test("a quick reference shows its own text", () => {
	assert.equal(stripTags("in {@quickref Vision and Light||2||dim light}"), "in dim light");
	assert.equal(stripTags("{@quickref Cover||3}"), "Cover");
});

both("a lasting disadvantage of a text counts, and the roll names it", ruleset => {
	const {rollMods, rollNotes} = sheetOf(ruleset, {features: [{name: "Stiff Joints", entries: ["You have disadvantage on Dexterity saving throws."]}]});
	assert.deepEqual(rollReasons(rollMods, d20Tags.save("dex")).disadvantage.map(one => one.name), ["Stiff Joints"]);
	assert.equal(rollNotes, undefined);
});

both("a disadvantage under a condition is a note", ruleset => {
	const notesOf = text => sheetOf(ruleset, {features: [{name: "Pale Eyes", entries: [text]}]}).rollNotes;
	assert.deepEqual(notesOf("When you stand in sunlight, you have disadvantage on attack rolls."),
		[{name: "Pale Eyes", targets: ["attack", "spellAttack"], kind: "disadvantage", condition: "when you stand in sunlight"}]);
	assert.deepEqual(notesOf("When you roll the die, you have disadvantage on Dexterity saving throws until the end of your next turn."),
		[{name: "Pale Eyes", targets: ["save.dex"], kind: "disadvantage", condition: "until the end of your next turn, when you roll the die"}]);
});

both("advantage and disadvantage in one sentence both count", ruleset => {
	const sheet = text => sheetOf(ruleset, {items: [{name: "Bark Staff", entries: [text]}]});
	const {rollNotes} = sheet("You have advantage on attack rolls against ghosts, but you have disadvantage on saving throws against spells from plants.");
	assert.deepEqual(rollNotes.map(({kind, condition}) => [kind, condition]), [["advantage", "against ghosts"], ["disadvantage", "against spells from plants"]]);
	const both2 = sheet("You have advantage on Strength checks and disadvantage on Dexterity checks when you stand in the rain.").rollNotes;
	assert.deepEqual(both2.map(({kind, condition}) => [kind, condition]), [["advantage", "when you stand in the rain"], ["disadvantage", "when you stand in the rain"]]);
});

both("an effect for the next hour ends with its paragraph, and a brew gives no advantage", ruleset => {
	const shroud = {name: "Gray Shroud", entries: ["For the next hour, you have disadvantage on all attack rolls.", block("Calm", "You have advantage on death saving throws.")]};
	assert.deepEqual(sheetOf(ruleset, {items: [shroud]}).rollMods.map(({mode, name}) => [mode, name]), [["advantage", "Gray Shroud"]]);
	const brews = {name: "Brews", entries: ["You can learn a brew when you meet its prerequisites.", block("Wit", "You have advantage on Intelligence checks.")]};
	assert.deepEqual(sheetOf(ruleset, {features: [brews]}).rollMods, []);
});

const switchNames = sheet => (sheet.states || []).map(({name}) => name);

both("what only others suffer is no switch of the character", ruleset => {
	const sheet = text => sheetOf(ruleset, {features: [{name: "Loud Cry", entries: [text]}]});
	assert.deepEqual(switchNames(sheet("Each creature near you that can hear you must succeed on a Wisdom saving throw or fall over and have disadvantage on attack rolls until the end of your next turn.")), []);
	assert.deepEqual(switchNames(sheet("On a failed save they take 2d6 cold damage and have disadvantage on Wisdom saving throws for 1 minute.")), []);
	assert.deepEqual(switchNames(sheet("For the duration, friendly creatures in the field feel quick and gain a +2 bonus to AC.")), []);
	assert.deepEqual(switchNames(sheet("For 1 minute, you grow and have disadvantage on Dexterity saving throws.")), ["Loud Cry"]);
	assert.deepEqual(switchNames(sheet("Both you, and friendly creatures near you, have advantage on Dexterity saving throws for the next minute.")), ["Loud Cry"]);
});

both("the list below an action does not count all the time", ruleset => {
	const {rollMods} = sheetOf(ruleset, {features: [{name: "Stone Pose", entries: ["As an action, you stand still and gain the following effects:", list("You have disadvantage on Dexterity saving throws.")]}]});
	assert.deepEqual(rollMods, []);
});

both("the words in front of an advantage are its condition", ruleset => {
	const {rollNotes, rollMods} = sheetOf(ruleset, {features: [{name: "Old Feud", entries: ["Against giants, you gain advantage on Charisma checks and suffer disadvantage on Wisdom checks."]}]});
	assert.deepEqual(rollMods, []);
	assert.deepEqual(rollNotes.map(({kind, condition}) => [kind, condition]), [["advantage", "against giants"], ["disadvantage", "against giants"]]);
});

both("an effect for the next minute goes on in a paragraph that adds to it", ruleset => {
	const grow = {name: "Grow", entries: ["For the next minute, your size doubles.", "Additionally, you have advantage on Strength checks."]};
	const sheet = sheetOf(ruleset, {features: [grow]});
	assert.deepEqual([sheet.rollMods, switchNames(sheet)], [[], ["Grow"]]);
});

both("a mutagen is a switch, with its side effect", ruleset => {
	const {char, idx} = keeperCase({ruleset});
	const brew = {name: "Keen Brew", source: "HB", featureType: ["Mutagen"], entries: ["You have advantage on Charisma checks. As a side effect, you gain disadvantage on Wisdom checks."]};
	idx.optionalfeatures.set("keen brew|hb", brew);
	char.pools = {"extra:options": ["keen brew|hb"]};
	const {sheet} = evaluate(char, idx);
	assert.deepEqual([sheet.rollMods, switchNames(sheet)], [[], ["Keen Brew"]]);
	char.state.modes = {[sheet.states[0].id]: "on"};
	assert.deepEqual(evaluate(char, idx).sheet.rollMods.map(({mode, name}) => [mode, name]), [["advantage", "Keen Brew"], ["disadvantage", "Keen Brew"]]);
});

both("advantage that counts only while something is so is a note", ruleset => {
	const sheet = text => sheetOf(ruleset, {features: [{name: "Dusk Eyes", entries: [text]}]});
	const notesOf = text => (sheet(text).rollNotes || []).map(({kind, condition}) => [kind, condition]);
	assert.deepEqual(notesOf("You have advantage on Dexterity ({@skill Stealth}) checks while you are in dim light."), [["advantage", "while you are in dim light"]]);
	assert.deepEqual(notesOf("You have disadvantage on attack rolls as long as you stand in sunlight."), [["disadvantage", "as long as you stand in sunlight"]]);
	assert.deepEqual(notesOf("While you glow, your speed increases by 10 feet, and you have advantage on Dexterity saving throws."), [["advantage", "while you glow"], ["bonus", "while you glow"]]);
	assert.deepEqual(notesOf("For 1 minute, you have advantage on attack rolls while you are in dim light."), [["advantage", "while you are in dim light, for 1 minute"]]);
	const bag = {name: "Bag", entries: ["You gain a +1 bonus to Dexterity ({@skill Sleight of Hand}) checks made while wearing this bag."]};
	assert.equal(sheetOf(ruleset, {items: [bag]}).rollNotes, undefined, "a number that counts is no note too");
});

both("a resistance to damage from one source is on the sheet with its words", ruleset => {
	const resistOf = (...entries) => sheetOf(ruleset, {species: {entries: [block("Moss Coat", ...entries)]}}).resist;
	for (const [text, words] of [
		["You have resistance to the damage dealt by traps.", "damage from traps"],
		["You have {@variantrule Resistance|XPHB} to Bludgeoning damage from falling.", "bludgeoning from falling"],
		["You have resistance to damage you take from falling.", "damage from falling"],
		["You are resistant to damage from opportunity attacks.", "damage from opportunity attacks"],
		["You have resistance to all damage from spells.", "damage from spells"],
	]) assert.deepEqual(resistOf(text), [words], text);
	assert.deepEqual(resistOf("You can use your reaction to gain resistance to the damage from that attack."), []);
	assert.deepEqual(resistOf("For 1 minute, you have resistance to damage from spells."), []);
});

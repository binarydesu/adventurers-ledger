// Sentence forms that the books of 2014 use for values, in invented texts. Each form counts in both rules, because a
// character of 2024 can have a feature of an older book, and new books use some of the forms too.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";
import {newState} from "../../shared/character.js";

const ABILITIES = {method: "manual", base: {str: 14, dex: 14, con: 12, int: 10, wis: 16, cha: 8}};
const named = (name, ...entries) => ({name, entries});
const block = (name, ...entries) => ({type: "entries", name, entries});
const charWith = (more = {}) => ({abilities: ABILITIES, ...more});
const switchedOn = (...ids) => ({state: {...newState(), modes: Object.fromEntries(ids.map(id => [`state-${id}`, "on"]))}});

/** One test for each version of the rules. `sheet(options)` is the sheet of a character with these features. */
function inBothRules (name, check) {
	for (const ruleset of ["2014", "2024"]) {
		test(`${name} (${ruleset})`, () => {
			const run = ({char, ...options}) => runKeeper({ruleset, char: charWith(char), ...options});
			check({ruleset, run, sheet: options => run(options).sheet});
		});
	}
}
const partOf = (parts, name) => parts.find(part => part.name === name)?.value;

/* Ability scores */

inBothRules("a feature can raise scores above 20, up to the maximum that its text names", ({ruleset, sheet}) => {
	const strong = {abilities: {method: "manual", base: {...ABILITIES.base, str: 20, con: 20}}};
	const scores = (...entries) => {
		const {str, con} = sheet({features: [entries], char: strong}).scores;
		return [str, con];
	};
	const apart = ["You are the storm. Your Strength and Constitution scores increase by 4. Your maximum for those scores is now 24."];
	const together = ["Your Strength and Constitution scores increase by 4, to a maximum of 25."];
	assert.deepEqual(scores(...(ruleset === "2014" ? apart : together)), [24, 24]);
	assert.deepEqual(scores("Your Strength and Constitution scores increase by 4, to a maximum of 22."), [22, 22]);
	assert.deepEqual(scores("Your Strength score increases by 4."), [20, 20], "no maximum, no increase");
	assert.deepEqual(scores("Choose one of these.", block("Bear", ...together)), [20, 20], "an option that the player may not have");
	assert.deepEqual(scores("At 20th level, your Strength and Constitution scores increase by 4, to a maximum of 25."), [20, 20], "a later level");
	assert.deepEqual(scores("Your Strength score increases by 4 for 1 minute, to a maximum of 25."), [20, 20]);
});

/* Checks and initiative */

inBothRules("a feature adds another ability to the checks that it names, with its name as the reason", ({sheet}) => {
	const charm = sheet({features: [named("Charm", "The woods love you. As a result, whenever you make a Charisma check, you gain a bonus to the check equal to your Wisdom modifier (minimum of +1).")]});
	assert.deepEqual([charm.skills.persuasion.total, charm.skills.deception.total, charm.skills.arcana.total], [2, 2, 0]);
	assert.equal(partOf(charm.skills.persuasion.parts, "Charm"), 3);
	const court = sheet({features: [named("Court", "Whenever you make a Charisma (Persuasion) check, you gain a bonus to the check equal to your Wisdom modifier.")]});
	assert.deepEqual([court.skills.persuasion.total, court.skills.deception.total], [2, -1]);
	const some = sheet({features: ["Whenever you make a Charisma check to calm a beast, you gain a bonus to the check equal to your Wisdom modifier."]});
	assert.equal(some.skills.persuasion.total, -1, "only for some checks");
});

inBothRules("half the proficiency bonus counts for the named abilities without a proficiency", ({sheet}) => {
	const text = rounded => named("Lore", `You can add half your proficiency bonus, rounded ${rounded}, to any Intelligence or Dexterity check you make that doesn't already include your proficiency bonus.`);
	const [down, up] = ["down", "up"].map(rounded => sheet({features: [text(rounded), "You gain proficiency in the Arcana skill."], level: 5}));
	assert.deepEqual([down.skills.history.total, down.skills.arcana.total, down.skills.insight.total], [1, 3, 3]);
	assert.deepEqual([up.skills.history.total, up.initiative], [2, 4]);
	assert.equal(partOf(up.initiativeParts, "Lore"), 2);
});

inBothRules("a bonus to initiative for the character and its friends counts for the character", ({sheet}) => {
	const watch = named("Watch", "You are alert while you aren't incapacitated. When you and any creatures of your choice within 10 feet of you roll initiative, you all gain a bonus to initiative equal to your proficiency bonus.");
	const {initiative, initiativeParts} = sheet({features: [watch], level: 5});
	assert.deepEqual([initiative, partOf(initiativeParts, "Watch")], [5, 3]);
});

inBothRules("a trait that grants the advantage gives the same note as a character that has it", ({sheet}) => {
	const {rollNotes} = sheet({species: {entries: [block("Calm", "Your innate calm grants you advantage on saving throws you make to avoid or end the frightened condition on yourself.")]}});
	assert.deepEqual(rollNotes.map(({name, targets, kind}) => [name, targets, kind]), [["Calm", ["save"], "advantage"]]);
});

/* Armor class, immunities, resistances and languages */

inBothRules("a feat lets the character calculate its armor class without armor", ({ruleset, sheet}) => {
	const change = data => data.feat.push({name: "Scaled", source: "HB", ...(ruleset === "2024" ? {edition: "one", category: "G"} : {}), entries: ["You have these benefits:", {type: "list", items: ["Your scales harden. While you aren't wearing armor, you can calculate your AC as 13 + your Dexterity modifier. You can use a shield and still gain this benefit."]}]});
	assert.equal(sheet({change, char: {pools: {"extra:feats": ["scaled|hb"]}}}).ac.value, 15);
});

inBothRules("a feature that changes the body gives its immunities, whatever a critical hit does", ({sheet}) => {
	const text = "The moss in your body alters you: you can't be blinded, deafened, or poisoned, and any critical hit against you counts as a normal hit instead, unless you're incapacitated.";
	assert.deepEqual(sheet({features: [text]}).conditionImmune, ["blinded", "deafened", "poisoned"]);
});

inBothRules("a trait of the species gives the resistance that only its text has, and a field counts first", ({sheet}) => {
	const entries = [block("Grit", "You have resistance to fire damage and psychic damage.")];
	const {resist, defenseSources} = sheet({species: {entries}});
	assert.deepEqual(resist, ["fire", "psychic"]);
	if (defenseSources) assert.deepEqual(defenseSources.resist.fire, ["Grit"]);
	assert.deepEqual(sheet({species: {entries, resist: ["fire"]}}).resist, ["fire"]);
	assert.deepEqual(sheet({species: {entries: [block("Grit", "When you rage, you have resistance to fire damage.")]}}).resist, []);
});

inBothRules("the kind of the patron, picked with its spells, gives the resistance", ({sheet}) => {
	const text = named("Gift", "You now have resistance to a damage type determined by your patron's kind: bludgeoning (stone), or cold (sea).");
	const change = data => { data.subclass.find(({shortName}) => shortName === "Oak").additionalSpells = ["Stone", "Sea"].map(name => ({name, expanded: {}})); };
	const resist = choices => sheet({sub: [text], change, char: {choices}}).resist;
	assert.deepEqual([resist({}), resist({"sub:oak:spells:alt": 0}), resist({"sub:oak:spells:alt": 1})], [[], ["bludgeoning"], ["cold"]]);
});

inBothRules("a language behind a proficiency or behind a table counts, and one of an option does not", ({sheet}) => {
	const languages = (...entries) => sheet({features: [entries], change: data => { data.language = [...(data.language || []), {name: "Oldspeech", source: "HB"}]; }}).proficiencies.languages.filter(name => name !== "common");
	assert.deepEqual(languages("You gain proficiency with smith's tools, and you learn to speak, read, and write Oldspeech."), ["oldspeech"]);
	assert.deepEqual(languages("You choose one type of beast as your ancestor.", {type: "table", rows: [["Fox", "Fire"]]}, "You can speak, read, and write Oldspeech."), ["oldspeech"]);
	assert.deepEqual(languages("Choose one of these.", block("Fox", "You can speak, read, and write Oldspeech.")), []);
	assert.deepEqual(languages("As an action, you change your mind for 1 hour.", "You can speak, read, and write Oldspeech."), []);
});

/* What the text says about "the paladin" and not about the character */

inBothRules("the aura of a fallen paladin adds to its melee weapons, and its dark form has one use", ({sheet}) => {
	const features = [["Aura of Hate", 1], ["Dread Lord", 1]].map(([name, level]) => ({name, source: "HB", className: "Paladin", classSource: "HB", level, entries: ["The paladin is dark."]}));
	const change = data => {
		data.class.push({name: "Paladin", source: "HB", hd: {number: 1, faces: 10}, proficiency: ["wis"], classFeatures: features.map(f => `${f.name}|Paladin|HB|1`)});
		data.classFeature.push(...features);
	};
	const weapon = {weapon: true, weaponCategory: "simple", dmg1: "1d6"};
	const items = [{...weapon, type: "M", dmgType: "B"}, {...weapon, type: "R", dmgType: "P", range: "80/320"}];
	const {attacks, resources} = sheet({change, items, char: {levels: [{class: "paladin|hb", hp: null}]}});
	const damage = Object.fromEntries(attacks.map(attack => [attack.name, attack.damage]));
	assert.deepEqual(damage, {"Item 0": "1d6+3", "Item 1": "1d6+2", "Unarmed Strike": "3"}, "at least 1, and only for melee weapons");
	assert.equal(partOf(attacks[0].damageParts, "Aura of Hate"), 1);
	assert.deepEqual(resources.filter(({name}) => name === "Dread Lord").map(({max, recharge}) => [max, recharge]), [[1, "long"]]);
});

/* Counters */

inBothRules("each of two spells that a feature casts for free has its own use", ({sheet}) => {
	const cast = (...spells) => named("Brew", `You can cast ${spells.map(name => `{@spell ${name}|hb}`).join(" and ")} without expending a spell slot. Once you cast either spell with this feature, you can't cast that spell with it again until you finish a long rest.`);
	const counters = feature => sheet({features: [feature]}).resources.map(({name, max, recharge}) => [name, max, recharge]);
	assert.deepEqual(counters(cast("fog", "mist")), [["Brew", 2, "long"]]);
	assert.deepEqual(counters(cast("fog", "mist", "rain")), [], "the number is not clear");
});

/* States */

inBothRules("wings that last until the character dismisses them are a switch", ({sheet}) => {
	const wings = named("Wings", "At 1st level, you gain the ability to sprout a pair of wings from your back, gaining a flying speed equal to your current speed. They last until you dismiss them as a bonus action on your turn.");
	assert.equal(sheet({features: [wings]}).speed.fly, undefined);
	assert.equal(sheet({features: [wings], char: switchedOn("wings")}).speed.fly, 30);
});

inBothRules("a speed that the character gives itself for some minutes is a switch", ({sheet}) => {
	const gift = named("Gift", "In addition, as a bonus action, you can give yourself a flying speed of 40 feet that lasts for 10 minutes, during which you can hover.");
	assert.deepEqual([sheet({features: [gift]}).speed.fly, sheet({features: [gift], char: switchedOn("gift")}).speed.fly], [undefined, 40]);
});

inBothRules("a state keeps its value when the sentence goes on with an attack or with others", ({sheet}) => {
	const soul = named("Soul", "Your change lasts for 1 minute. During it, you have a flying speed of 30 feet, and once on each of your turns, you can deal extra radiant damage to one target.");
	assert.equal(sheet({features: [soul], char: switchedOn("soul")}).speed.fly, 30);
	const hunt = named("Hunt", "While shifted, you have advantage on Wisdom checks, and no creature within 30 feet of you can make an attack roll with advantage against you, unless you're incapacitated.");
	const targets = modes => (sheet({features: [hunt], char: modes}).rollMods || []).flatMap(mod => mod.targets);
	assert.deepEqual([targets({}), targets(switchedOn("hunt"))], [[], ["check.wis"]]);
});

inBothRules("a state has the number and the advantage of one sentence", ({sheet}) => {
	const shell = named("Shell", "You can hide in your shell as an action. Until you emerge, you gain a +4 bonus to AC, and you have advantage on Strength and Constitution saving throws.");
	const [off, on] = [{}, switchedOn("shell")].map(char => sheet({features: [shell], char}));
	assert.equal(on.ac.value - off.ac.value, 4);
	assert.deepEqual(on.rollMods.flatMap(mod => mod.targets), ["save.str", "save.con"]);
});

inBothRules("a resistance against damage counts, and an action starts another one for a time", ({sheet}) => {
	const sign = named("Hill Sign", "While wearing or carrying an object that bears this sign, you have advantage on saving throws against being {@condition poisoned}, and you have resistance against poison damage. In addition, you can invoke the sign as a bonus action, gaining resistance to bludgeoning and slashing damage for 1 minute. Once you invoke this sign, you can't do so again until you finish a short or long rest.");
	const [off, on] = [{}, switchedOn("hill-sign")].map(char => sheet({features: [sign], char}));
	assert.deepEqual(off.resist, ["poison"]);
	assert.deepEqual([...on.resist].sort(), ["bludgeoning", "poison", "slashing"]);
});

/* Wordings of partner content and homebrew */

inBothRules("other words for a speed, an immunity, a saving throw, a tool and Expertise", ({sheet, run}) => {
	const own = (...entries) => sheet({features: [named("Gift", ...entries)]});
	const picks = (...entries) => run({features: [named("Gift", ...entries)]}).choices.filter(({id}) => id.includes("text")).map(({options}) => options.length);
	assert.equal(own("You have a climbing speed equal to your base walking speed.").speed.climb, 30);
	assert.deepEqual(own("You cannot be charmed or frightened.").conditionImmune, ["charmed", "frightened"]);
	assert.deepEqual(own("You are immune to poison and disease, no longer need food or water, and can't be aged magically.").immune, ["poison"]);
	assert.deepEqual(own("You and allies within 10 feet of you have immunity to psychic damage.").immune, ["psychic"]);
	assert.deepEqual(own("You gain advantage on Initiative checks.").rollMods.flatMap(mod => mod.targets), ["initiative"]);
	assert.deepEqual(picks("You gain proficiency in one saving throw of your choice that you don't already have."), [5], "without the one of the class");
	assert.deepEqual(picks("You gain proficiency with one of the following: mason's tools, potter's tools, or weaver's tools."), [3]);
	const {arcana} = own("You gain proficiency in the Arcana skill.", "You have expertise in Arcana checks.").skills;
	assert.equal(arcana.prof, 2);
});

/* Backgrounds */

inBothRules("a background gives the tools and languages that only its list has, and a field counts first", ({ruleset, run}) => {
	const line = (name, entry) => ({type: "item", name, entry});
	const withLines = (items, more = {}) => {
		const change = data => {
			data.background.push({name: "Digger", source: "HB", ...(ruleset === "2024" ? {edition: "one"} : {}), skillProficiencies: [{history: true}], entries: [{type: "list", items}], ...more});
			data.language = [...(data.language || []), {name: "Oldspeech", source: "HB"}];
		};
		const {sheet, choices} = run({change, char: {background: {key: "digger|hb"}}});
		const {tools, languages} = sheet.proficiencies;
		return [tools, languages.filter(name => name !== "common"), choices.filter(({id}) => /^bg:.*(?:tool|language)/i.test(id)).map(({count}) => count)];
	};
	assert.deepEqual(withLines([line("Tool Proficiencies:", "Smith's tools"), line("Languages:", "Two of your choice")]), [["smith's tools"], [], [2]]);
	assert.deepEqual(withLines([line("Languages:", "Oldspeech and one other of your choice")]), [[], ["oldspeech"], [1]]);
	assert.deepEqual(withLines([line("Tool Proficiencies:", "One type of gaming set"), line("Languages:", "None")]), [[], [], [1]]);
	assert.deepEqual(withLines([line("Languages:", "Dependent on your guild"), line("Tool Proficiencies:", "Smith's tools")], {toolProficiencies: [{"thieves' tools": true}]}), [["thieves' tools"], [], []]);
});

// Proficiencies and Expertise that a feature of a class or a subclass gives, and names only in its text. All texts are
// invented. The engine reads them from the wording, so homebrew counts as much as the official books.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";

const RULESETS = ["2014", "2024"];
const saves = ({sheet}) => Object.entries(sheet.saves).filter(([, save]) => save.prof).map(([ability]) => ability);
const skills = ({sheet}) => Object.entries(sheet.skills).filter(([, skill]) => skill.prof).map(([name, {prof}]) => (prof === 2 ? `${name} x2` : name));
/** What the character has besides the strength saving throw of the class, which a feature with this text gives. */
function gains (entries, opts = {}) {
	const result = runKeeper({features: [[entries].flat()], ...opts});
	const {armor, weapons, weaponNames, tools} = result.sheet.proficiencies;
	const all = {saves: saves(result).filter(name => name !== "str"), skills: skills(result), armor, weapons, weaponNames, tools};
	return Object.fromEntries(Object.entries(all).filter(([, names]) => names.length));
}
/** The open Choices of a text: [{id, count, options}]. */
const choicesOf = (entries, opts = {}) => runKeeper({features: [[entries].flat()], ...opts}).choices
	.filter(({id}) => id.includes(":text")).map(({id, count, options}) => ({id, count, options: options.map(({value}) => value)}));

/* What a sentence names */

test("a feature of a class or a subclass gives the saving throws that its text names, in both rules", () => {
	for (const ruleset of RULESETS) {
		assert.deepEqual(gains("At 1st level, you gain proficiency in Wisdom saving throws.", {ruleset}), {saves: ["wis"]});
		assert.deepEqual(gains("Your calm grants you proficiency in all saving throws.", {ruleset}), {saves: ["dex", "con", "int", "wis", "cha"]});
		assert.deepEqual(saves(runKeeper({sub: ["You gain proficiency in Wisdom and Charisma saving throws."], ruleset})), ["str", "wis", "cha"]);
	}
});

test("skills, tools, armor and weapons, alone and in one list", () => {
	for (const ruleset of RULESETS) {
		assert.deepEqual(gains("When you choose this path at 1st level, you gain proficiency in the Arcana skill.", {ruleset}), {skills: ["arcana"]});
		assert.deepEqual(gains("You gain proficiency with medium armor, shields, and martial weapons.", {ruleset}), {armor: ["medium", "shield"], weapons: ["martial"]});
		assert.deepEqual(gains("You gain training with Medium and Heavy armor.", {ruleset}), {armor: ["heavy", "medium"]});
		assert.deepEqual(gains("You have proficiency with smith's tools and in the Nature and Survival skills.", {ruleset}), {skills: ["nature", "survival"], tools: ["smith's tools"]});
	}
	assert.deepEqual(gains("You gain a {@item Disguise Kit|TST} and a {@item Poisoner's Kit|TST}, and you have proficiency with them."), {tools: ["disguise kit", "poisoner's kit"]});
	assert.deepEqual(gains("When the keeper chooses this path at 1st level, he or she gains proficiency with heavy armor."), {armor: ["heavy"]}, "a text that names the class");
});

test("the name of a weapon counts only when the data has this weapon", () => {
	assert.deepEqual(gains("You gain proficiency with light armor and the longsword.").armor, ["light"]);
	assert.match(String(gains("You gain proficiency with light armor and the longsword.").weaponNames), /longsword/i);
	assert.deepEqual(gains("You gain proficiency with light armor and old habits."), {armor: ["light"]});
	const [name] = gains("You gain proficiency with martial weapons that have the Finesse property.").weaponNames;
	assert.match(name, /martial/i, "a group of weapons");
});

test("a level below the one of the feature has nothing", () => {
	const at = level => saves(runKeeper({features: [{name: "Mind", level: 5, entries: ["You gain proficiency in Charisma saving throws."]}], level}));
	assert.deepEqual([4, 5].map(at), [["str"], ["str", "cha"]]);
});

/* Choices */

test("a choice in the text opens a Choice, and the answer counts", () => {
	for (const ruleset of RULESETS) {
		const text = "You gain proficiency in two of the following skills of your choice: Arcana, History, Nature, or Religion.";
		const id = "L1:gain:feature-0:text0:skill:0";
		assert.deepEqual(choicesOf(text, {ruleset}), [{id, count: 2, options: ["arcana", "history", "nature", "religion"]}]);
		assert.deepEqual(gains(text, {ruleset, char: {choices: {[id]: ["arcana", "nature"]}}}), {skills: ["arcana", "nature"]});
	}
});

test("the forms of a choice", () => {
	const counts = text => choicesOf(text).map(({count, options}) => [count, options.length]);
	assert.deepEqual(counts("You gain proficiency with three skills of your choice."), [[3, 18]]);
	assert.deepEqual(counts("You gain proficiency in the Insight or Persuasion skill (your choice)."), [[1, 2]]);
	assert.deepEqual(counts("You gain proficiency with one gaming set of your choice."), [[1, 2]]);
	assert.deepEqual(counts("You gain proficiency in one saving throw of your choice."), [[1, 5]], "without the one of the class");
	assert.deepEqual(counts("You gain proficiency in Dexterity or Wisdom saving throws (your choice)."), [[1, 2]]);
});

test("the skills of a class are those of the data", () => {
	const text = "You gain proficiency in one skill of your choice from the list of skills available to priests at 1st level.";
	assert.deepEqual(choicesOf(text).map(({options}) => options), [["history", "insight", "medicine", "religion"]]);
});

/* What the character has already */

test("another gain counts only for a proficiency that the character has already", () => {
	const text = "You gain proficiency in Wisdom saving throws. If you already have this proficiency, you instead gain proficiency in Intelligence or Charisma saving throws (your choice).";
	assert.deepEqual([gains(text), choicesOf(text)], [{saves: ["wis"]}, []]);
	const cls = {proficiency: ["str", "wis"]};
	assert.deepEqual(choicesOf(text, {cls}).map(({options}) => options), [["int", "cha"]]);
	assert.deepEqual(choicesOf(text, {cls: {proficiency: ["int", "wis"]}}).map(({options}) => options), [["cha"]]);
});

test("the other gain can be a saving throw that the character lacks, in both rules", () => {
	const text = "You gain proficiency in Intelligence saving throws. If you already have this proficiency, you instead gain saving throw proficiency with one ability in which you lack it.";
	for (const ruleset of RULESETS) {
		assert.deepEqual([gains(text, {ruleset}), choicesOf(text, {ruleset})], [{saves: ["int"]}, []]);
		const options = choicesOf(text, {ruleset, cls: {proficiency: ["int", "wis"]}}).map(choice => choice.options);
		assert.deepEqual(options, [["str", "dex", "con", "cha"]]);
	}
});

test("a field of the data counts before the text", () => {
	const both = {name: "Both", skillProficiencies: [{stealth: true}], entries: ["You gain proficiency in the Arcana skill and with light armor."]};
	assert.deepEqual(gains([], {features: [both]}), {skills: ["stealth"], armor: ["light"]});
});

/* Expertise */

test("Expertise in the text, for named skills and for those of the sentence before", () => {
	const double = "Your proficiency bonus is doubled for any ability check you make that uses either of those proficiencies.";
	for (const ruleset of RULESETS) {
		assert.deepEqual(gains(["You gain proficiency in the Nature and Survival skills.", double], {ruleset}), {skills: ["nature x2", "survival x2"]});
		assert.deepEqual(gains("You gain proficiency in Stealth. You have Expertise in Stealth.", {ruleset}), {skills: ["stealth x2"]});
	}
});

/* What gives nothing */

test("a condition, a time, another creature or an unclear text gives nothing", () => {
	for (const text of [
		"While you wear no armor, you have proficiency in Wisdom saving throws.",
		"You have proficiency in Wisdom saving throws while you rage.",
		"You gain proficiency in the Arcana skill for 1 hour.",
		"You gain proficiency in the Arcana skill until you finish a long rest.",
		"As a bonus action, you change. You gain proficiency in the Arcana skill.",
		"Whenever you finish a long rest, you gain proficiency in one skill of your choice.",
		"You gain proficiency in the Arcana skill. This benefit lasts for 1 hour.",
		"The creature gains proficiency in the Arcana skill.",
		"Your companion has proficiency in Wisdom saving throws.",
		"You gain proficiency with it.",
		"You gain proficiency in the Whistling skill.",
		"If you are tall, you gain proficiency with heavy armor.",
	]) {
		assert.deepEqual([gains(text), choicesOf(text)], [{}, []], text);
	}
});

test("a feature that the player has only in a state or as an open option gives nothing", () => {
	const options = {type: "options", entries: [{type: "entries", name: "Scholar", entries: ["You gain proficiency in the Arcana skill."]}]};
	assert.deepEqual(gains(["Choose one of these gifts.", options]), {});
});

test("a named part that is one of several, or that is for something else, gives nothing", () => {
	const part = {type: "entries", name: "Owl", entries: ["You gain proficiency in the Arcana skill."]};
	for (const lead of [
		"Depending on the song you learn, you gain a gift.",
		"Select one of the Songs below.",
		"You learn two Great Songs of your choice from the list below.",
		"You learn two Songs of your choice.",
		"You gain a gift, choosing from the list below.",
		"When you take this feature, choose the type of bird.",
		"You gain traits dependent upon your Bird Heart.",
		"You gain a gift as determined by your Bird Type.",
		"You suffer a curse. Choose the form that this curse takes.",
		"You learn new effects that you can give your feathers.",
	]) {
		for (const ruleset of RULESETS) assert.deepEqual(gains([lead, part], {ruleset}), {}, lead);
	}
	for (const lead of [
		"You learn two languages of your choice.", "You learn one cantrip of your choice from the wizard spell list.",
		"When you choose this path, you learn a song.", "You gain the following benefits.",
	]) {
		assert.deepEqual(gains([lead, part]), {skills: ["arcana"]}, lead);
	}
});

test("a sentence for a later level than the one of the feature gives nothing", () => {
	const later = "Beginning at 6th level, your proficiency bonus is doubled for any ability check you make that uses either of those proficiencies.";
	assert.deepEqual(gains(["At 1st level, you gain proficiency in the Nature and Survival skills.", later]), {skills: ["nature", "survival"]});
	assert.deepEqual(gains("At 6th level, you gain proficiency in the Arcana skill."), {});
});

test("two kinds of weapons of your choice give two Choices, and a group with unknown words gives nothing", () => {
	const text = "You gain proficiency with one martial melee weapon and one martial ranged weapon of your choice.";
	assert.equal(choicesOf(text).length, 2);
	assert.deepEqual([gains("You gain proficiency with one hand handed simple and martial weapons."), choicesOf("You gain proficiency with one glass weapon.")], [{}, []]);
});

test("a name that the app does not know does not take the rest of its list away", () => {
	const lists = {
		"You gain proficiency with martial weapons, a musical instrument, and Performance.": {skills: ["performance"], weapons: ["martial"]},
		"You gain proficiency in Performance, and with two instruments of your choice.": {skills: ["performance"]},
		"You gain proficiency with firearms weapons and medium armor.": {armor: ["medium"], weaponNames: ["firearms weapon"]},
		"You gain proficiency in Stealth and Deception as well as martial weapons.": {skills: ["deception", "stealth"], weapons: ["martial"]},
		"You gain proficiency with light armor, as well as all simple and martial weapons.": {armor: ["light"], weapons: ["martial", "simple"]},
	};
	for (const ruleset of RULESETS) for (const [text, gain] of Object.entries(lists)) assert.deepEqual(gains(text, {ruleset}), gain, text);
	// Here the unknown words say something about the other names too.
	assert.deepEqual(gains("You gain proficiency in one skill out of Deception, Intimidation, and Persuasion."), {});
});

test("another place of the apostrophe names the same tools", () => {
	assert.deepEqual(gains("You gain proficiency with tinkers' tools."), {tools: ["tinker's tools"]});
	assert.deepEqual(gains("You gain proficiency with light armor and improvised weapons."), {armor: ["light"], weaponNames: ["improvised weapon"]});
	assert.deepEqual(gains("You gain proficiency with thieves' tools."), {tools: ["thieves' tools"]});
});

test("a class that has a feature of another class picks its Expertise too, and only in the rules that know it", () => {
	const ofWizard = {name: "Scholar", source: "XPHB", className: "Wizard", classSource: "XPHB", level: 1, entries: ["You know a lot."]};
	const change = data => {
		data.classFeature.push(ofWizard);
		data.class.find(({name}) => name === "Keeper").classFeatures.push("Scholar|Wizard|XPHB|1");
	};
	const poolsOf = (ruleset, more) => runKeeper({ruleset, features: ["You gain proficiency in the Arcana skill."], ...more}).pools.filter(({kind}) => kind === "expertise")
		.map(({limit, options}) => [limit, options.map(({value}) => value)]);
	assert.deepEqual(poolsOf("2024", {change}), [[1, ["arcana"]]]);
	assert.deepEqual(poolsOf("2014", {change}), []);
	assert.deepEqual(poolsOf("2024", {features: [{...ofWizard, source: "HB"}]}), [], "a feature of this class with the same name is another one");
});

test("a gaming set that the sentence before names is one that the player picks, in both rules", () => {
	const entries = ["You gain a gaming set (playing cards). You have proficiency with this Gaming Set, and you can use it or one of the following items as a Spellcasting Focus: an orb or a candle."];
	for (const ruleset of ["2014", "2024"]) {
		const {choices} = runKeeper({ruleset, features: [{name: "Card Trick", entries}]});
		assert.ok(choices.some(({id, count}) => id.includes("tool") && count === 1), ruleset);
	}
});

/* Wordings of partner books */

test("other words for a proficiency, a choice and Expertise, in both rules", () => {
	for (const ruleset of RULESETS) {
		assert.deepEqual(choicesOf("You gain proficiency in the Nature or Survival skill (your choice).", {ruleset}).map(({count, options}) => [count, options]), [[1, ["nature", "survival"]]]);
		assert.deepEqual(gains("In addition, you gain proficiency with smith's tools, and the following spells are oak spells for you.", {ruleset}), {tools: ["smith's tools"]});
		assert.deepEqual(gains("You gain proficiency in the Stealth skill and darkvision out to a range of 60 feet.", {ruleset}), {skills: ["stealth"]});
		assert.deepEqual(gains("You gain proficiency with medium armor. You can take this Bonus Action only if you haven't moved.", {ruleset}), {armor: ["medium"]});
		assert.deepEqual(gains(["You gain proficiency in the Nature skill.", "Your proficiency bonus is doubled for any Intelligence (Nature) check you make."], {ruleset}), {skills: ["nature x2"]});
	}
});

test("a saving throw that the player picks opens a Choice of the ones without proficiency", () => {
	for (const ruleset of RULESETS) {
		const [{count, options}] = choicesOf("Choose one saving throw in which you lack proficiency. You gain proficiency in the chosen saving throw.", {ruleset});
		assert.equal(count, 1);
		assert.ok(options.includes("wis"));
	}
});

test("each point of a list counts for itself", () => {
	const list = {type: "list", items: ["While you sleep, you snore.", "You gain proficiency in the Nature skill."]};
	for (const ruleset of RULESETS) assert.deepEqual(gains(["You have the following benefits:", list], {ruleset}), {skills: ["nature"]});
});

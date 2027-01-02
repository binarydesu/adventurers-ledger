// Resistances, immunities, senses and speeds that a feature of a class or a subclass always gives, and names only in its text.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureData, runKeeper as run} from "../helpers/keeper.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";

const sheet = opts => run(opts).sheet;
/** What the sheet has after one feature with this text. */
const after = (...entries) => {
	const s = sheet({features: [entries]});
	return {...(s.resist.length ? {resist: s.resist} : {}), ...s.senses, ...(s.speed.walk === 30 ? {} : {walk: s.speed.walk}), ...Object.fromEntries(Object.entries(s.speed).filter(([k]) => k !== "walk"))};
};

/* Resistances */

test("a feature of a class and of a subclass gives the resistance that its text names", () => {
	assert.deepEqual(sheet({features: ["You have resistance to cold damage."], sub: ["You gain {@variantrule Resistance|XPHB} to Fire damage."]}).resist, ["cold", "fire"]);
	assert.deepEqual(after("Your bark is thick.", "At 6th level, you gain resistance to acid damage and poison damage, and you are immune to the poisoned condition."), {}, "a later level than that of the feature");
	assert.deepEqual(after("Starting at 1st level, you gain resistance to lightning and thunder damage, and you have advantage on saving throws against wind."), {resist: ["lightning", "thunder"]});
	assert.deepEqual(after("You have resistance to all damage."), {resist: ["all damage"]});
	assert.deepEqual(after("You have Resistance to all damage except Force and Radiant damage."), {resist: ["all damage except force, radiant"]});
	assert.deepEqual(after("You also have Resistance to Bludgeoning, Piercing, and Slashing damage, and whenever a creature hits you, it takes 1 damage."), {resist: ["bludgeoning", "piercing", "slashing"]});
});

test("the number of a level before a value counts, and a class of a lower level has nothing", () => {
	const sub = [{name: "Late", level: 3, entries: ["At 3rd level, you gain resistance to fire damage. At 7th level, you gain resistance to cold damage."]}];
	assert.deepEqual([2, 3, 8].map(level => sheet({sub, level}).resist), [[], ["fire"], ["fire"]]);
});

test("a condition, a time, a choice or another form gives nothing", () => {
	for (const text of [
		"While raging, you have resistance to fire damage.",
		"You have resistance to fire damage while you are raging.",
		"You have resistance to fire damage until the end of your next turn.",
		"You have resistance to fire damage for 1 minute.",
		"When you enter your form, you gain resistance to fire damage.",
		"If you wear no armor, you have resistance to fire damage.",
		"As a bonus action, you gain resistance to fire damage.",
		"You gain resistance to one of the following damage types of your choice: fire or cold.",
		"You have resistance to lies damage.",
		"You have resistance to fire damage, and you glow while you are angry.",
		"You and your allies have resistance to fire damage.",
		"Your companion has resistance to fire damage.",
		// The state stands in another sentence.
		"As a bonus action, you turn into smoke. You have resistance to fire damage.",
		"While you rage, your skin is stone. You have resistance to fire damage.",
		"You have resistance to fire damage. This benefit lasts for 1 hour.",
		"You have a fly speed of 60 feet. To use this speed, you can't be wearing heavy armor.",
		"You have a fly speed of 60 feet. You can't use this flying speed while wearing heavy armor.",
		"While in dim light, you have darkvision with a range of 60 feet.",
		"You have darkvision with a range of 60 feet when it is dark.",
		"As an action, your speed increases by 10 feet.",
		"The target's speed increases by 10 feet.",
		"You have a flying speed equal to three times your walking speed.",
		"You gain a flying speed of 60 feet until the end of the turn.",
	]) assert.deepEqual(after(text), {}, text);
});

const list = (...items) => ({type: "list", items});
const part = (name, ...entries) => ({type: "entries", name, entries});

test("a list and named parts give their values, but not after a state or a choice", () => {
	const benefits = [part("Fire", "You have resistance to fire damage."), list("While you hold a shield, you glow.", "You gain blindsight out to 10 feet.", {type: "item", name: "Wings", entry: "You have a fly speed of 40 feet and can hover."})];
	assert.deepEqual(after("You gain the following benefits:", ...benefits), {resist: ["fire"], blindsight: 10, fly: 40});
	for (const intro of ["As a bonus action, you take on a form with these benefits:", "You gain these benefits while the form is active:", "Choose one of these benefits:", "You gain one of the following options of your choice."]) {
		assert.deepEqual(after(intro, ...benefits), {}, intro);
	}
	assert.deepEqual(after("Your form changes.", ...benefits, "These benefits last for 10 minutes."), {});
	assert.deepEqual(after({type: "options", entries: benefits}), {});
	assert.deepEqual(after(part("Charge", "As an action, you run."), part("Hide", "You have resistance to cold damage.")), {resist: ["cold"]}, "one part does not limit the next one");
	assert.deepEqual(after({type: "table", rows: [["You have resistance to cold damage."]]}, {type: "inset", entries: ["You have resistance to cold damage."]}), {});
});

test("a feature that another feature names: the state and the choice of the other one count", () => {
	const ref = name => ({type: "refSubclassFeature", subclassFeature: `${name}|Keeper|HB|Oak|HB|1`});
	const parts = [{name: "Ember", entries: ["You have resistance to fire damage."]}, {name: "Ice", entries: ["You have resistance to cold damage."]}];
	const of = (entries, more = {}) => sheet({sub: [{name: "Gift", entries, ...more}], parts, level: 1, char: more.char}).resist;
	assert.deepEqual(of(["You gain two gifts.", ref("Ember"), ref("Ice")]), ["cold", "fire"]);
	assert.deepEqual(of(["Your armor has one of these models. Its benefits count while you wear it.", ref("Ember"), ref("Ice")]), []);
	assert.deepEqual(of(["Keepers of the oak choose a quiet life when they can.", ref("Ember")], {name: "Oak"}), ["fire"], "the feature that introduces the subclass");
	const options = intro => [intro, {type: "options", count: 1, entries: [ref("Ember"), ref("Ice")]}];
	const char = {choices: {"L1:sfo:gift": ["Ice|Keeper|HB|Oak|HB|1"]}};
	assert.deepEqual(of(options("Choose one gift, even when you are not active.")), [], "no answer yet");
	assert.deepEqual(of(options("Choose one gift."), {char}), ["cold"]);
	assert.deepEqual(of(options("While your storm is active, you have the gift that you choose."), {char}), []);
});

/* Senses */

const GAIN_60 = "You gain {@sense Darkvision|XPHB} with a range of 60 feet.";
const WIDER = "If you already have Darkvision, its range increases by 60 feet.";
const folk = darkvision => ({darkvision});

test("a sense: the forms of the sentence, and two senses at once", () => {
	assert.deepEqual(after("You have darkvision out to a range of 300 feet."), {darkvision: 300});
	assert.deepEqual(after("You have Darkvision with a range of 120 feet and Blindsight with a range of 10 feet. In addition, if it is dark, you smile."), {darkvision: 120, blindsight: 10});
	assert.deepEqual(after("Your bond with the old trees grants you Blindsight with a range of 30 feet."), {blindsight: 30});
	assert.deepEqual(after("You gain truesight with a range of 30 feet, and you gain tremorsense out to 20 feet."), {truesight: 30, tremorsense: 20});
});

test("darkvision: the larger range wins, and a wider range counts once", () => {
	const dark = (texts, species) => sheet({features: texts.map(t => [t]), species}).senses.darkvision;
	assert.equal(dark(["You have darkvision with a range of 60 feet."], folk(120)), 120);
	assert.equal(dark(["You have darkvision with a range of 120 feet."], folk(60)), 120);
	assert.equal(dark([`${GAIN_60} ${WIDER}`]), 60, "no darkvision before: only the first sentence");
	assert.equal(dark([`${GAIN_60} ${WIDER}`], folk(60)), 120);
	assert.equal(dark([GAIN_60, `${GAIN_60} ${WIDER}`]), 120, "darkvision from an earlier class feature");
	const race = "At 1st level, you gain darkvision out to a range of 60 feet. If you already have darkvision from your race, its range increases by 30 feet.";
	assert.deepEqual([dark([race]), dark([race], folk(60)), dark([GAIN_60, race])], [60, 90, 60], "only the darkvision of the species gets wider");
	assert.equal(dark([WIDER], folk(60)), 60, "a sentence without its first half has no known form");
});

/* Speeds */

test("the walking speed, and speeds of their own", () => {
	assert.deepEqual(after("Your walking speed increases by 10 feet."), {walk: 40});
	assert.deepEqual(after("Your walking speed increases by 5, and you gain a climbing speed and a swimming speed equal to your walking speed."), {walk: 35, climb: 35, swim: 35});
	assert.deepEqual(after("Your Speed increases by 10 feet while you aren't wearing Heavy armor. You also have a Climb Speed and a Swim Speed equal to your Speed."), {climb: 40, swim: 40, walk: 40});
	assert.deepEqual(after("You gain a swimming speed of 40 feet, and you can breathe underwater."), {swim: 40});
	assert.deepEqual(after("In addition, you gain a magical flying speed of 60 feet."), {fly: 60});
});

test("a bonus that counts only without some armor or a shield", () => {
	const armor = {name: "Shell", type: "HA", armor: true, ac: 16};
	const leather = {name: "Hide", type: "LA", armor: true, ac: 11};
	const shield = {name: "Lid", type: "S", ac: 2};
	for (const ruleset of ["2014", "2024"]) {
		const withText = (text, ...items) => sheet({features: [text], items, ruleset});
		const speeds = text => [[], [leather], [armor], [shield]].map(items => withText(text, ...items).speed.walk);
		assert.deepEqual(speeds("Your speed increases by 10 feet while you aren't wearing heavy armor."), [40, 40, 30, 40]);
		assert.deepEqual(speeds("While you are not wearing armor or wielding a shield, your walking speed increases by 10 feet."), [40, 30, 30, 30]);
		const plain = [[], [leather], [armor], [shield]].map(items => withText("You like moss.", ...items).ac.value);
		const more = text => [[], [leather], [armor], [shield]].map((items, i) => withText(text, ...items).ac.value - plain[i]);
		assert.deepEqual(more("While you aren't wearing heavy armor, you gain a +1 bonus to your AC."), [1, 1, 0, 1]);
		assert.deepEqual(more("You gain a +1 bonus to AC while you are unarmored."), [1, 0, 0, 1]);
	}
});

test("a speed that the character has already: the higher one counts, also with an item", () => {
	const speeds = (texts, speed, ...items) => sheet({features: texts, species: {speed}, items}).speed;
	const equal = "You have a Climb Speed equal to your Speed.";
	assert.equal(speeds([equal, "Your speed increases by 10 feet."], {walk: 30, climb: 20}).climb, 40);
	assert.equal(speeds([equal], {walk: 30, climb: 50}).climb, 50);
	assert.equal(speeds(["You have a climbing speed of 20 feet."], {walk: 30, climb: true}).climb, 30);
	const faster = {modifySpeed: {bonus: {"*": 10}}};
	assert.deepEqual(speeds([equal, "You have a flying speed of 60 feet."], 30, faster), {walk: 40, climb: 40, fly: 70});
	assert.equal(speeds([equal], 30, {modifySpeed: {static: {climb: 50}}}).climb, 50);
});

/* No value counts twice */

test("a field of the data counts before the text", () => {
	const wide = {entries: [`${GAIN_60} ${WIDER}`], bonusSenses: [{darkvision: 60}]};
	assert.equal(sheet({features: [wide], species: folk(60)}).senses.darkvision, 120);
	assert.equal(sheet({features: [{entries: ["You have darkvision with a range of 120 feet."], senses: [{darkvision: 60}]}]}).senses.darkvision, 60);
	assert.deepEqual(sheet({features: [{entries: ["You have resistance to fire damage."], resist: ["cold"]}]}).resist, ["cold"]);
});

test("a speed of curated.js and of the class table counts once", () => {
	const plus = "Your speed increases by 10 feet.";
	const barbarian = fixtureData().classFeature.find(f => f.name === "Fast Movement");
	assert.ok(barbarian, "the test data has the feature");
	const table = {classTableGroups: [{colLabels: ["Unarmored Movement"], rows: Array.from({length: 20}, () => [{type: "bonusSpeed", value: 10}])}]};
	assert.equal(sheet({features: [{name: "Unarmored Movement", entries: [plus]}], cls: table}).speed.walk, 40);
	assert.equal(sheet({features: [{name: "Unarmored Movement", entries: [plus]}]}).speed.walk, 40, "without a table, the text counts");
	const data = fixtureData();
	for (const f of data.classFeature) if (f.name === "Fast Movement") f.entries = [plus];
	const char = {...newCharacter({ruleset: "2014", name: "Fast"}), species: {key: "testling|tst"}, levels: Array.from({length: 5}, () => ({class: "barbarian|ts1", hp: null}))};
	assert.equal(evaluate(char, createIndex(data)).sheet.speed.walk - evaluate({...char, levels: char.levels.slice(1)}, createIndex(data)).sheet.speed.walk, 10);
});

test("two features with the same resistance or sense give it once, and the same feature gives its speed once", () => {
	const text = ["You have resistance to fire damage. You have blindsight with a range of 10 feet. Your speed increases by 10 feet."];
	const s = sheet({features: [text], sub: [text]});
	assert.deepEqual([s.resist, s.senses.blindsight, s.speed.walk], [["fire"], 10, 50]);
	const ref = {type: "refSubclassFeature", subclassFeature: "Root|Keeper|HB|Oak|HB|1"};
	const root = {name: "Root", entries: text};
	assert.equal(sheet({sub: [{name: "Gift", entries: ["You gain a gift.", ref]}, {name: "Gift again", entries: ["You keep the gift.", ref]}], parts: [root]}).speed.walk, 40);
});

test("the values stand on the sheet only: no new Decision, and wrong types in homebrew change nothing", () => {
	const text = "You have resistance to fire damage. You have proficiency in the Stealth skill.";
	const [plain, full] = ["Nothing.", text].map(x => run({features: [x]}));
	assert.deepEqual([full.choices, full.pools], [plain.choices, plain.pools]);
	for (const entries of [null, 5, "You have resistance to fire damage.", {}, [null, 7, [], {type: 3}, {items: "x", entries: {a: 1}, entry: 5}, {type: "refSubclassFeature"}], ["You have resistance to toString damage."], ["this benefit ".repeat(20000)]]) {
		assert.deepEqual(sheet({features: [{entries}]}).resist, []);
	}
	let deep = "You have resistance to fire damage.";
	for (let i = 0; i < 50; ++i) deep = {type: "entries", entries: [deep]};
	assert.deepEqual(after(deep), {});
});

/* Immunities */

/** The immunities of the sheet after features with these texts: to damage, and to conditions. */
const immune = (...features) => {
	const s = sheet({features});
	return [s.immune, s.conditionImmune];
};

test("a feature gives the immunity to damage and to conditions that its text names", () => {
	assert.deepEqual(immune("You gain immunity to fire damage.", ["At 1st level, you have {@variantrule Immunity|XPHB} to lightning and thunder damage."]), [["fire", "lightning", "thunder"], []]);
	assert.deepEqual(immune("You have {@variantrule Immunity|XPHB} to the {@condition Charmed|XPHB} and {@condition Frightened|XPHB} conditions."), [[], ["charmed", "frightened"]]);
	assert.deepEqual(immune("You also gain Immunity to the Prone condition.", "You are immune to being charmed, and when a creature tries it, you can use your reaction to laugh."), [[], ["charmed", "prone"]]);
	assert.deepEqual(immune("You are immune to disease, poison damage, and the poisoned condition."), [["poison"], ["disease", "poisoned"]]);
	assert.deepEqual(immune("Your roots make you slow. At 1st level, the sap that flows through you makes you immune to disease and poison."), [["poison"], ["disease", "poisoned"]], "poison alone is the damage and the condition");
	assert.deepEqual(immune("You have resistance to acid damage, and you are immune to cold damage."), [["cold"], []]);
	assert.deepEqual(immune("When you reach 1st level, you can't be charmed or frightened by plants, and you are immune to disease."), [[], ["disease"]], "the first part depends on the attacker");
	assert.deepEqual(immune([{type: "list", items: ["You gain immunity to fire damage,", "You grow leaves."]}]), [["fire"], []], "a point of a list can end with a comma");
});

test("an immunity with a condition, a time, a choice or another form gives nothing", () => {
	for (const text of [
		"You have immunity to cold damage while you are in the form.", "While raging, you are immune to the frightened condition.",
		"As a bonus action, you glow. You have immunity to radiant damage.", "For 1 minute, you are immune to fire damage.",
		"You have immunity to cold damage. This immunity ends when you sleep.", "You have immunity to cold damage, and it lasts until you finish a long rest.",
		"Choose cold or fire. You have immunity to fire damage.", "You have immunity to a damage type of your choice.", "At 9th level, you are immune to fire damage.",
		"You and your allies have immunity to the charmed condition.", "The creature is immune to fire damage.", "You are immune to being magically aged.",
		"You have immunity to fire damage from nonmagical flames.", "You are immune to all conditions.", "You are immune to Magic Missile.", "You are immune to fire damage,",
		"If you are asleep, you become immune to cold damage.", "Your attacks ignore immunity to fire damage.", "You are immune to the charmed condition unless you are asleep.",
	]) assert.deepEqual(immune(["Text.", text, "More."]), [[], []], text);
});

test("an immunity that the sheet has already counts once, and a field of the data counts first", () => {
	const both = sheet({features: ["You are immune to poison.", "You are immune to poison."], species: {immune: ["poison"], conditionImmune: ["poisoned"]}});
	assert.deepEqual([both.immune, both.conditionImmune], [["poison"], ["poisoned"]]);
	const field = sheet({features: [{entries: ["You have immunity to cold damage.", "You are immune to the prone condition."], immune: ["fire"]}]});
	assert.deepEqual([field.immune, field.conditionImmune], [["fire"], ["prone"]]);
});

/* Defenses in armor */

const mail = (type, extra) => ({name: `${type} mail`, type, armor: true, ac: 12, ...extra});
test("a resistance for one kind of armor counts only in such armor, in both rules", () => {
	const text = "While wearing heavy armor, you have resistance to bludgeoning and slashing damage from nonmagical attacks.";
	const other = "Your weapons are bright, and while you are wearing medium or heavy armor, you have resistance to piercing damage caused by nonmagical weapons.";
	for (const ruleset of ["2014", "2024"]) {
		const resist = (feature, items) => sheet({features: [feature], items, ruleset}).resist;
		const inList = ["You are strong:", {type: "list", items: ["You gain immunity to fire damage,", text]}];
		assert.deepEqual([[], [mail("LA")], [mail("MA")], [mail("HA")]].map(items => resist(text, items).length), [0, 0, 0, 1]);
		assert.deepEqual(resist(inList, [mail("HA")]), ["bludgeoning, slashing from nonmagical attacks"]);
		assert.deepEqual([[mail("LA")], [mail("MA")]].map(items => resist(other, items)), [[], ["piercing from nonmagical weapons"]]);
	}
	const {state} = {state: {...newCharacter({ruleset: "2014", name: "x"}).state, wildShape: {key: "wolf|tst", hp: 1}}};
	assert.deepEqual(sheet({features: [text], items: [mail("HA")], char: {state}}).resist, [], "a form does not wear the armor");
});

test("a resistance to what other creatures do keeps its words", () => {
	const lines = ["You are calm:", {type: "list", items: ["You have resistance to all damage dealt by other creatures (their attacks, spells, and other effects)."]},
		"If you attack a creature with anything but this feature, neither benefit works against that creature until you finish a long rest."];
	assert.deepEqual(after(...lines), {resist: ["damage from other creatures"]});
	assert.deepEqual(after(lines[1], "This benefit lasts until you finish a long rest."), {}, "another sentence with a limit still counts");
});

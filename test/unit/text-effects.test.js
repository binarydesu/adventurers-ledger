// Bonuses to initiative, saving throws and armor class, languages and other values that only a text gives. All texts are
// invented. Features of classes, feats, traits of a species and options use the same sentences.
import {test} from "node:test";
import assert from "node:assert/strict";
import {EVERYWHERE, RULESETS, ofFeat, ofFeature, ofOption, sheetOf} from "../helpers/places.mjs";
import {runKeeper} from "../helpers/keeper.mjs";

test("a bonus to initiative counts for a feature, a feat, a trait and an option, in both rules", () => {
	for (const ruleset of RULESETS) {
		for (const [where, read] of Object.entries(EVERYWHERE)) {
			const initiative = text => read(text, {ruleset}).initiative;
			assert.equal(initiative("You are quick."), 2, where);
			assert.equal(initiative("You can add your proficiency bonus to your initiative rolls."), 5, where);
			assert.equal(initiative("You can add your Intelligence modifier to your initiative rolls."), 5, where);
			assert.equal(initiative("You can give yourself a bonus to your initiative rolls equal to your Charisma modifier."), 6, where);
			assert.equal(initiative("When you roll Initiative, you can give yourself a bonus to the roll equal to your Wisdom modifier (minimum of +1)."), 3, where);
			assert.equal(initiative("You gain a +4 bonus to initiative."), 6, where);
		}
	}
});

test("a bonus to initiative with a condition, or for others, gives nothing", () => {
	for (const text of [
		"While you rage, you gain a +4 bonus to initiative.",
		"You gain a +4 bonus to initiative while you are in a forest.",
		"An ally can add your Intelligence modifier to its initiative rolls.",
		"You can add half your proficiency bonus to your initiative rolls.",
		"As a bonus action, you focus. You gain a +4 bonus to initiative.",
	]) assert.equal(ofFeature(text).initiative, 2, text);
});

test("a rule of the app and the text of the same feature count once", () => {
	const alert = {features: [{name: "Tactical Wit", entries: ["You can give yourself a bonus to your initiative rolls equal to your Intelligence modifier."]}]};
	for (const ruleset of RULESETS) assert.equal(sheetOf({...alert, ruleset}).initiative, 5);
	const quick = ofFeat("Your speed increases by 10 feet.", {ruleset: "2014", feat: {name: "Mobile"}, char: {pools: {"extra:feats": ["mobile|hb"]}}});
	assert.equal(quick.speed.walk, 40);
});

const totals = sheet => Object.values(sheet.saves).map(({total}) => total);
test("a bonus to saving throws: to all of them, to named ones and for each attuned item", () => {
	for (const ruleset of RULESETS) {
		assert.deepEqual(totals(ofFeature("You are calm.", {ruleset})), [4, 2, 0, 3, -1, 4]);
		assert.deepEqual(totals(ofFeature("You gain a +1 bonus to all saving throws.", {ruleset})), [5, 3, 1, 4, 0, 5]);
		assert.deepEqual(totals(ofFeature("You gain a bonus to Constitution saving throws equal to your Wisdom modifier (minimum of +1).", {ruleset})), [4, 2, 1, 3, -1, 4]);
		assert.deepEqual(totals(ofFeature("You have a +2 bonus to Dexterity and Charisma saving throws.", {ruleset})), [4, 4, 0, 3, -1, 6]);
		const items = [{reqAttune: true}, {reqAttune: true}];
		assert.deepEqual(totals(ofFeature("You gain a +1 bonus to all saving throws per magic item you are currently attuned to.", {ruleset, items})), [6, 4, 2, 5, 1, 6]);
	}
	assert.deepEqual(totals(ofFeature("You have a +2 bonus to saving throws against spells.")), [4, 2, 0, 3, -1, 4]);
});

const armor = (type, ac) => ({type, ac, armor: true});
const weapon = (property = []) => ({type: "M", weapon: true, weaponCategory: "martial", dmg1: "1d6", dmgType: "S", property});
const ac = (text, items, ruleset) => ofFeature(text, {items, ruleset}).ac.value;
test("a bonus to the armor class: always, only in armor, and only in one kind of armor", () => {
	for (const ruleset of RULESETS) {
		assert.deepEqual([[], [armor("HA", 16)]].map(items => ac("You gain a +1 bonus to AC.", items, ruleset)), [13, 17]);
		assert.deepEqual([[], [armor("LA", 11)], [armor("HA", 16)]].map(items => ac("While you are wearing armor, you gain a +1 bonus to Armor Class.", items, ruleset)), [12, 14, 17]);
		assert.deepEqual([[], [armor("LA", 11)], [armor("HA", 16)]].map(items => ac("While wearing heavy armor, you gain a +1 bonus to AC.", items, ruleset)), [12, 13, 17]);
	}
});

test("a bonus to the armor class for the weapons in hand", () => {
	const both = "You gain a +1 bonus to AC while you are wielding a separate melee weapon in each hand.";
	const cases = [[weapon()], [weapon(), weapon()], [weapon(), weapon(["2H"])], [weapon(), weapon(), {type: "S", ac: 2}]];
	for (const ruleset of RULESETS) assert.deepEqual(cases.slice(0, 3).map(items => ac(both, items, ruleset)), [12, 13, 12]);
	assert.equal(ac(both, cases[3], "2014"), 14, "a shield is in one hand");
	const one = "While you are holding a twin blade with two hands, you gain a +1 bonus to Armor Class.";
	const held = name => ({
		items: [], change: data => data.item.push({name, source: "HB", ...weapon(["2H"])}),
		char: {inventory: [{id: "w", ref: `${name.toLowerCase()}|hb`, qty: 1, equipped: true}]},
	});
	for (const ruleset of RULESETS) assert.deepEqual(["Maul", "Twin Blade"].map(name => ofFeature(one, {...held(name), ruleset}).ac.value), [12, 13]);
});

/* The values that text-grants.js reads */

test("a feat gives the speeds, senses and resistances that only its text names", () => {
	for (const ruleset of RULESETS) {
		assert.deepEqual(ofFeat([{type: "entries", name: "Stride", entries: ["Your Speed increases by 5 feet."]}], {ruleset}).speed, {walk: 35});
		assert.deepEqual(ofFeat("You gain a Climb Speed equal to your Speed.", {ruleset}).speed, {walk: 30, climb: 30});
		const sheet = ofFeat("You have resistance to cold damage. You have darkvision with a range of 60 feet.", {ruleset});
		assert.deepEqual([sheet.resist, sheet.senses], [["cold"], {darkvision: 60}]);
		assert.deepEqual(ofFeat("As a bonus action, your Speed increases by 5 feet.", {ruleset}).speed, {walk: 30});
	}
	const field = ofFeat("You have resistance to cold damage.", {feat: {resist: ["fire"]}});
	assert.deepEqual(field.resist, ["fire"], "a field of the data counts first");
});

test("an option gives a swimming speed as fast as walking, in the words of both rules", () => {
	assert.deepEqual(ofOption("You can breathe underwater, and you gain a swimming speed equal to your walking speed.", {ruleset: "2014"}).speed, {walk: 30, swim: 30});
	assert.deepEqual(ofOption("You can breathe underwater, and you gain a Swim Speed equal to your Speed.", {ruleset: "2024"}).speed, {walk: 30, swim: 30});
	assert.deepEqual(ofOption("While you glow, you gain a Swim Speed equal to your Speed.").speed, {walk: 30});
});

test("an aura counts for the character too", () => {
	for (const ruleset of RULESETS) {
		const values = (...text) => {
			const {resist, conditionImmune} = ofFeature(text, {ruleset});
			return [...resist, ...conditionImmune];
		};
		assert.deepEqual(values("At 1st level, you and friendly creatures within 10 feet of you can't be frightened while you are conscious.", "At 18th level, the range of this aura increases to 30 feet."), ["frightened"]);
		assert.deepEqual(values("You and your allies have Immunity to the Charmed condition while in your Aura of Protection. If a Charmed ally enters the aura, that condition has no effect on that ally while there."), ["charmed"]);
		assert.deepEqual(values("Old bark lies on you, dull and hard; you and your allies have Resistance to Cold and Fire damage while in your Aura of Protection."), ["cold", "fire"]);
		assert.deepEqual(values("You can't be charmed or frightened."), ["charmed", "frightened"]);
		assert.deepEqual(values("Your allies within 10 feet of you can't be frightened."), []);
		assert.deepEqual(values("You can't be frightened while you rage."), []);
		assert.deepEqual(values("You can't be charmed by fey."), []);
	}
});

test("a resistance to damage from only some sources says so on the sheet, and it is no resistance to the type", () => {
	for (const ruleset of RULESETS) {
		const resist = text => ofFeature(text, {ruleset}).resist;
		assert.deepEqual(resist("You gain resistance to bludgeoning, piercing, and slashing damage from nonmagical attacks."), ["bludgeoning, piercing, slashing from nonmagical attacks"]);
		assert.deepEqual(resist("The keeper gains resistance to slashing damage from nonmagical weapons."), ["slashing from nonmagical weapons"]);
		assert.deepEqual(resist("You and friendly creatures within 10 feet of you have resistance to damage from spells."), ["damage from spells"]);
		assert.deepEqual(resist("You have Advantage on saving throws against spells, and you have Resistance to the damage of spells."), ["damage from spells"]);
		assert.deepEqual(resist("While raging, you gain resistance to slashing damage from nonmagical attacks."), []);
	}
});

test("hit points for each level of the class", () => {
	const hp = text => ofFeature(text, {level: 3}).hp.max;
	assert.equal(hp("Your hit point maximum increases by 1 per keeper level.") - hp("You are tough."), 3);
	assert.equal(hp("Your hit point maximum increases by 1 per wizard level.") - hp("You are tough."), 0);
});

test("a resistance that the player chooses for good opens a Choice", () => {
	const text = ["Choose one of those types: Acid, Cold, or Fire.", "You have Resistance to that damage type, and when you cast a spell of that type, it glows."];
	for (const ruleset of RULESETS) {
		const read = (entries, choices = {}) => runKeeper({features: [entries], ruleset, char: {choices}});
		const [choice] = read(text).choices.filter(({id}) => id.includes("resist"));
		assert.deepEqual([choice.count, choice.options.map(({value}) => value)], [1, ["acid", "cold", "fire"]]);
		assert.deepEqual(read(text, {[choice.id]: ["cold"]}).sheet.resist, ["cold"]);
		const changing = read([...text, "At the start of each of your turns, you can change the damage type to one of the other options."]);
		assert.deepEqual(changing.choices.filter(({id}) => id.includes("resist")), [], "a choice that changes in play is no Choice of the builder");
	}
});

/* Languages, and a skill or Expertise in two sentences */

const languages = (text, opts = {}) => runKeeper({features: [[text].flat()], ...opts});
const withLanguages = data => data.language.push(...["Old Oak", "Birdsong"].map(name => ({name, source: "HB", type: "exotic"})));
test("a feature gives the languages that its text names", () => {
	for (const ruleset of RULESETS) {
		const read = (text, more = {}) => languages(text, {ruleset, change: withLanguages, ...more});
		const known = result => result.sheet.proficiencies.languages.filter(name => name !== "common");
		const open = result => result.choices.filter(({id}) => id.includes(":text")).map(({count}) => count);
		assert.deepEqual(known(read("You know Old Oak, the secret language of keepers. You can use it to leave messages.")), ["old oak"]);
		assert.deepEqual(known(read("You learn to speak, read, and write Birdsong.")), ["birdsong"]);
		assert.deepEqual(known(read("You know the names of all birds.")), []);
		const more = read("You know Old Oak and one other language of your choice, which you choose from the language tables in chapter 2.");
		assert.deepEqual([known(more), open(more)], [["old oak"], [1]]);
		const learned = read("You learn to speak, read, and write Birdsong and two additional languages of your choice.");
		assert.deepEqual([known(learned), open(learned)], [["birdsong"], [2]]);
		assert.deepEqual(open(read("You learn to speak, read, and write Birdsong or one other language of your choice.")), [1]);
		assert.deepEqual(open(read("You learn two languages of your choice.")), [2]);
		assert.deepEqual(known(read("You learn Birdsong and one cantrip from the list of druids.")), ["birdsong"]);
		assert.deepEqual(known(read("You know Birdsong and Old Oak.")), ["birdsong", "old oak"]);
		assert.deepEqual(known(read("You know the Birdsong cantrip.")), []);
		assert.deepEqual(open(read("While you rage, you learn two languages of your choice.")), []);
		const text = "When you choose this path, you learn to speak, read, and write Birdsong or one other language of your choice if you already know Birdsong. Additionally, you learn a cantrip.";
		assert.deepEqual([known(read(text)), open(read(text))], [["birdsong"], []]);
		const twice = read(text, {species: {languageProficiencies: [{birdsong: true}]}});
		assert.deepEqual([known(twice), open(twice)], [["birdsong"], [1]]);
	}
});

test("a skill, and Expertise, that one sentence lets the player choose and the next one gives", () => {
	for (const ruleset of RULESETS) {
		const {choices} = languages("Additionally, choose one of the following skills: Insight, Nature, or Survival. You have proficiency in that skill.", {ruleset});
		assert.deepEqual(choices.filter(({id}) => id.includes(":text")).map(({count, options}) => [count, options.map(({value}) => value)]), [[1, ["insight", "nature", "survival"]]]);
		const expert = "Choose one of your skill proficiencies with which you lack Expertise. You gain Expertise in that skill.";
		const pool = result => result.pools.filter(({kind}) => kind === "expertise").map(({limit}) => limit);
		assert.deepEqual(pool(languages(expert, {ruleset})), [1]);
		assert.deepEqual(pool(languages([{type: "entries", name: "Expertise", entries: [expert]}], {ruleset})), [1]);
		assert.deepEqual(pool(runKeeper({features: [{name: "Expertise", entries: [expert]}], ruleset})), [2], "the row of the table counts once");
		const doubled = "Choose one of your skill proficiencies. Your proficiency bonus is doubled for any ability check you make that uses the chosen skill.";
		const canny = languages([{type: "entries", name: "Clever", entries: [doubled, "You can also speak, read, and write two additional languages of your choice."]}], {ruleset});
		assert.deepEqual([pool(canny), canny.choices.filter(({id}) => id.includes(":textLanguage")).map(({count}) => count)], [[1], [2]]);
	}
});

test("old Answers keep their place when a text also has a language", () => {
	const text = ["You learn two languages of your choice.", "You also gain proficiency in one of the following skills of your choice: Insight or Nature."];
	const ids = languages(text).choices.map(({id}) => id).filter(id => id.includes(":text"));
	assert.deepEqual(ids, ["L1:gain:feature-0:textLanguage0:language:0", "L1:gain:feature-0:text0:skill:0"]);
});

/* Attacks for the weapon of a pact, and a Mode in the text of a feature */

test("more attacks with the weapon of a pact have a number of their own", () => {
	const count = (options, features = []) => {
		const change = data => data.optionalfeature.push(...options.map(name => ({name, source: "HB", featureType: ["EI"], entries: ["Test."]})));
		const {attacksPerAction, attacksWithPact} = sheetOf({features, change, char: {pools: {"extra:options": options.map(name => `${name.toLowerCase()}|hb`)}}});
		return [attacksPerAction, attacksWithPact];
	};
	assert.deepEqual(count([]), [1, undefined]);
	assert.deepEqual(count(["Thirsting Blade"]), [1, 2]);
	assert.deepEqual(count(["Thirsting Blade", "Devouring Blade"]), [1, 3]);
	assert.deepEqual(count(["Thirsting Blade"], [{name: "Extra Attack", entries: ["Test."]}]), [2, undefined], "the attacks do not add up");
});

test("a part of a feature that depends on a choice, or that the player buys, gives nothing", () => {
	const part = (name, ...entries) => ({type: "entries", name, entries});
	for (const text of [
		["You gain a benefit depending on the mask that you wear:", part("Fox", "You gain a +4 bonus to initiative.")],
		["You get 2 enhancements.", part("Fox", "You gain a +4 bonus to initiative.")],
		[part("Fox", "Cost: 2 points", "You gain a +4 bonus to initiative.")],
	]) assert.equal(ofFeature(text).initiative, 2);
});

test("a bonus to a list of rolls counts for each of them, in both rules", () => {
	const numbers = ({ac, initiative, saves, skills, checks}) => ({
		ac: ac.value, initiative, con: saves.con.total, wis: saves.wis.total, insight: skills.insight.total, performance: skills.performance.total, wisCheck: checks?.wis?.total,
	});
	for (const ruleset of RULESETS) {
		const plain = numbers(ofFeature("You are quick.", {ruleset}));
		const more = text => {
			const now = numbers(ofFeature(text, {ruleset}));
			return Object.fromEntries(Object.entries(now).filter(([key, value]) => value !== plain[key]).map(([key, value]) => [key, value - plain[key]]));
		};
		assert.deepEqual(more("You gain a +1 bonus to AC and Constitution saving throws."), {ac: 1, con: 1});
		assert.deepEqual(more("You gain a +2 bonus to AC, initiative, and Wisdom saving throws."), {ac: 2, initiative: 2, wis: 2});
		assert.deepEqual(more("You gain a +2 bonus to Performance checks and Wisdom (Insight and Perception) checks."), {insight: 2, performance: 2});
		assert.deepEqual(more("You gain a +2 bonus to AC and to the number of your moss points."), {}, "a part that no form knows");
		const both = {...Object.fromEntries(["con", "wis"].map(key => [key, 1]))};
		assert.deepEqual(more("You gain a +1 bonus to AC and saving throws."), {ac: 1, ...both});
		const wisdom = ofFeature("You gain a +1 bonus to Wisdom checks and saving throws.", {ruleset});
		assert.deepEqual([wisdom.saves.wis.total - plain.wis, wisdom.saves.con.total - plain.con], [1, 0], "the ability counts for both rolls");
	}
});

test("the armor class grows by a modifier up to a maximum", () => {
	for (const ruleset of RULESETS) {
		const ac = text => ofFeature(text, {ruleset}).ac.value;
		assert.equal(ac("You gain a bonus to your AC equal to your Charisma modifier (maximum of +2).") - ac("You are quick."), 2);
	}
});

test("death saving throws get the Constitution modifier", () => {
	for (const ruleset of RULESETS) {
		const char = {abilities: {method: "manual", base: {str: 10, dex: 10, con: 16, int: 10, wis: 10, cha: 10}}};
		assert.equal(ofFeature("You can add your Constitution modifier to death saving throws.", {ruleset, char}).deathSave.total, 3);
	}
});

test("words about a direction are no language", () => {
	const languages = text => ofFeature(text).languages;
	assert.deepEqual(languages("You know the direction and distance to the creature."), languages("You are quick."));
});

test("a part of the body that grants a speed gives this speed", () => {
	for (const ruleset of RULESETS) {
		const {speed} = ofFeature("You have gills that allow you to breathe water, and you have webbed hands that grant you a swim speed equal to your speed.", {ruleset});
		assert.equal(speed.swim, speed.walk);
	}
});

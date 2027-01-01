// Homebrew says the same as the books in other words: "Your speed is increased by 10 feet". All texts are invented. Each
// sentence is the complete text of its feature unless the test says otherwise.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";
import {fixedValues} from "../../shared/engine/fixed-values.js";
import {RULESETS, ofFeat, ofFeature, ofOption, ofTrait, sheetOf} from "../helpers/places.mjs";

/** Calls `check` for each of the two rules versions and each place in `places`. */
function everywhere (places, check) {
	for (const ruleset of RULESETS) {
		for (const [where, read] of Object.entries(places)) check((text, opts) => read(text, {ruleset, ...opts}), `${where}, ${ruleset}`);
	}
}
const PICKED = {ofFeat, ofOption};
/** A trait of a species has the fields of the data for its speeds and senses. */
const TEXTS = {ofFeature, ofFeat, ofOption};

test("a feat and an option give the proficiencies of their text", () => {
	everywhere(PICKED, (read, where) => {
		const {skills, saves, proficiencies} = read(["You are well trained.", "You gain proficiency in the Arcana and History skills.", "You gain proficiency in Wisdom saving throws.", "You gain proficiency with smith's tools."]);
		assert.deepEqual([skills.arcana.prof, skills.history.prof, skills.stealth.prof], [1, 1, 0], where);
		assert.equal(saves.wis.prof, true, where);
		assert.ok(proficiencies.tools.some(tool => /smith/i.test(tool.name || tool)), where);
		assert.equal(read("While you are in your den, you gain proficiency in the Arcana skill.").skills.arcana.prof, 0, where);
	});
});

test("an option gives all values of its text once, also the ones in a list", () => {
	everywhere(PICKED, (read, where) => {
		const list = ["Your body changes:", {type: "list", items: ["You gain resistance to fire and cold damage.", "You are immune to poison damage.", "You gain darkvision out to a range of 60 feet.", "You have a swimming speed of 40 feet."]}];
		const sheet = read(list);
		assert.deepEqual([sheet.resist, sheet.immune, sheet.senses.darkvision, sheet.speed.swim], [["cold", "fire"], ["poison"], 60, 40], where);
		assert.equal(read("Your speed increases by 10 feet.").speed.walk, 40, where);
		const hitPoints = text => read(text).hp.max;
		assert.equal(hitPoints("Your hit point maximum increases by 1, and it increases by 1 each time you gain a level.") - hitPoints("You are tough."), 6, where);
		assert.equal(read(["As a bonus action, you change your body.", list[1]]).resist.length, 0, where);
	});
});

test("a mutagen gives nothing before the player drinks it", () => {
	for (const ruleset of RULESETS) {
		const {resist, speed} = ofOption(["You gain resistance to fire damage.", "Your speed increases by 10 feet."], {ruleset, option: {featureType: ["MTGN"]}});
		assert.deepEqual([resist, speed.walk], [[], 30], ruleset);
	}
});

/** Each text with the value that `valueOf` finds on the sheet for it. */
function checkAll (places, texts, valueOf, opts) {
	everywhere(places, (read, where) => {
		for (const [text, expected] of texts) assert.deepEqual(valueOf(read(text, opts)), expected, `${where}: ${text}`);
	});
}

test("the walking speed in other words", () => {
	checkAll(TEXTS, [
		["Your speed is increased by 10 feet.", 40],
		["Your walking speed increases by an additional 10 feet.", 40],
		["Your base walking speed increases by 5 ft.", 35],
		["Your movement speed increases by 10 feet.", 40],
		["Your base speed increases by 10 feet.", 40],
		["Additionally your speed increases by 10 feet.", 40],
		["Your speed increases by 10 feet while you are in a forest.", 30],
		["Your speed is increased by 10 feet until the end of your turn.", 30],
		["Your speed increases by 10 feet per level of the spell slot.", 30],
		["Your companion's speed increases by 10 feet.", 30],
	], sheet => sheet.speed.walk);
});

test("a level in other words before the value: it counts from the level of the feature on", () => {
	const atLevel = (text, level) => [{name: "Gift", level, entries: [text]}];
	for (const ruleset of RULESETS) {
		const resist = (text, level = 6) => sheetOf({features: atLevel(text, level), level: 9, ruleset}).resist;
		for (const start of ["Upon reaching 6th level,", "At 6th level", "At level 6,", "When you reach level 6,", "Starting at level 6,", "Beginning when you reach 6th level,", "Also at 6th level,", "At 6th level, you also"]) {
			const text = `${start}${/you also$/.test(start) ? "" : " you"} gain resistance to acid damage.`;
			assert.deepEqual(resist(text), ["acid"], `${ruleset}: ${text}`);
			assert.deepEqual(resist(text.replace("6", "8")), [], `${ruleset}, too early: ${text}`);
		}
	}
});

test("the senses in other words", () => {
	const DARK = {darkvision: 60};
	checkAll(TEXTS, [
		["You gain a darkvision out to a range of 60 feet.", DARK],
		["You gain darkvision out to a 60-foot radius.", DARK],
		["You gain darkvision in a 60 foot radius.", DARK],
		["You gain darkvision with a radius of 60 feet.", DARK],
		["You gain darkvision out to a distance of 60 feet.", DARK],
		["You gain darkvision for up to 60 feet.", DARK],
		["You gain darkvision to 60 ft.", DARK],
		["You gain darkvision (60 ft.).", DARK],
		["You gain darkvision 60 ft.", DARK],
		["You have 60 feet of darkvision.", DARK],
		["You gain darkvision out to 60 feet and blindsight out to 10 feet.", {darkvision: 60, blindsight: 10}],
		["You gain darkvision out to a range of 60 feet, and can see through magical darkness.", DARK],
		["You gain darkvision out to a range of 60 feet if you are in a cave.", {}],
		["You gain darkvision out to a range of 60 feet for 1 hour.", {}],
		["A creature gains darkvision out to a range of 60 feet.", {}],
	], sheet => ({...sheet.senses}));
});

test("the other speeds in other words", () => {
	checkAll(TEXTS, [
		["You gain a flight speed equal to your base walking speed.", {fly: 30}],
		["You gain a flying speed equal to your normal speed.", {fly: 30}],
		["You gain a climb speed equal to your walk speed.", {climb: 30}],
		["You gain a swimming speed equal to your land speed.", {swim: 30}],
		["You gain swimming speed equal to your walking speed.", {swim: 30}],
		["You gain a climbing speed of 20 ft.", {climb: 20}],
		["You gain a flying speed of 30 feet, and you can hover.", {fly: 30}],
		["You gain a flying speed equal to your walking speed and can hover.", {fly: 30}],
		["You gain a climbing and swimming speed equal to your walking speed.", {climb: 30, swim: 30}],
		["You gain climbing and swimming speeds equal to your walking speed.", {climb: 30, swim: 30}],
		["You gain a swimming speed equal to half your walking speed.", {swim: 15}],
		["You gain a climbing speed equal to your walking speed and you can breathe normally underwater.", {climb: 30}],
		["You gain a flying speed equal to twice your walking speed.", {fly: 60}],
		["You gain a flying speed of 30 feet for 1 minute.", {}],
		["You gain a flying speed of 30 feet, but you must land at the end of your turn.", {}],
		["You gain a flying speed of 30 feet as long as you wear no armor.", {}],
		["Your familiar gains a flying speed of 30 feet.", {}],
	], ({speed: {walk, ...others}}) => ({...others}));
});
test("half of an odd speed is a round number, also with an item that makes the character faster", () => {
	for (const ruleset of RULESETS) {
		const {speed} = ofFeature("You gain a swimming speed equal to half your walking speed.", {ruleset, species: {speed: 35}, items: [{bonusSpeed: {walk: 0}, modifySpeed: {bonus: {walk: 10}}}]});
		assert.deepEqual([speed.walk, speed.swim], [45, 22], ruleset);
	}
});
test("a longer range or a higher speed counts only for a character that has the sense or the speed", () => {
	for (const ruleset of RULESETS) {
		const after = (...texts) => ofFeature(texts, {ruleset});
		assert.equal(after("You gain darkvision out to a range of 60 feet.", "The range of your darkvision increases to 90 feet.").senses.darkvision, 90, ruleset);
		assert.equal(after("You gain darkvision out to a range of 60 feet.", "Your darkvision increases by 30 feet.").senses.darkvision, 90, ruleset);
		assert.deepEqual({...after("Your darkvision increases to 90 feet.").senses}, {}, ruleset);
		assert.deepEqual({...after("The range of your darkvision increases by 30 feet.").senses}, {}, ruleset);
		assert.equal(after("You gain a flying speed of 30 feet.", "Your flying speed increases to 50 feet.").speed.fly, 50, ruleset);
		assert.equal(after("Your flying speed increases to 50 feet.").speed.fly, undefined, ruleset);
		assert.equal(after("Your walking speed increases to 40 feet.").speed.walk, 40, ruleset);
	}
});

const defenses = ({resist, immune, conditionImmune, vulnerable}) => Object.fromEntries(Object.entries({resist, immune, conditionImmune, vulnerable}).filter(([, list]) => list.length));

test("resistances and immunities in other words", () => {
	const ALL = {ofFeature, ofFeat, ofOption, ofTrait};
	const FIRE = {resist: ["fire"]};
	checkAll(ALL, [
		["You are resistant to fire damage.", FIRE],
		["You have fire resistance.", FIRE],
		["You gain resistance to both fire and cold damage.", {resist: ["cold", "fire"]}],
		["You gain resistance to fire damage and cold damage.", {resist: ["cold", "fire"]}],
		["You gain resistance to all fire damage.", FIRE],
		["You gain resistance to fire damage and immunity to the poisoned condition.", {resist: ["fire"], conditionImmune: ["poisoned"]}],
		["You have resistance to fire damage and are immune to disease.", {resist: ["fire"], conditionImmune: ["disease"]}],
		["You are immune to disease and have resistance to fire damage.", {resist: ["fire"], conditionImmune: ["disease"]}],
		["You gain resistance to fire damage and vulnerability to cold damage.", {resist: ["fire"], vulnerable: ["cold"]}],
		["You gain resistance to fire damage and advantage on saving throws made to resist being poisoned.", FIRE],
		["You no longer need to eat, drink, or sleep, and you gain resistance to fire damage.", FIRE],
		["You no longer age, and you are immune to disease.", {conditionImmune: ["disease"]}],
		["You are also immune to being charmed.", {conditionImmune: ["charmed"]}],
		["You are now immune to diseases.", {conditionImmune: ["disease"]}],
		["You are immune to both the charmed and frightened conditions.", {conditionImmune: ["charmed", "frightened"]}],
		["You have immunity to poison damage and to being poisoned.", {immune: ["poison"], conditionImmune: ["poisoned"]}],
		["You gain resistance to non-magical slashing damage.", {resist: ["slashing from nonmagical attacks"]}],
		["You gain resistance to slashing and piercing damage from non-magical attacks.", {resist: ["slashing, piercing from nonmagical attacks"]}],
		["You are immune to slashing and piercing damage from nonmagical attacks.", {immune: ["slashing, piercing from nonmagical attacks"]}],
		["You gain resistance to damage from spells and magical effects.", {resist: ["damage from spells"]}],
	], defenses);
	checkAll(ALL, [
		"You gain resistance to fire damage while you are at sea.",
		"You gain resistance to fire damage and advantage on saving throws while you are at sea.",
		"You gain resistance to fire damage and immunity to the poisoned condition for 1 hour.",
		"You are immune to being charmed by plants.",
		"You are immune to the effects of your own spells.",
		"Your mount is resistant to fire damage.",
		"You ignore fire resistance.",
		"You gain resistance to fire damage from traps.",
	].map(text => [text, {}]), defenses);
});

test("a form or a mode that ends gives nothing", () => {
	checkAll(TEXTS, [
		["Your walking speed increases by 30 feet. This form lasts until you finish a long rest.", 30],
		["Your walking speed increases by 30 feet. This mode ends when you fall asleep.", 30],
	], sheet => sheet.speed.walk);
});

/** The abilities of places.mjs: dex +2, con +0, int +3, wis -1, cha +4. The proficiency bonus is 3. */
test("the armor class in other words", () => {
	checkAll(TEXTS, [
		["Your AC increases by 1.", 13],
		["Your Armor Class is increased by 2.", 14],
		["You gain +1 to your AC.", 13],
		["You have +1 AC.", 13],
		["So long as you are not wearing armor, your Armor Class equals 10 + your Dexterity modifier + your Charisma modifier.", 16],
		["Your AC equals 10 + your Dexterity modifier + your Charisma modifier as long as you aren't wearing armor.", 16],
		["Your Armor Class equals 10 + your Dexterity modifier + your Charisma modifier while you are not wearing armor.", 16],
		["Your Armor Class is equal to 13 + your Dexterity modifier + your Intelligence modifier.", 18],
		["You gain a bonus to your AC equal to your Intelligence modifier (minimum 1).", 15],
		["Your AC increases by 1 until the start of your next turn.", 12],
		["Your AC increases by 1 for each ally near you.", 12],
		["Your AC equals 13 + the level of the spell slot.", 12],
		["Its AC increases by 1.", 12],
		["You gain +1 to your AC against spells.", 12],
	], sheet => sheet.ac.value);
});

test("initiative in other words", () => {
	checkAll(TEXTS, [
		["You add your proficiency bonus to any initiative check.", 5],
		["You may add your Intelligence modifier to your initiative rolls.", 5],
		["You can add your Intelligence bonus to your initiative checks.", 5],
		["You add your proficiency modifier to initiative.", 5],
		["You gain a bonus on initiative checks equal to your proficiency bonus.", 5],
		["You gain a bonus to your initiative rolls equal to your Wisdom modifier (minimum +1).", 3],
		["You gain +2 to initiative rolls.", 4],
		["Your initiative increases by 2.", 4],
		["You have advantage on initiative rolls and add your proficiency bonus to initiative.", 5],
		["You can't be surprised, and you add your proficiency bonus to your initiative rolls.", 5],
		["You can add your proficiency bonus to initiative rolls, and cannot be surprised.", 5],
		["You can add your proficiency bonus to the initiative of an ally.", 2],
		["You can add your proficiency bonus to your initiative rolls once per day.", 2],
	], sheet => sheet.initiative);
});

test("bonuses to saving throws in other words", () => {
	checkAll(TEXTS, [
		["You gain +2 to Constitution saving throws.", [2, 2]],
		["+2 bonus to Constitution saving throws", [2, 2]],
		["You have +1 bonus to saving throws.", [1, 3]],
		["Your saving throws increase by 1.", [1, 3]],
		["You gain a bonus to all saving throws equal to your Wisdom modifier (a minimum of +1).", [1, 3]],
		["You gain a +2 bonus to saving throws against poison.", [0, 2]],
		["You gain +2 to the next saving throw you make.", [0, 2]],
	], ({saves}) => [saves.con.total, saves.dex.total]);
});

test("proficiencies in other words", () => {
	const skillsOf = ({skills}) => Object.entries(skills).filter(([, {prof}]) => prof).map(([name, {prof}]) => (prof === 1 ? name : `${name} ×${prof}`));
	checkAll(TEXTS, [
		["Additionally you gain proficiency in the Nature skill.", ["nature"]],
		["Finally, you gain proficiency in the Nature skill.", ["nature"]],
		["You gain proficiency in Nature and have advantage on checks about trees.", ["nature"]],
		["You gain proficiency in Nature and gain a new friend.", ["nature"]],
		["You gain proficiency in the Nature skill and can speak with old trees.", ["nature"]],
		["You gain proficiency in Nature, which helps you in the woods.", ["nature"]],
		["You gain proficiency in Intelligence (Nature) and Wisdom (Survival) checks.", ["nature", "survival"]],
		["You gain proficiency in the Nature & Survival skills.", ["nature", "survival"]],
		["You gain proficiency in the following skills: Nature and Survival.", ["nature", "survival"]],
		["You gain proficiency and expertise in the Nature skill.", ["nature ×2"]],
		["You gain proficiency in Nature. Your proficiency bonus is doubled for ability checks with that skill.", ["nature ×2"]],
		["You gain proficiency in Nature. Your proficiency bonus is doubled for any check you make using this skill.", ["nature ×2"]],
		["You gain proficiency in Nature and have advantage on checks about trees while you are in a forest.", []],
		["You gain proficiency in Nature until you finish a long rest.", []],
		["Your companion gains proficiency in the Nature skill.", []],
	], skillsOf);
	checkAll(TEXTS, [
		["You gain proficiency with smith's and tinker's tools.", ["smith's tools", "tinker's tools"]],
		["You gain proficiency with smith's tools, along with the secrets of old forges.", ["smith's tools"]],
		["You gain proficiency in the use of smith's tools.", ["smith's tools"]],
	], ({proficiencies}) => proficiencies.tools.map(tool => tool.name || tool).sort());
});

test("a choice of proficiencies in other words", () => {
	const check = (text, expected) => {
		for (const ruleset of RULESETS) {
			const {choices} = runKeeper({features: [[text]], ruleset});
			const asked = choices.filter(({origin}) => origin?.feature || origin?.name === "Feature 0" || origin?.type === "class").filter(({id}) => /:text/.test(id));
			assert.deepEqual(asked.map(({kind, labelKey, count, options}) => [labelKey.split(".")[1].replace(/s$/, "") || kind, count, options.length]), expected, `${ruleset}: ${text}`);
		}
	};
	check("You gain proficiency in one skill of your choice from: Nature, Arcana, or Stealth.", [["skill", 1, 3]]);
	check("You gain proficiency in two of the following: Nature, Arcana, or Stealth.", [["skill", 2, 3]]);
	check("You gain proficiency in your choice of Wisdom or Charisma saving throws.", [["save", 1, 2]]);
	check("You gain proficiency in a saving throw you are not already proficient in.", [["save", 1, 5]]);
	check("You gain proficiency in two skills you are not already proficient in.", [["skill", 2, 18]]);
	check("You gain proficiency in one of the following: Nature or the friendship of a bear.", []);
});

test("languages in other words", () => {
	checkAll(TEXTS, [
		["You learn to read, write, and speak Elvish.", ["elvish"]],
		["You can speak, read and write Elvish.", ["elvish"]],
		["You learn to speak, read, and write Elvish, the language of old forests.", ["elvish"]],
		["Additionally you learn the Elvish language.", ["elvish"]],
	], ({proficiencies}) => proficiencies.languages.map(one => String(one.name || one).toLowerCase()).filter(name => name === "elvish"));
});

test("a character that is already proficient gets Expertise where the text says so", () => {
	const arcana = {features: ["You gain proficiency in the Arcana skill."]};
	for (const ruleset of RULESETS) {
		for (const words of ["you add double your proficiency bonus to checks you make with it", "your proficiency bonus is doubled for any check you make with it", "you instead gain Expertise in it", "you gain Expertise in that skill"]) {
			const text = `You gain proficiency in the Arcana skill. If you are already proficient in the skill, ${words}.`;
			assert.equal(ofFeat(text, {ruleset}).skills.arcana.prof, 1, `${ruleset}, new: ${words}`);
			assert.equal(ofFeat(text, {ruleset, ...arcana}).skills.arcana.prof, 2, `${ruleset}, known: ${words}`);
		}
	}
});

test("one of two languages is a choice", () => {
	for (const ruleset of RULESETS) {
		const {choices, sheet} = runKeeper({features: [["You can speak, read, and write Elvish or Dwarvish."]], ruleset});
		const [choice] = choices.filter(({id}) => /textLanguage/.test(id));
		assert.deepEqual([choice?.count, choice?.options.map(({value}) => value)], [1, ["elvish", "dwarvish"]], ruleset);
		assert.equal(sheet.proficiencies.languages.some(one => /elvish/i.test(one.name || one)), false, ruleset);
	}
});

test("several values in one sentence", () => {
	const valuesOf = ({speed: {walk, ...speeds}, resist, conditionImmune, senses, ac, initiative}) => Object.fromEntries(Object.entries({
		...speeds, ...senses, resist: resist.join(), immune: conditionImmune.join(), walk: walk === 30 ? 0 : walk, ac: ac.value - 12, initiative: initiative - 2,
	}).filter(([, value]) => value));
	checkAll(TEXTS, [
		["You gain resistance to cold damage and a flying speed of 30 feet.", {resist: "cold", fly: 30}],
		["You can breathe both air and water, and you gain a swimming speed equal to your walking speed.", {swim: 30}],
		["You gain a climbing speed equal to your walking speed, you can climb difficult surfaces without needing to make a check.", {climb: 30}],
		["You gain a climbing speed equal to your walking speed and can stick to ceilings.", {climb: 30}],
		["You gain resistance to cold damage, a 30-foot swimming speed, and you can breathe both air and water.", {resist: "cold", swim: 30}],
		["Your speed increases by 10 feet, you gain a climbing speed equal to your walking speed, and you are immune to disease.", {walk: 40, climb: 40, immune: "disease"}],
		["You gain darkvision out to a range of 60 feet and proficiency in Dexterity saving throws.", {darkvision: 60}],
		["You gain proficiency in Dexterity saving throws, and you add your proficiency bonus to initiative rolls.", {initiative: 3}],
		["You gain a +1 bonus to your Armor Class, gain resistance to poison damage, and cannot be poisoned.", {ac: 1, resist: "poison", immune: "poisoned"}],
		["You can't be poisoned and have resistance to poison damage.", {resist: "poison", immune: "poisoned"}],
		["You gain 20 feet of tremorsense, and 10 feet of blindsight.", {tremorsense: 20, blindsight: 10}],
		["You gain resistance to cold damage and a flying speed of 30 feet as long as you stand in snow.", {}],
		["You gain resistance to cold damage and a flying speed of 30 feet, but only in snow.", {}],
		["You take the form of a fish, and you gain a swimming speed of 30 feet.", {}],
		["You can use a bonus action to grow, and you gain resistance to cold damage.", {}],
		["You gain one of the following benefits, and you gain resistance to cold damage.", {}],
		["You and your companion gain resistance to cold damage.", {}],
	], valuesOf);
});

test("small differences in the words of a value", () => {
	checkAll(TEXTS, [
		["You gain a 30-foot climbing speed.", 30], ["You gain 30 feet of climbing speed.", 30], ["You gain a climbing speed equal to half your walking speed (rounded down).", 15],
	], sheet => sheet.speed.climb);
	checkAll(TEXTS, [
		["You gain damage resistance to cold damage.", ["cold"]],
		["You have resistance to slashing damage from nonmagical attacks that aren't silvered.", ["slashing from nonmagical attacks that aren't silvered"]],
		["You have resistance to slashing damage from nonmagical attacks not made with silvered weapons.", ["slashing from nonmagical attacks that aren't silvered"]],
		["• You have resistance to cold damage.", ["cold"]],
	], sheet => sheet.resist);
	checkAll(TEXTS, [
		["You gain darkvision out to a range of 60 feet, or your darkvision is increased by 30 feet.", 60],
		["You have darkvision, up to a range of 60 feet.", 60],
	], sheet => sheet.senses.darkvision);
	checkAll(TEXTS, [
		["You gain an additional +1 bonus to your AC.", 13],
		["Moreover, so long as you are not wearing any armor, your Armor Class is equal to 13 + your Dexterity modifier.", 15],
		["So long as you are not wearing armor or a shield, your Armor Class equals 10 + your Dexterity and Intelligence modifiers.", 15],
	], sheet => sheet.ac.value);
	assert.equal(ofFeature([[{type: "entries", entries: ["You gain darkvision out to a range of 60 feet.", "You gain darkvision out to a range of 60 feet, or your darkvision is increased by 30 feet."]}]].flat()).senses.darkvision, 90);
});

test("a second benefit stands on its own behind a sentence about a moment, but not behind one about a state", () => {
	checkAll(TEXTS, [
		["Whenever a creature hits you with a melee attack, it takes 5 fire damage. Additionally, you gain resistance to fire damage.", ["fire"]],
		["When you cast a spell that deals damage, you can spend 2 sorcery points to change its type. In addition, you gain resistance to fire damage.", ["fire"]],
		["Whenever a creature hits you with a melee attack, it takes 5 fire damage. You gain resistance to fire damage.", []],
		["While you are angry, your skin burns. Additionally, you gain resistance to fire damage.", []],
		["When you enter your rage, your skin burns. Additionally, you gain resistance to fire damage.", []],
		["As an action, you set your skin on fire. In addition, you gain resistance to fire damage.", []],
		["When you do so, you glow for 1 minute. In addition, you gain resistance to fire damage.", []],
		["If you wear no armor, you are fast. In addition, you gain resistance to fire damage.", []],
		["When you choose one of these paths, you change. In addition, you gain resistance to fire damage.", []],
		["When you reach 0 hit points, you can stay awake. In addition, you gain resistance to fire damage until the end of your next turn.", []],
	], sheet => sheet.resist);
});

test("values of a state, a form or a choice are not given for good", () => {
	const block = (name, ...entries) => ({type: "entries", name, entries});
	const list = (...items) => ({type: "list", items});
	const benefit = "You gain resistance to fire damage.";
	const hidden = [
		["As long as you are blinded, you gain the following benefits:", list(benefit)],
		["Your totem transformations gain the following benefits:", block("Bear", benefit)],
		["You retain your normal statistics, but you gain some benefits:", block("Beastly Body", benefit)],
		["You may select an element after each rest and gain its benefits.", block("Fists of Fire", benefit)],
		["You gain a boon that changes with the passage of the year.", list(block("Summer", benefit))],
		[list(block("Shapes", "Whenever you finish a long rest, select one of the shape options listed at the end of this feature.")), block("Shapes of the Wild", block("Hunter", benefit))],
		[list("You have resistance to fire damage. Magic weapons ignore this resistance.")],
	];
	const open = [
		[benefit, "In addition, you can use an action to change your body.", "This transformation ends when you fall asleep."],
		["As long as you are not incapacitated, you can see the future.", list(benefit)],
	];
	everywhere(TEXTS, (read, where) => {
		for (const text of hidden) assert.deepEqual(read(text).resist, [], `${where}: ${JSON.stringify(text)}`);
		for (const text of open) assert.deepEqual(read(text).resist, ["fire"], `${where}: ${JSON.stringify(text)}`);
	});
});

test("the words \"as long as\" in the middle of a story take no feature away", () => {
	for (const story of ["You can store any number of things so long as they fit inside.", "You and your friends win as long as you stand together."]) {
		const {bound} = fixedValues({level: 3, entries: [story, {type: "refClassFeature", classFeature: "Kept"}]});
		assert.equal(bound.size, 0, story);
	}
	const {bound} = fixedValues({level: 3, entries: ["As long as you are blinded, you gain this benefit:", {type: "refClassFeature", classFeature: "Kept"}]});
	assert.equal(bound.get("Kept"), "time");
});

test("values of a card, a later level or a choice in a list are not given for good", () => {
	const block = (name, ...entries) => ({type: "entries", name, entries});
	const list = (...items) => ({type: "list", items});
	const benefit = "You gain resistance to fire damage.";
	const hidden = [
		[block("The Deck", "Your deck has ten cards. You may play this card or keep it in your hand."), block("The Lantern", benefit)],
		[block("The Deck", "You keep each card in your daily hand until you use it."), block("The Lantern", block("Sight", benefit))],
		[block("Level 5. Deep Sight", benefit)],
		[block("Deep Sight", "You gain this pact feature at 7th level", benefit)],
		[block("Variant Feature (Choose 1)", block("Warm", benefit))],
		["You gain the following benefits:", list("Choose one of the following upgrades:", list(block("Warm", benefit)))],
	];
	const open = [
		[block("Level 1. Warm Skin", benefit)],
		[block("Warm Skin", "You gain this pact feature at 1st level", benefit)],
		["You gain the following benefits:", list("You can play cards well.", benefit)],
	];
	everywhere(TEXTS, (read, where) => {
		for (const text of hidden) assert.deepEqual(read(text).resist, [], `${where}: ${JSON.stringify(text)}`);
		for (const text of open) assert.deepEqual(read(text).resist, ["fire"], `${where}: ${JSON.stringify(text)}`);
	});
	const later = {level: 9, entries: [block("Level 5. Deep Sight", benefit)]};
	assert.deepEqual(fixedValues(later).resist, ["fire"]);
});

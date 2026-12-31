// Attacks that a feature creates, better unarmed strikes, and actions that take the place of an attack. All names and
// texts are invented.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {typesOfText} from "../../shared/engine/actions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {betterStrikes} from "../../shared/engine/better-strikes.js";
import {columnDie} from "../../shared/engine/class-dice.js";
import {featureWeapons} from "../../shared/engine/feature-weapons.js";
import {newCharacter} from "../../shared/character.js";

const LANCE = "The lance counts as a simple melee weapon with the reach property, and it deals {@damage 1d10} cold damage on a hit. When you attack with it, you can add your Intelligence modifier, instead of Strength or Dexterity, to the attack and damage rolls.";
const DART = "You can shape a dart of light. This dart is a simple melee weapon with the finesse and thrown properties. It has a normal range of 40 feet and no long range, and on a hit, it deals radiant damage equal to {@damage 1d6} plus the ability modifier you used for the attack roll.";
const BOLT = "You gain a new attack option that you can use with the {@action Attack} action. The special attack is a ranged spell attack with a range of 50 feet. You are proficient with it, and you add your Wisdom modifier to its attack and damage rolls. Its damage is radiant, and its damage die is a {@damage d4}. This die changes as you gain sage levels, as shown in the Sage Die column of the Sage table.";
const SHAPE = [
	"When you enter your trance, you manifest a natural weapon until the trance ends. It counts as a simple melee weapon for you, and you add your Strength modifier to the attack and damage rolls when you attack with it, as normal.",
	"You choose the form each time you enter the trance:",
	{type: "list", items: [
		{type: "item", name: "Beak", entry: "It deals {@damage 1d8} piercing damage on a hit."},
		{type: "item", name: "Whip", entry: "You grow a whip, which deals {@damage 1d6} slashing damage on a hit and has the reach property."},
	]},
];

const weapons = (...entries) => featureWeapons([{name: "Gift", origin: "class", classKey: "c", entries, feature: {}}], () => null);
const strikes = (text, state = null, style = {}, classes = []) => betterStrikes([{name: "Fists", entries: [text], feature: {state}}], classes, style);

let idx;
let sage;
before(async () => {
	idx = (await fixtureIndex()).idx;
	sage = {...idx.classes.get("fighter|tst"), name: "Sage", source: "HB", classTableGroups: [{colLabels: ["Sage Die", "Song Die"], rows: [["{@dice 1d6}", "{@dice 1d8}"]]}]};
});

/** The sheet of a character with a feat that has this text. */
function sheetWith (entries, {equipped = [], cls = "fighter|tst", ruleset = "2014"} = {}) {
	const feats = new Map(idx.feats).set("gift|hb", {name: "Gift", source: "HB", category: "O", entries});
	const classes = new Map(idx.classes).set("sage|hb", sage);
	const char = {
		...newCharacter({ruleset, name: "Test"}), abilities: {method: "manual", base: {str: 12, dex: 16, con: 10, int: 18, wis: 14, cha: 10}},
		levels: [{class: cls, hp: null}], pools: {"extra:feats": ["gift|hb"]}, inventory: equipped.map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: true})),
	};
	return evaluate(char, {...idx, feats, classes}).sheet;
}

test("a weapon that a feature creates has a row, with the ability that its text gives", () => {
	const [lance] = sheetWith([LANCE]).attacks;
	assert.deepEqual([lance.name, lance.ability, lance.toHit, lance.damage, lance.damageType, lance.reach], ["Gift", "int", 6, "1d10+4", "cold", 10]);
	assert.deepEqual([lance.id, lance.feature, lance.ofFeature, lance.item], ["feature:gift", "Gift", true, undefined]);
	const [dart] = sheetWith([DART]).attacks;
	assert.deepEqual([dart.ability, dart.toHit, dart.damage, dart.range, dart.reach], ["dex", 5, "1d6+3", "40", 5]);
});

test("a weapon that exists only for a time says for which one", () => {
	const timeIn = (...entries) => weapons(...entries).map(w => w.when);
	const claw = "It counts as a simple melee weapon for you, and it deals {@damage 1d6} slashing damage on a hit.";
	assert.deepEqual(timeIn(`When you enter your rage, you grow a claw until your rage ends. ${claw}`), [{state: "raging"}]);
	assert.deepEqual(timeIn(`As a bonus action, you grow a claw for 1 minute. ${claw}`), [{feature: "Gift"}]);
	assert.deepEqual(timeIn(`While transformed, you have a claw. ${claw}`), [{state: "transformed"}]);
	assert.deepEqual(timeIn(`While you are in your wolf form, you have a claw. ${claw}`), [{state: "in wolf form"}]);
	for (const always of ["While you aren't holding anything, you have a claw.", "As a 1-hour ritual, you make a claw.", "One of your arms is transformed into a claw.", "While hurt you glow, and you have a claw."]) assert.deepEqual(timeIn(`${always} ${claw}`), [undefined], always);
	assert.deepEqual(timeIn(`While holding a stone, you have a claw. ${claw}`, "Until you rest, you are tired."), [undefined]);
});

test("the weapon stands beside a weapon in hand and the unarmed strike", () => {
	assert.deepEqual(sheetWith([LANCE], {equipped: ["longsword|tst"]}).attacks.map(a => a.name), ["Longsword", "Gift", "Unarmed Strike"]);
});

test("an attack that is no weapon has a row, and the feature has no second one", () => {
	const {attacks, actions} = sheetWith([BOLT]);
	assert.deepEqual([attacks[0].ability, attacks[0].toHit, attacks[0].damage, attacks[0].range, attacks[0].reach], ["wis", 4, "1d4+2", "50", null]);
	assert.equal(actions.rows.some(r => r.name === "Gift"), false);
	assert.equal(columnDie([{cls: sage, level: 1}], "Sage Die"), "1d6");
	assert.equal(columnDie([{cls: sage, level: 1}], "song inspiration"), "1d8", "the column has the short name");
	assert.equal(columnDie([{cls: sage, level: 1}], "constructor"), null);
});

test("each form counts when the player chooses again and again, and none when the choice is made once", () => {
	assert.deepEqual(weapons(...SHAPE).map(w => [w.name, w.item.dmg1, w.item.dmgType, w.item.property]), [["Beak", "1d8", "piercing", []], ["Whip", "1d6", "slashing", ["R"]]]);
	assert.deepEqual(weapons(SHAPE[0], "Choose one of the following forms.", SHAPE[2]), []);
});

test("unarmed strikes in another form have their ability, their reach and their damage type", () => {
	const text = "For 10 minutes, roots grow. When you make an unarmed strike with the roots on your turn, your reach for it is 5 feet greater than normal. The unarmed strikes you make with the roots can use your Wisdom modifier in place of your Strength or Dexterity modifier for the attack and damage rolls, and their damage type is force.";
	const [fist, roots] = sheetWith([text]).attacks;
	assert.deepEqual(roots.when, {feature: "Gift"}, "the text gives a time");
	assert.deepEqual([roots.name, roots.ability, roots.damage, roots.damageType, roots.reach], ["Gift", "wis", "3", "force", 10]);
	assert.deepEqual([fist.damage, fist.reach], ["2", 5]);
});

test("an entry of an item in the text is the weapon", () => {
	const item = {name: "Glass Edge", source: "HB", type: "M", weaponCategory: "simple", dmg1: "1d6", dmgType: "Y", property: ["F"], mastery: [{uid: "Vex|HB", note: "you can use this property"}]};
	const block = {type: "statblock", tag: "item", name: "Glass Edge", source: "HB"};
	const baseitems = new Map(idx.baseitems).set("glass edge|hb", item);
	const before = idx;
	idx = {...idx, baseitems};
	try {
		const [edge] = sheetWith(["You can manifest it and make the attack with that blade.", block]).attacks;
		assert.deepEqual([edge.name, edge.damage, edge.mastery, edge.ref], ["Glass Edge", "1d6+3", ["Vex"], "glass edge|hb"]);
		assert.equal(sheetWith(["You know how to make this blade.", block]).attacks.length, 1, "the text does not say that the character attacks with it");
	} finally {
		idx = before;
	}
});

test("other texts and broken data give no weapon", () => {
	assert.deepEqual(weapons("Your companion has claws. A claw is a simple melee weapon that deals 1d6 slashing damage on a hit, and your companion makes its attack."), []);
	assert.deepEqual(weapons("A hit deals {@damage 1d6} fire damage."), []);
	assert.deepEqual(weapons(null, 7, {type: "table", rows: [[LANCE]]}, {type: "entries", entries: "x"}, {type: "statblock", tag: "item"}), []);
	assert.deepEqual(featureWeapons([{name: "x"}, {name: "y", entries: {}}], () => null), []);
});

test("a better unarmed strike changes the die and maybe the ability", () => {
	const own = "When you deal damage with an {@variantrule Unarmed Strike|XPHB}, you can deal Bludgeoning damage equal to a roll of your Song Inspiration die plus your Dexterity modifier, instead of the strike's normal damage.";
	const fist = (text, options) => {
		const {ability, toHit, damage, damageType} = sheetWith([text], options).attacks.find(a => a.unarmed);
		return [ability, toHit, damage, damageType];
	};
	assert.deepEqual(fist(own, {cls: "sage|hb"}), ["dex", 5, "1d8+3", "B"]);
	assert.deepEqual(fist(own), ["str", 3, "2", "B"], "no class has such a die");
	assert.deepEqual(fist("You can roll a d6 in place of the normal damage of your unarmed strikes."), ["str", 3, "1d6+1", "B"]);
	assert.deepEqual(fist("Your unarmed strikes deal {@damage 1d4} slashing damage. You can use your Dexterity instead of Strength for the attack and damage rolls of your unarmed strikes."), ["dex", 5, "1d4+3", "slashing"]);
	assert.deepEqual(fist("Your unarmed strike uses a {@dice d4} for damage."), ["str", 3, "1d4+1", "B"]);
	const hit = "When you hit with your {@variantrule Unarmed Strike|XPHB} and deal damage, you can deal Bludgeoning damage equal to {@damage 1d4} plus your Strength modifier instead of the normal damage of an Unarmed Strike.";
	assert.deepEqual(strikes(hit), [{die: "1d4", abilities: ["str"], type: "bludgeoning"}]);
	assert.deepEqual(fist("While you rage, you are strong. Your unarmed strikes deal {@damage 1d6} slashing damage."), ["str", 3, "2", "B"]);
});

test("a strike with empty hands can have a larger die", () => {
	const text = "Your unarmed strikes can deal bludgeoning damage equal to {@damage 1d6} + your Strength modifier on a hit. If you aren't wielding any weapons or a shield when you make the attack roll, the {@damage d6} becomes a {@damage d8}.";
	assert.equal(sheetWith([text]).attacks.at(-1).damage, "1d8+1");
	assert.equal(sheetWith([text], {equipped: ["longsword|tst"]}).attacks.at(-1).damage, "1d6+1");
});

test("a strike that needs a body without armor counts only without it", () => {
	const text = "Your unarmed strikes deal {@damage 1d6} force damage.";
	assert.equal(strikes(text, "unarmored", {isArmored: false}).length, 1);
	assert.equal(strikes(text, "unarmored", {isArmored: true}).length, 0);
	assert.equal(strikes(text, "time").length, 0);
});

test("a feature that takes the place of an attack is an action", () => {
	const isAction = [
		"When you take the {@action Attack} action on your turn, you can replace one of your attacks with a breath of frost.",
		"When you use the Attack action on your turn, you can spend 1 ki point to let vines grow.",
		"Once per turn, when you take the Attack action, you can expend one ember and replace one attack with a spark.",
		"When you take the Attack action, you can forgo one of your attacks to direct an ally.",
		"In place of one attack when you take the Attack action, you can roar.",
	];
	for (const text of isAction) assert.deepEqual(typesOfText(text), ["action"], text);
	const isNone = [
		"When you take the Attack action, you can replace one of the attacks with a casting of one of your cantrips.",
		"When you take the Attack action, you can forgo the advantage for that roll to make another attack.",
		"Whenever you replace one of your attacks with a roar, you gain 1 temporary hit point.",
		"When your familiar takes the Attack action, it can replace an attack with a hiss.",
		"You can replace any attack roll with one of these rolls.",
	];
	for (const text of isNone) assert.deepEqual(typesOfText(text), [], text);
	assert.deepEqual(typesOfText("When you take the Attack action, you can forgo one of your attacks and use a bonus action to direct an ally."), ["bonus"]);
});

test("more words for an action, a bonus action and a reaction", () => {
	const cases = [
		["Calling the spirit requires you to use your action.", ["action"]],
		["This no longer requires your action.", []],
		["While holding the object, a creature can take an action to release the light.", ["action"]],
		["You can use the bonus action granted by your Quick Mind to hide.", ["bonus"]],
		["When you use the bonus action granted by your Quick Mind, you gain 5 feet of speed.", []],
		["The toy sings whenever you or another creature takes a Bonus Action to touch it.", ["bonus"]],
		["You get a special reaction that you can take once on every creature's turn.", ["reaction"]],
		["When you are hit you can use your reaction to step back.", ["reaction"]],
		["You can step back as your reaction.", ["reaction"]],
		["You make this attack as part of the action instead of as a bonus action.", []],
	];
	for (const [text, types] of cases) assert.deepEqual(typesOfText(text), types, text);
});

/** Each sentence means the same: the unarmed strike has a d6. */
const WAYS_OF_A_BETTER_STRIKE = [
	"Your unarmed attacks do {@damage 1d6} bludgeoning damage.",
	"Your unarmed strikes now inflict {@damage 1d6} bludgeoning damage on hit.",
	"Due to your thick skin, your unarmed strikes deal {@damage 1d6} bludgeoning damage.",
	"Your unarmed strikes count as natural weapons and deal {@damage 1d6} bludgeoning damage.",
	"Your unarmed strikes deal {@damage 1d6} + your Strength modifier bludgeoning damage, instead of the bludgeoning damage normal for an unarmed strike.",
	"Your unarmed strikes deal {@damage 1d6} bludgeoning damage (unless your own die is better).",
	"Your unarmed strikes deal {@damage 1d6} bludgeoning damage and count as magical for the purpose of overcoming resistance.",
	"You can use Dexterity instead of Strength for the attack rolls of your unarmed strikes, and you can roll a {@dice d6} in place of the normal damage of your unarmed strike.",
	"You may roll a {@dice d6} in place of normal damage for unarmed strikes.",
	"The damage die for your unarmed strike increases to {@dice 1d6}.",
	"The damage die of your Unarmed Strikes is {@dice 1d6}, and you can push the target.",
	"Your unarmed strikes now use a {@dice d6} for damage.",
	"Additionally, when you hit with an unarmed strike and deal damage with it, you can deal bludgeoning damage equal to {@damage 1d6} + your Strength modifier.",
	"Your unarmed strikes deal {@damage 1d6} damage on hit.",
];

test("a better unarmed strike in other words is the same strike", () => {
	for (const text of WAYS_OF_A_BETTER_STRIKE) assert.deepEqual(strikes(text).map(s => s.die), ["1d6"], text);
	const [strike] = strikes("When you hit with an unarmed strike, you can have the strike deal {@damage 1d6} + your Constitution modifier cold damage.");
	assert.deepEqual([strike.die, strike.abilities, strike.type], ["1d6", ["con"], "cold"]);
});

test("a sentence about more damage or a larger die gives no better strike", () => {
	const isNone = [
		"Your unarmed strikes deal an extra {@damage 1d6} fire damage.",
		"The damage die of your unarmed strikes increases by one size.",
		"When you hit with an unarmed strike, the target takes {@damage 1d6} extra damage.",
	];
	for (const text of isNone) assert.deepEqual(strikes(text), [], text);
});

test("a better strike with its ability, and with a die that grows in the next paragraph", () => {
	const shown = (text, style = {}) => strikes(text, null, style).map(s => [s.die, s.abilities]);
	assert.deepEqual(shown("Your unarmed strikes deal {@damage 1d4} damage on hit and you can use Strength or Dexterity for their attack and damage rolls."), [["1d4", ["str", "dex"]]]);
	assert.deepEqual(shown("Your unarmed strikes deal {@damage 1d6} damage on hit, and you can use Constitution, in place of Strength for their attack and damage rolls."), [["1d6", ["str", "con"]]]);
	const grows = ["Your unarmed strikes deal {@damage 1d4} bludgeoning damage.", "At 7th level, your unarmed strike damage increases to {@damage 1d6}, and at 13th level, it increases to {@damage 1d8}."];
	const dieAt = (level, entries) => betterStrikes([{name: "Fists", entries, feature: {}}], [], {}, level)[0].die;
	assert.deepEqual([1, 7, 13].map(level => dieAt(level, grows)), ["1d4", "1d6", "1d8"]);
	const orWhen = [grows[0], "At 6th level, the damage die for this feature increases to a {@dice d6}, or a {@dice d8} when you aren't wielding any weapons."];
	assert.deepEqual([1, 6].map(level => dieAt(level, orWhen)), ["1d4", "1d6"]);
});

test("a better strike: Dexterity in other words, an ability only for the damage, and a strike of an effect", () => {
	const shown = text => strikes(text).map(s => [s.die, s.abilities, Boolean(s.isForDamage)]);
	assert.deepEqual(shown("Your unarmed attacks deal {@damage 1d6} slashing damage, and you can use your dexterity modifier rather than your strength modifier, as if they were finesse weapons."), [["1d6", ["str", "dex"], false]]);
	assert.deepEqual(shown("When you hit with an Unarmed Strike, you can have the strike deal {@damage 1d6} + your Constitution modifier Poison damage, instead of the Bludgeoning damage normal for an unarmed strike."), [["1d6", ["con"], true]]);
	assert.deepEqual(shown("The damage of your unarmed strike increases to {@damage 1d10}. If you expend a 3rd-level spell slot on this effect, it increases to {@damage 1d12}."), []);
	assert.deepEqual(shown("You can roll a {@dice d4} in place of your unarmed strike or natural weapon damage."), [["1d4", ["str"], false]]);
});

test("the die of a weapon grows with the level of its class, for both rules", () => {
	const later = (...entries) => weapons(...entries).map(w => [w.item.dmg1, w.later]);
	const board = "You can use your board as a simple melee weapon that deals bludgeoning damage equal to {@damage 1d8} + your Strength modifier on a hit.";
	const grown = [[{level: 7, die: "1d10"}, {level: 15, die: "1d12"}]];
	assert.deepEqual(later(board, "The board's damage die increases to {@damage 1d10} at 7th level, and {@damage 1d12} at 15th level."), [["1d8", ...grown]]);
	assert.deepEqual(later(board, "This damage increases as you reach certain levels in this class, to {@damage 1d10} at 7th and {@damage 1d12} at 15th level."), [["1d8", ...grown]]);
	assert.deepEqual(later(board, "At certain levels, your Gift increases: at 7th level ({@damage 1d10}) and 15th level ({@damage 1d12})."), [["1d8", ...grown]], "only the name of the weapon");
	assert.deepEqual(later(board, "The healing of your song increases to {@dice 2d6} soon."), [["1d8", []]], "another die");
	assert.deepEqual(later(board, "The damage of the board increases to {@damage 1d10} and then to {@damage 1d12}."), [], "nobody knows when");
	for (const ruleset of ["2014", "2024"]) {
		const [first] = sheetWith([board, "The board's damage die increases to {@damage 1d10} at 1st level."], {ruleset}).attacks;
		assert.equal(first.damage, "1d10+1", ruleset);
	}
});

test("a later feature gives a weapon a better die", () => {
	const lance = {name: "Frost Lance", origin: "class", classKey: "c", entries: [LANCE], feature: {}};
	const dieWith = (...entries) => featureWeapons([lance, {name: "Finished Armor", origin: "class", classKey: "c", entries, feature: {}}], () => null)[0].item.dmg1;
	const nested = text => ({type: "entries", name: "Knight", entries: [text]});
	assert.equal(dieWith(nested("The damage die of your Frost Lance increases to {@damage 2d6} Cold damage.")), "2d6");
	assert.equal(dieWith("The damage of the Frost Lance becomes {@damage 1d12}."), "1d12");
	assert.equal(dieWith("The damage die of your Fire Lance increases to {@damage 2d6} Fire damage."), "1d10");
	assert.equal(dieWith("The damage die of your Frost Lance increases to {@damage 2d6} while you stand in snow."), "1d10", "only for a time");
});

test("other words for empty hands, also for a weapon of the body", () => {
	const strike = "Your unarmed strikes can deal bludgeoning damage equal to {@damage 1d6} + your Strength modifier on a hit.";
	for (const words of ["If you strike with two free hands, the d6 becomes a d8.", "If you have two free hands, the d6 damage die becomes a d8."]) {
		assert.equal(sheetWith([`${strike} ${words}`]).attacks.at(-1).damage, "1d8+1", words);
		assert.equal(sheetWith([`${strike} ${words}`], {equipped: ["longsword|tst"]}).attacks.at(-1).damage, "1d6+1", words);
	}
	const form = ["As a bonus action, you take the form of a rock for 1 minute.", `${strike} When you strike with two free hands, their d6 damage die becomes a d8.`];
	const inForm = options => sheetWith(form, options).attacks.find(a => a.name === "Gift").damage;
	assert.deepEqual([inForm(), inForm({equipped: ["longsword|tst"]})], ["1d8+1", "1d6+1"]);
});

test("a weapon of a feature with a very long reach", () => {
	const text = "This arm of smoke counts as a simple melee weapon. It has the finesse and light properties, as well as 15 feet of reach. It deals {@damage 1d8} psychic damage on a hit.";
	for (const ruleset of ["2014", "2024"]) assert.equal(sheetWith([text], {ruleset}).attacks[0].reach, 15, ruleset);
});

test("a die that changes in a way that the text does not give is no better strike", () => {
	assert.deepEqual(strikes("Your unarmed strikes deal {@damage 1d4} damage on a hit. This die changes as you gain levels, as a dancer of your level."), []);
	const column = "Your unarmed strikes deal {@damage 1d4} damage on a hit. This die changes as you gain Sage levels, as shown in the Song Die column of the Sage table.";
	assert.deepEqual(strikes(column), []);
	assert.equal(sheetWith([column], {cls: "sage|hb"}).attacks.at(-1).damage, "1d8+1");
});

test("a better die for strikes and natural weapons is one of the unarmed strike", () => {
	const {attacks} = sheetWith(["You can roll a {@dice d6} in place of the normal damage of your unarmed strikes or natural weapons."]);
	assert.deepEqual(attacks.map(a => [a.name, a.damage]), [["Unarmed Strike", "1d6+1"]]);
});

test("a better strike: growth, empty hands, abilities and bonuses in more words", () => {
	const of = (level, entries, style = {}) => betterStrikes([{name: "Fists", entries, feature: {}}], [], style, level)[0];
	const base = "You can roll a {@dice d4} in place of the normal damage of your unarmed strike.";
	const dies = (entries, ...levels) => levels.map(level => of(level, entries).die);
	assert.deepEqual(dies([base, "This increases to {@dice 1d6} at 11th level and {@dice 1d8} at 18th level."], 1, 11, 18), ["1d4", "1d6", "1d8"]);
	assert.deepEqual(dies([base, "When you reach 11th level in this class, you can roll a {@dice d8} in place of the normal damage of your unarmed strike."], 10, 11), ["1d4", "1d8"]);
	const orEmpty = [base, "At 6th level, the damage die increases to a {@dice d6}, or a {@dice d8} when you aren't wielding any weapons or a shield."];
	assert.deepEqual([5, 6].map(level => of(level, orEmpty, {hasEmptyHands: true}).die), ["1d4", "1d8"]);
	assert.equal(of(6, orEmpty).die, "1d6");
	assert.deepEqual(of(1, [base, "Your unarmed strikes count as having the finesse weapon property."]).abilities, ["str", "dex"]);
	assert.deepEqual(of(1, [base, "You use your Constitution modifier, in place of Strength, for the attack and damage rolls."]).abilities, ["con"]);
	assert.deepEqual(of(1, [base, "You can use your Wisdom modifier instead of Strength for Athletics checks."]).abilities, ["str"]);
	const classLevels = "Your unarmed strike damage die changes as you gain levels in this class. At 6th level, it increases to {@dice 1d6}, and at 14th level, it increases to {@dice 1d8}.";
	const mask = "While wearing this mask, you can use Dexterity instead of Strength for the attack and damage rolls of your unarmed strikes, and your unarmed strikes deal {@damage 1d4} bludgeoning damage on a hit.";
	assert.deepEqual(dies([mask, classLevels], 1, 6, 14), ["1d4", "1d6", "1d8"]);
	assert.equal(of(1, ["On a hit, your unarmed strikes deal {@damage 1d4} + your Strength modifier bludgeoning damage, instead of the damage normal for an unarmed strike."]).die, "1d4");
	assert.equal(of(1, [`${base} You can add your proficiency bonus to your damage roll.`]).hasProficiency, true);
	assert.equal(of(1, [base, "Your reach with unarmed strikes increases by 5 feet."]).reach, 10);
	assert.equal(of(3, ["You get 2 enhancements, and you can swap them.", {type: "entries", name: "Iron Fist", entries: ["Your unarmed attacks deal {@damage 1d6} damage."]}]), undefined, "nobody knows whether the player took it");
	assert.equal(betterStrikes([{name: "Fists", level: 3, entries: [base, "This increases to {@dice 1d6} at 11th level."], feature: {}}], [], {}, 14)[0].die, "1d4", "the level of the class counts");
});

test("a property that the player chooses is not on the weapon, and the damage can use the higher of two abilities, in both rules", () => {
	const fist = [
		"You replace an arm with an iron fist. Your iron fist is a simple melee weapon. When you attack with it, you can use your Intelligence modifier instead of Strength for the attack roll. If you hit with it, you deal bludgeoning damage equal to {@damage 1d10} + your Strength or Intelligence modifier.",
		"Additionally, you can choose one of the following weapon properties to add to it: finesse, thrown (range 20/60), or reach.",
	];
	for (const ruleset of ["2014", "2024"]) {
		const [own] = sheetWith(fist, {ruleset}).attacks;
		assert.deepEqual([own.ability, own.damage, own.range ?? null, own.reach], ["int", "1d10+4", null, 5], ruleset);
	}
});

// The attacks that a feature gives with a bonus action or a reaction. All names and texts are invented.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {hideAction, pickWeapon} from "../../shared/engine/actions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {turnAttacks} from "../../shared/engine/turn-attacks.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

const weapon = (id, name, damage, more = {}) => ({id, name, damage, damageType: "S", reach: 5, properties: [], ...more});
const KNOWN = [
	weapon("i1", "Old Longsword", "1d8+3"),
	weapon("i2", "Glaive", "1d10+3", {reach: 10, properties: ["H", "R", "2H"]}),
	weapon("i3", "Staff", "1d6+3", {monk: true, versatile: "1d8+3"}),
	weapon("i4", "Shortbow", "1d6+2", {reach: null, range: "80/320"}),
	weapon("i5", "Dagger", "1d4+3", {range: "20/60", properties: ["F", "L", "T"], monk: true}),
	weapon("feature:mind blades", "Mind Blades", "1d6+2", {range: "60"}),
	weapon("feature:sun ray", "Sun Ray", "1d4+2", {reach: null, range: "30", isOption: true}),
	weapon("natural:horns", "Horns", "1d6+3", {natural: true, asStrike: true}),
	weapon("unarmed", "Unarmed Strike", "4", {unarmed: true, bonus: 3}),
];
const NAMES = {i1: ["longsword"], i2: ["glaive"], i3: ["quarterstaff"], i4: ["shortbow"], i5: ["dagger"]};
const FACTS = {ruleset: "2014", known: KNOWN, mod: {str: 3, dex: 2}, isSimple: a => ["i3", "i5"].includes(a.id), namesOf: a => NAMES[a.id] || [], isWeaponName: word => ["longsword", "glaive", "quarterstaff", "shortbow", "dagger", "spear", "halberd"].includes(word)};
const attacks = (text, type = "reaction", more = {}) => turnAttacks({type, entries: [text].flat(), ...more}, FACTS);
const ids = (...args) => attacks(...args).map(a => a.id);
const MELEE = ["i1", "i2", "i3", "i5", "feature:mind blades"];
const BODY = ["natural:horns", "unarmed"];

test("a melee attack takes each melee weapon and the unarmed strike, and an attack with a weapon takes no unarmed strike", () => {
	assert.deepEqual(ids("When a foe misses you, you can use your {@action reaction} to make a melee weapon attack against it."), [...MELEE, ...BODY]);
	assert.deepEqual(ids("You can take a Reaction to make one melee attack against it, using a weapon or an Unarmed Strike."), [...MELEE, ...BODY]);
	assert.deepEqual(ids("You can make one attack with a weapon as a Bonus Action.", "bonus"), ["i1", "i2", "i3", "i4", "i5", "feature:mind blades"]);
	assert.deepEqual(ids("As a reaction, you can make a ranged weapon attack against it."), ["i4", "i5", "feature:mind blades"]);
	assert.deepEqual(ids("As a bonus action, you can make a ranged attack with a weapon that has the thrown property.", "bonus"), ["i5"]);
	assert.deepEqual(ids("You can take a Reaction to jump beside it. You can then make one melee attack."), [...MELEE, ...BODY]);
	assert.deepEqual(ids("You can use your reaction to attack that creature at once."), ["i1", "i2", "i3", "i4", "i5", "feature:mind blades", ...BODY]);
});

test("the text names the weapon", () => {
	assert.deepEqual(ids("You can make two Unarmed Strikes as a Bonus Action.", "bonus"), ["unarmed", "natural:horns"]);
	assert.deepEqual(ids("You can make one attack with an unarmed strike or a monk weapon as a bonus action.", "bonus"), ["i3", "i5", ...BODY]);
	assert.deepEqual(ids("You can use a bonus action to attack with a dagger you are holding.", "bonus"), ["i5"]);
	assert.deepEqual(ids("You can make one attack with the same weapon as a Bonus Action.", "bonus"), MELEE);
	assert.deepEqual(ids("As a bonus action, you can make one melee attack with your horns.", "bonus"), ["natural:horns"]);
	assert.deepEqual(ids("You can use your reaction to make an attack with this magic sword.", "reaction", {itemId: "i1"}), ["i1"]);
	assert.deepEqual(ids("You can use your reaction to make an attack with this magic sword."), []);
	assert.deepEqual(ids("You can make a melee attack with your boot spikes as a bonus action.", "bonus"), [], "no attack has this name");
});

test("an attack with a die of its own", () => {
	const ends = "When you attack with a glaive, a halberd or a quarterstaff, you can use a bonus action to make a melee attack with the opposite end of the weapon. The weapon's damage die for this attack is a {@dice d4}, and it deals bludgeoning damage.";
	assert.deepEqual(attacks(ends, "bonus").map(a => [a.id, a.damage, a.damageType, a.versatile]), [["i2", "1d4+3", "bludgeoning", null], ["i3", "1d4+3", "bludgeoning", null]]);
	const long = "While you hold a Spear or a weapon that has the Heavy and Reach properties, you can take a Reaction to make one melee attack against a creature that enters the reach you have with that weapon.";
	assert.deepEqual(ids(long), ["i2"]);
	assert.deepEqual(ids("You can use a bonus action to make a melee attack with the opposite end of the weapon.", "bonus"), [], "no text says which weapons");
	const second = "You can make a melee or ranged attack with a second mind blade as a bonus action. The damage die of this bonus attack is {@damage 1d4}, instead of 1d6.";
	assert.deepEqual(attacks(second, "bonus").map(a => [a.id, a.damage]), [["feature:mind blades", "1d4+2"]]);
	const fangs = "As a bonus action, you can use your fangs to make an unarmed strike. If you hit, you can deal piercing damage equal to {@damage 1d6} + your Strength modifier, instead of the damage normal for an unarmed strike.";
	assert.deepEqual(attacks(fangs, "bonus").map(a => [a.id, a.damage, a.damageType]), [["unarmed", "1d6+3", "piercing"]]);
});

test("a text that is not clear, or that is about somebody else, gives no values", () => {
	for (const text of [
		"You can use your reaction to command your wolf to make a melee attack.",
		"That creature can use its reaction to make one weapon attack.",
		"When you make a melee attack, you can use your reaction to move 5 feet.",
		"A creature you can see within 30 feet of you is about to make an attack roll, and you can use your reaction to stop it.",
		"You can use your reaction to cast a spell rather than making an opportunity attack.",
		"You can use your reaction to make a ranged spell attack.",
		"You can use your reaction to make an Unarmed Strike to shove it.",
		"You can take a Reaction to make one attack with a different weapon.",
		"You can use your reaction to make a melee attack. The attack deals 3d6 cold damage.",
		"You can use your reaction to make a melee attack with the piece of rubble you just caught.",
	]) assert.deepEqual(ids(text), [], text);
	assert.deepEqual(ids("You can use your reaction to make a melee attack. The attack deals an extra 1d6 cold damage."), [...MELEE, ...BODY]);
	assert.deepEqual(ids("You can make one weapon attack as a bonus action.", "reaction"), [], "the row of the reaction");
});

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});
const REPLY = "When a foe misses you, you can use your reaction to make a melee weapon attack against it.";
/** A character with a feat that has this text, and two weapons in hand. */
function hero (entries, more = {}) {
	const feats = new Map(idx.feats).set("reply|hb", {name: "Reply", source: "HB", category: "O", entries});
	const char = {
		...newCharacter({ruleset: "2014", name: "Test"}), abilities: {method: "manual", base: {str: 16, dex: 12, con: 10, int: 10, wis: 10, cha: 10}},
		levels: [{class: "fighter|tst", hp: null}], pools: {"extra:feats": ["reply|hb"]},
		inventory: ["longsword|tst", "dagger|tst"].filter(ref => idx.baseitems.has(ref) || idx.items.has(ref)).map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: true})), ...more,
	};
	return {char, rowOf: c => evaluate(c, {...idx, feats}).sheet.actions.rows.find(r => r.name === "Reply" && r.type === "reaction")};
}

test("the row of a feature has the values of the first weapon, and the player takes another one", () => {
	const {char, rowOf} = hero([REPLY]);
	const row = rowOf(char);
	assert.deepEqual([row.attack.name, row.attack.id, row.attack.with, row.attack.damage], ["Reply", row.id, {id: "i0", name: "Longsword"}, "1d8+3"]);
	assert.deepEqual(row.attackWith.at(-1), {id: "unarmed", name: "Unarmed Strike"});

	const picked = pickWeapon(char, row, "unarmed");
	assert.deepEqual(rowOf(picked).attack.with, {id: "unarmed", name: "Unarmed Strike"});
	assert.deepEqual(validateCharacter(picked).actionList, {hidden: [], added: [], weapons: {[row.id]: "unarmed"}});
	assert.deepEqual(hideAction(picked, {id: "x"}).actionList.weapons, {[row.id]: "unarmed"}, "another change of the list keeps it");
	assert.equal(pickWeapon(picked, row, null).actionList, undefined);
	assert.equal(rowOf(pickWeapon(char, row, "gone")).attack.with.id, "i0", "a weapon that is not there any more");
});

test("a part with a row of its own does not give its attack to the feature around it", () => {
	const {char, rowOf} = hero(["You can use your reaction to take half the damage.", {type: "entries", name: "Second Reply", entries: [REPLY]}]);
	assert.equal(rowOf(char).attack, undefined);
});

test("only a list of weapons with short texts is valid", () => {
	const weaponsOf = weapons => validateCharacter({...newCharacter({name: "Test"}), actionList: {weapons}}).actionList;
	assert.deepEqual(weaponsOf({a: "b", c: 7, d: "", e: "x".repeat(301)}), {hidden: [], added: [], weapons: {a: "b"}});
	assert.equal(weaponsOf(["a"]) ?? null, null);
	assert.throws(() => weaponsOf(Object.fromEntries(Array.from({length: 201}, (_, i) => [`k${i}`, "b"]))), /too many entries/);
});

test("another attack, the special attack of the feature itself, and a melee weapon or an unarmed strike", () => {
	assert.deepEqual(ids("As a reaction when you miss with a melee weapon, you can make another melee weapon attack."), [...MELEE, ...BODY]);
	assert.deepEqual(ids("You can make an attack with a Melee weapon or Unarmed Strike as a Bonus Action.", "bonus"), [...MELEE, ...BODY]);

	assert.deepEqual(ids("When you hit with a light melee weapon, you can use your reaction to make another attack."), ["i5"]);
	assert.deepEqual(ids("When you hit with a light melee weapon, you can use your reaction to make another attack with the weapon."), ["i5"]);
	assert.deepEqual(ids("You can make a second unarmed strike as a bonus action.", "bonus"), ["unarmed", "natural:horns"]);
	assert.deepEqual(ids("You can use a bonus action to make one unarmed attack.", "bonus"), ["unarmed", "natural:horns"]);

	const known = KNOWN.map(a => (a.name === "Sun Ray" ? {...a, feature: "Ray of Dawn"} : a));
	const special = name => turnAttacks({type: "bonus", name, entries: ["You can spend 1 point to make the special attack twice as a bonus action."]}, {...FACTS, known});
	assert.deepEqual(special("Ray of Dawn").map(a => a.name), ["Sun Ray"]);
	assert.deepEqual(special("Another Feature"), []);
});

test("a strike that takes a bonus action stands in one row, also when a part of the feature has the name of the weapon", () => {
	const {char} = hero([]);
	const maw = {type: "entries", name: "Moss Maw", entries: ["As a bonus action, you can use your moss maw to make an unarmed strike.", "If you hit with your moss maw, you deal piercing damage equal to {@damage 1d8} + your Strength modifier."]};
	const feats = new Map(idx.feats).set("reply|hb", {name: "Reply", source: "HB", category: "O", entries: ["You are part of the moss.", maw]});
	const {sheet} = evaluate(char, {...idx, feats});
	const attack = sheet.attacks.find(a => a.name === "Moss maw");
	const rows = sheet.actions.rows.filter(row => row.type === "bonus" && row.name === "Moss Maw");
	assert.deepEqual([attack?.action, attack?.inRow, rows.map(row => row.attack?.damage)], ["bonus", true, ["1d8+3"]]);
});

test("the attack can stand behind other words, or in the next sentence", () => {
	const isMelee = [
		"As a reaction, when a foe leaves your reach, make one melee attack against it.",
		"When a foe hits you, you use your reaction to step aside to make a melee attack.",
		"You can use your reaction to move up to your speed toward it and make one melee attack against it.",
		"You can use your reaction to parry. If you do, make one melee attack against the foe.",
		"You can use your reaction to take half of the damage instead. If the attack misses, you can make one melee attack against it.",
		"You can use your reaction, before the triggering attack deals damage, to make one melee attack.",
		"You can use your reaction to make a melee attack that deals one extra die of damage.",
		"You can use your reaction to make one melee opportunity attack.",
	];
	for (const text of isMelee) assert.deepEqual(ids(text), [...MELEE, ...BODY], text);
	const isNone = [
		"Your wolf can use its reaction to jump. If you do, make one melee attack.",
		"You can use your reaction to parry. When you take the Attack action, you can make one more attack.",
		"You can use your reaction to call a wolf and have it make a melee attack.",
	];
	for (const text of isNone) assert.deepEqual(ids(text), [], text);
});

test("the words for a weapon can name properties, a group or parts of the body", () => {
	const bonus = words => ids(`You can make one attack with ${words} as a bonus action.`, "bonus");
	assert.deepEqual(bonus("a one-handed weapon"), ["i1", "i3", "i4", "i5", "feature:mind blades"]);
	assert.deepEqual(bonus("a melee weapon that isn't two-handed"), ["i1", "i3", "i5", "feature:mind blades"]);
	assert.deepEqual(bonus("a weapon with the light or heavy property or an unarmed strike"), ["i2", "i5", ...BODY]);
	assert.deepEqual(bonus("a simple weapon that has the thrown property"), ["i5"]);
	assert.deepEqual(bonus("a bruiser weapon or an unarmed strike"), BODY, "the sheet does not know this group");
	assert.deepEqual(bonus("a weapon or an unarmed strike using your horns"), ["i1", "i2", "i3", "i4", "i5", "feature:mind blades", "natural:horns"]);
	assert.deepEqual(ids("You can make one horns or bite attack as a bonus action.", "bonus"), ["natural:horns"]);
	assert.deepEqual(ids("You can make a single unarmed attack with your horns as a bonus action.", "bonus"), ["natural:horns"]);
	assert.deepEqual(ids("You can make one natural weapon attack as a bonus action.", "bonus"), ["natural:horns"]);
	assert.deepEqual(ids("You can use a bonus action to attack once with either your bite or horns.", "bonus"), ["natural:horns"]);
	assert.deepEqual(ids("You can make one laser attack as a bonus action.", "bonus"), [], "the character has none");
});

test("damage without the ability modifier, for both rules", () => {
	const known = KNOWN.map(a => ({...a, ability: "str"}));
	const damageOf = text => Object.fromEntries(turnAttacks({type: "bonus", entries: [text]}, {...FACTS, known}).map(a => [a.id, a.damage]));
	const old = damageOf("You can make one melee attack as a bonus action. You don't add your ability modifier to the damage of the bonus attack.");
	assert.deepEqual([old.i1, old.i5, old.unarmed], ["1d8", "1d4", "1"]);
	const next = damageOf("You can make one extra attack as a Bonus Action with a different weapon, which must be a Melee weapon that lacks the Two-Handed property. You don't add your ability modifier to the extra attack's damage.");
	assert.deepEqual(next, {i1: "1d8", i3: "1d6", i5: "1d4", "feature:mind blades": "1d6-1"});
});

test("another attack uses the special weapon of the first one, and other conditions count", () => {
	const bonus = text => ids(text, "bonus");
	assert.deepEqual(bonus("When you make an attack with your dagger, you can use your bonus action to turn and make another attack against a target."), ["i5"]);
	assert.deepEqual(bonus("After you attack with a mace-like weapon, you can make one attack with that weapon as a bonus action."), [], "nobody knows this group of weapons");
	assert.deepEqual(bonus("You can make one extra attack as a Bonus Action. That extra attack must be made with a Light weapon."), ["i5"]);
	const quick = "For one minute, you can make two ranged or melee weapon attacks as a bonus action on each of your turns.";
	assert.deepEqual(bonus(`${quick} Melee attacks made in this way must be done using a weapon with the light property.`), ["i4", "i5"], "the ranged weapon stays");
	assert.deepEqual(bonus("You can make a single weapon attack as a bonus action, but it has disadvantage unless made with a weapon with the light property."), ["i1", "i2", "i3", "i4", "i5", "feature:mind blades"].concat(BODY));
	assert.deepEqual(bonus("You can make a single weapon attack with a one-handed ranged weapon as a bonus action."), ["i4"], "a thrown dagger is a melee weapon");
	assert.deepEqual(bonus("You can make a reckless attack with a melee weapon as a bonus action."), ["i1", "i2", "i3", "i5", "feature:mind blades"]);
	assert.deepEqual(bonus("You can use a bonus action to pray. Make a weapon attack against a creature within your reach."), [...MELEE, ...BODY]);
	assert.deepEqual(bonus("You can use a bonus action to make a melee weapon attack using an unarmed strike or simple weapon."), ["i3", "i5", ...BODY]);
});

test("an attack with damage of its own, or without damage, gives no values", () => {
	const isNone = [
		"You can use your reaction to throw a beam. Make a ranged weapon attack against it. On a hit, the beam deals 1d6 radiant damage.",
		"You can use your reaction to make a melee attack. On a hit, the creature takes bludgeoning damage equal to 2d10.",
		"You can use your reaction to make a melee attack. If it hits, instead of rolling damage that creature is restrained.",
		"You can use your reaction to make an attack roll. On a hit, deal double the damage die of the weapon.",
		"You can use your reaction to make an unarmed strike. You must use the Grapple option.",
	];
	for (const text of isNone) assert.deepEqual(ids(text), [], text);
	const [strike] = attacks("You can use your reaction to fight. When you do, make a single unarmed strike. On a hit, you can roll 1d8 in place of the normal damage of your unarmed strike.");
	assert.deepEqual([strike.id, strike.damage], ["unarmed", "1d8+3"]);
});

test("damage of a later turn is not the damage of the attack, and a natural weapon can stand beside the strike", () => {
	assert.deepEqual(ids("As a reaction, when an ally is hit, you can pull the enemy to a space within 5 feet of you and make a melee attack using a weapon against it. On a hit, your attack deals an extra 1d10 lightning damage. While it glows, the target takes 1d4 lightning damage at the start of each of its turns."), MELEE);
	assert.deepEqual(ids("When you make an attack with an unarmed strike or natural weapon you can make another attack with an unarmed strike or natural weapon as a bonus action.", "bonus"), BODY);
});

test("an attack without the ability modifier takes off the ability of its damage", () => {
	const claws = weapon("natural:claws", "Claws", "1d6+2", {natural: true, asStrike: true, ability: "str", damageAbility: "con"});
	const row = {type: "bonus", entries: ["As a bonus action, you can make one attack with your claws. You don't add your ability modifier to the damage of this attack."]};
	const [attack] = turnAttacks(row, {...FACTS, known: [claws], mod: {str: 4, con: 2}});
	assert.equal(attack.damage, "1d6");
});

test("an opportunity attack is a melee attack in all of its words", () => {
	for (const words of ["an opportunity attack", "an attack of opportunity"]) {
		assert.deepEqual(ids(`You can use your reaction to make ${words} against that creature.`), [...MELEE, ...BODY], words);
	}
});

test("strikes with a die of their own behind the attack give no values", () => {
	assert.deepEqual(ids("You can spend 1 point to make two unarmed strikes as a bonus action. You can use Dexterity for these unarmed strikes, which deal 1d4 bludgeoning damage on a hit.", "bonus"), []);
});

test("an attack without the ability modifier says so, for the export", () => {
	const known = [weapon("i1", "Old Longsword", "1d8+3", {ability: "str"}), weapon("i2", "Weak Bow", "1d6-1", {ability: "dex"}), weapon("i3", "Odd Rod", "1d6+1", {ability: "str", damageAbility: null})];
	const row = {type: "bonus", entries: ["You can make one attack as a bonus action. You don't add your ability modifier to the damage of the bonus attack."]};
	const shown = turnAttacks(row, {...FACTS, known, mod: {str: 3, dex: -1}}).map(a => [a.damage, a.damageAbility]);
	assert.deepEqual(shown, [["1d8", null], ["1d6-1", undefined], ["1d6+1", null]]);
});

test("a weapon attack is no unarmed strike in the rules of 2024, and it can be one in 2014", () => {
	const options = (text, ruleset) => turnAttacks({type: "bonus", entries: [text]}, {...FACTS, ruleset}).map(a => a.id);
	const weaponAttack = "You can make one melee weapon attack as a bonus action.";
	assert.deepEqual(options(weaponAttack, "2014"), [...MELEE, ...BODY]);
	assert.deepEqual(options(weaponAttack, "2024"), MELEE);
	const orStrike = "You can make one melee weapon attack or an Unarmed Strike as a bonus action.";
	for (const ruleset of ["2014", "2024"]) assert.deepEqual(options(orStrike, ruleset), [...MELEE, ...BODY], ruleset);
	assert.deepEqual(options("You can make a weapon attack or horns attack as a bonus action.", "2024").filter(id => BODY.includes(id)), ["natural:horns"]);
	const anyAttack = "You can make one melee attack as a bonus action.";
	assert.deepEqual(options(anyAttack, "2024"), [...MELEE, ...BODY]);
	assert.deepEqual(options("You can make one melee attack, using a weapon or an Unarmed Strike, as a bonus action.", "2024"), [...MELEE, ...BODY]);
});

test("\"that weapon\" is the one that the text describes before", () => {
	const bonus = text => ids(text, "bonus");
	assert.deepEqual(bonus("While you are wielding a finesse weapon, you can make one attack with that weapon as a bonus action."), ["i5"]);
	assert.deepEqual(bonus("When you attack with a ranged weapon that doesn't have the two-handed property, you can use a bonus action to make two attacks with that weapon."), ["i4"]);
	assert.deepEqual(bonus("When you make a ranged weapon attack, you can make one extra attack using that weapon as a bonus action."), ["i4", "i5", "feature:mind blades"]);
	assert.deepEqual(bonus("As a bonus action, you can use your heavy weapon to make an attack."), ["i2"]);
	assert.deepEqual(bonus("While you are wielding a heavy weapon, you can use a bonus action to make an attack against that creature with the weapon."), ["i2"]);
	assert.deepEqual(bonus("If you hit while wielding a heavy weapon with both hands, you may use your bonus action to make a single attack with that same weapon."), ["i2"]);
	assert.deepEqual(bonus("If you have a weapon integrated that has the Light or Finesse property you can spend 1 point. You can make an attack with that weapon as a bonus action."), bonus("You can make an attack with a weapon that has the light or finesse property as a bonus action."));
	assert.deepEqual(bonus("You are holding a versatile weapon. You can make one attack with that same weapon as a bonus action."), []);
});

test("a roll that only stops an attack, an attack of an ally, and an action that is not used give no values", () => {
	for (const text of [
		"As a reaction, make an attack roll with your weapon. If your roll is higher than the attack roll, the attack misses.",
		"You can use your reaction to make an unarmed strike, choosing an option other than Damage.",
		"As a reaction you can shout and grant one ally the opportunity to make an attack.",
		"Allies that hear you may make a weapon attack as a reaction.",
		"You can make an opportunity attack without using your reaction.",
		"You can make an opportunity attack without spending your reaction.",
		"You can use your reaction to make a melee attack. If your roll is higher than the attack roll, that attack automatically misses.",
		"You can use your reaction to make a melee attack. If you succeed, the spell has no effect.",
		"You can use your reaction to make a ranged weapon attack against the spell.",
		"You can use your reaction to make a ranged attack with your weapon against the opponent's projectile.",
		"You can use your reaction to make a thrown weapon attack against the projectile.",
		"You can use your reaction to make an unarmed strike, dealing poison damage equal to your level.",
		"You can use your reaction to make a melee attack. The butt of a two-handed bow deals 1d8 bludgeoning damage.",
		"You can use your reaction to make a melee attack. This attack uses your Charisma modifier for the attack and damage roll.",
	]) assert.deepEqual(ids(text), [], text);
});

test("a strike whose text gives a die in unknown words does not show the damage without a die", () => {
	const text = ["Your unarmed strikes deal damage as if they had a d6.", "You can make one unarmed strike as a bonus action."];
	assert.deepEqual(ids(text, "bonus"), ["natural:horns"]);
	for (const words of ["Your unarmed strike uses a d4 for damage.", "For you, unarmed strikes deal damage equal to your Song Die.", "Your Unarmed Strikes use the following damage dice in place of their normal damage."]) {
		assert.deepEqual(ids([words, text[1]], "bonus"), ["natural:horns"], words);
	}
	const known = [weapon("unarmed", "Unarmed Strike", "1d6+3", {unarmed: true, bonus: 3})];
	assert.deepEqual(turnAttacks({type: "bonus", entries: text}, {...FACTS, known}).map(a => a.damage), ["1d6+3"], "the sheet knows the die");
	const without = [...text, "You do not add your Strength modifier to the damage of the second attack."];
	const row = {type: "bonus", entries: [without[0], without.slice(1).join(" ")]};
	assert.deepEqual(turnAttacks(row, {...FACTS, known: [{...known[0], ability: "str"}], mod: {str: 3}}).map(a => a.damage), ["1d6"]);
});

test("the attack also belongs to the character when the text names allies beside it", () => {
	assert.deepEqual(ids("You and friendly creatures within 10 feet of you can use a reaction to make an opportunity attack."), [...MELEE, ...BODY]);
	assert.deepEqual(ids("Friendly creatures within 10 feet of you can use a reaction to make an opportunity attack."), []);
});

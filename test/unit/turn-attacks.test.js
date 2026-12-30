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
const FACTS = {known: KNOWN, namesOf: a => NAMES[a.id] || [], isWeaponName: word => ["longsword", "glaive", "quarterstaff", "shortbow", "dagger", "spear", "halberd"].includes(word)};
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
		"You can use your reaction to make a melee attack. You don't add your ability modifier to the damage.",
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

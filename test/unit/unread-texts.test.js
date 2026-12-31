// What the readers of texts must not read: the attack of another creature, a value under a condition, and what the text
// takes away. A missing value is better than a wrong one. Each reader has the words of the 2014 books and of the 2024
// books. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {betterStrikes} from "../../shared/engine/better-strikes.js";
import {featureWeapons} from "../../shared/engine/feature-weapons.js";
import {naturalWeapons} from "../../shared/engine/natural-weapons.js";
import {fixedValues} from "../../shared/engine/fixed-values.js";
import {textUses} from "../../shared/engine/text-uses.js";
import {turnAttacks} from "../../shared/engine/turn-attacks.js";

const named = text => [{name: "Gift", origin: "class", classKey: "c", entries: [text], feature: {state: null}}];
const ATTACKS = [
	{id: "sword", name: "Sword", damage: "1d8+3", properties: [], reach: 5},
	{id: "unarmed", name: "Unarmed Strike", damage: "4", properties: [], reach: 5, unarmed: true, bonus: 3},
];
const FACTS = {known: ATTACKS, mod: {str: 3}, namesOf: ({id}) => [id], isSimple: () => false, isWeaponName: word => word === "sword"};

const natural = text => naturalWeapons(named(text), 5);
const strikes = text => betterStrikes(named(text), [], {isArmored: false}, 5);
const created = text => featureWeapons(named(text), () => null);
const uses = text => [...textUses(named(text)).values()];
const turns = type => text => turnAttacks({type, entries: [text]}, FACTS);
const defenses = text => {
	const {resist, immune, speeds, senses} = fixedValues({name: "Gift", level: 1, entries: [text]});
	return [...resist, ...immune, ...speeds, ...senses];
};

/** The reader finds a value in the first text, and none in the others. */
function checkReader (read, good, bad) {
	assert.ok(read(good).length, `not read: ${good}`);
	for (const text of bad) assert.deepEqual(read(text), [], text);
}

test("natural weapons, 2014: another creature, a condition, and a weapon that is gone", () => {
	checkReader(natural, "Your claws are natural weapons. If you hit with them, you deal {@damage 1d6} slashing damage.", [
		"Your familiar's claws are natural weapons that deal {@damage 1d10} slashing damage.",
		"The spirit's claws are natural weapons that deal {@damage 1d10} slashing damage.",
		"Your mount's hooves are natural weapons that deal {@damage 1d10} bludgeoning damage.",
		"Your steed has hooves. Its hooves are natural weapons that deal {@damage 1d10} bludgeoning damage.",
		"Each ally within 30 feet of you grows claws. Their claws are natural weapons that deal {@damage 1d10} slashing damage.",
		"Your claws are no longer natural weapons. They deal {@damage 1d6} slashing damage.",
		"Your claws would be natural weapons. They deal {@damage 1d6} slashing damage.",
		"Your claws are natural weapons. They deal {@damage 1d6} slashing damage, provided that you wear no gloves.",
		"Your claws are natural weapons. They deal {@damage 1d6} slashing damage as long as you wear no gloves.",
		"Your claws are natural weapons. They deal {@damage 1d6} slashing damage when the target is prone.",
		"Your claws are natural weapons. They deal {@damage 1d6} slashing damage as well as {@damage 1d6} fire damage.",
		"Your claws are natural weapons. They deal {@damage 1d6} slashing damage together with {@damage 1d6} fire damage.",
		"The creature's bite is a natural weapon. On a hit, it deals {@damage 2d8} piercing damage.",
		"The beast's horns are natural weapons. If it hits with them, the target takes {@damage 1d8} piercing damage.",
		"Your claws are natural weapons. If you hit with them, you deal {@damage 1d6} slashing damage to plants only.",
		"Your claws are natural weapons. If you hit with them, you deal {@damage 1d6} slashing damage if that creature is a plant.",
		"Your horns are natural melee weapons. When you hit with them, the target takes {@damage 1d6} piercing damage if it is a fiend.",
		"Your bite is a natural weapon. On a hit, it deals {@damage 1d4} piercing damage, or {@damage 2d12} piercing damage if the target is prone.",
		"Your sting is a natural weapon. On a hit, it deals piercing damage equal to {@damage 1d4} + your Wisdom modifier + poison damage equal to half your proficiency bonus.",
		"You no longer have claws. Previously, your claws were natural weapons that deal {@damage 1d8} slashing damage.",
		"Your tail is a natural weapon. It deals {@damage 1d6} bludgeoning damage, but you can't use it unless you are a dragon.",
	]);
});

test("natural weapons, 2024: another creature, a condition, and a weapon that is gone", () => {
	const hit = "When you hit with them, the strike deals {@damage 1d6} plus your Strength modifier Slashing damage";
	checkReader(natural, `You have claws that you can use to make Unarmed Strikes. ${hit}, instead of the normal damage of an Unarmed Strike.`, [
		"Your companion has claws that it can use to make Unarmed Strikes. When it hits with them, the strike deals {@damage 1d6} plus your Strength modifier Slashing damage.",
		`You have claws that you can use to make Unarmed Strikes. ${hit} if the target is a Construct.`,
		`You have claws that you can use to make Unarmed Strikes. ${hit} against Constructs.`,
		`You have claws that you can use to make Unarmed Strikes. ${hit} when the target is Prone.`,
		`You have claws that you can use to make Unarmed Strikes. ${hit} as long as the target is Prone.`,
		"Your spirit has claws that it can use to make Unarmed Strikes. When it hits with them, the strike deals {@damage 1d6} plus your Strength modifier Slashing damage.",
		`You have claws that you can use to make Unarmed Strikes. ${hit} to objects.`,
		`You have claws that you can use to make Unarmed Strikes. ${hit} plus Poison damage equal to your Proficiency Bonus.`,
		`You no longer have claws that you can use to make Unarmed Strikes. ${hit}.`,
	]);
});

test("an option that the player can take later gives no weapon, in the words of both versions", () => {
	const texts = [
		"As a bonus action, you can make a melee spell attack against a creature within 5 feet of you. On a hit, the target takes {@damage 1d8} + your Wisdom modifier radiant damage.",
		"As a Bonus Action, you can make a melee spell attack against a creature within 5 feet of you. On a hit, the attack deals Radiant damage equal to {@damage 1d8} plus your Wisdom modifier.",
	];
	for (const text of texts) {
		const read = entry => featureWeapons([{...named(text)[0], entries: [entry]}], () => null).length;
		const light = {type: "optfeature", name: "Light", entries: [text]};
		assert.deepEqual([read(light), read({type: "options", count: 1, entries: [light]})], [1, 0], text);
	}
});

test("better unarmed strikes, 2014: some targets, some hits, and a condition", () => {
	checkReader(strikes, "Your unarmed strikes deal {@damage 1d6} bludgeoning damage.", [
		"Once per long rest, your unarmed strikes deal {@damage 2d10} bludgeoning damage.",
		"Your unarmed strikes deal {@damage 1d6} bludgeoning damage against undead.",
		"Your unarmed strikes deal {@damage 1d6} bludgeoning damage to objects and structures.",
		"On a critical hit, your unarmed strikes deal {@damage 2d6} bludgeoning damage.",
		"If you are not wearing armor, your unarmed strikes deal {@damage 1d10} bludgeoning damage.",
		"Your enemies believe your unarmed strikes deal {@damage 1d12} bludgeoning damage.",
		"While you are below 0 degrees, your unarmed strikes deal {@damage 1d6} cold damage.",
		"Your unarmed strikes deal {@damage 1d4} bludgeoning damage and {@damage 3d6} fire damage.",
		"Your ally's unarmed strikes deal {@damage 1d6} bludgeoning damage.",
		"Your unarmed strikes deal {@damage 1d4} bludgeoning damage as well as {@damage 3d6} fire damage.",
		"Your unarmed strikes no longer deal {@damage 1d6} bludgeoning damage.",
	]);
});

test("better unarmed strikes, 2024: some targets, and a condition", () => {
	const hit = "When you hit with your Unarmed Strike, you can deal Bludgeoning damage equal to {@damage 1d6} plus your Strength modifier";
	checkReader(strikes, `${hit} instead of the normal damage of an Unarmed Strike.`, [
		`${hit} if the target is a Construct.`,
		`${hit} against Undead.`,
		"When your ally hits with an Unarmed Strike, it can deal Bludgeoning damage equal to {@damage 1d6} plus your Strength modifier.",
	]);
});

test("created weapons: another creature, a condition, and a weapon that is none, in the words of both books", () => {
	const blade = "The blade counts as a simple melee weapon for you";
	checkReader(created, `${blade}. It deals {@damage 1d8} fire damage on a hit.`, [
		"The spirit fights for you. Your servant has a blade, which is a simple melee weapon that deals {@damage 1d8} fire damage on a hit.",
		`${blade}. It deals {@damage 1d8} fire damage to undead only.`,
		`${blade}. It deals {@damage 1d8} fire damage if the target is a fiend.`,
		`${blade}. It deals {@damage 1d8} Fire damage against Fiends.`,
	]);
});

test("attacks of a turn: another creature, a condition for the damage, and an attack that the text forbids", () => {
	checkReader(turns("bonus"), "As a bonus action, you can make one melee weapon attack.", [
		"As a bonus action, you can command your wolf to make one melee weapon attack.",
		"You can't make a melee weapon attack as a bonus action.",
	]);
	checkReader(turns("reaction"), "You can take a Reaction to make one melee attack against the target.", [
		"Your ally can take a Reaction to make one melee attack against the target.",
		"You can't take a Reaction to make one melee attack against the target.",
	]);
});

test("uses: another number, another rest, and the uses of another creature", () => {
	checkReader(uses, "Once you use this feature, you can't use it again until you finish a long rest.", [
		"Once your companion uses this feature, it can't use it again until it finishes a long rest.",
		"Once a creature uses this feature, you can't use it again until you finish a long rest, unless the creature is a fiend.",
	]);
	checkReader(uses, "You can use this feature twice, and you regain all expended uses when you finish a Long Rest.", [
		"You can use this feature twice against each creature, and you regain all expended uses when you finish a Long Rest.",
	]);
});

test("defenses, speeds and senses: another creature, a condition, and what the text denies", () => {
	checkReader(defenses, "You have resistance to fire damage.", [
		"Your familiar has resistance to fire damage.",
		"You have resistance to fire damage while you are raging.",
		"You don't have resistance to fire damage.",
	]);
	checkReader(defenses, "You have a Fly Speed equal to your Speed.", [
		"Your steed has a Fly Speed equal to your Speed.",
		"You have a Fly Speed equal to your Speed until the end of the turn.",
	]);
});

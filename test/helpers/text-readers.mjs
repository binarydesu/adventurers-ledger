// All readers of texts behind one table, for the comparison of two commits and for the check of slow patterns.
import fs from "node:fs";
import path from "node:path";

const LEVELS = [1, 5, 11, 20];

/** The attacks of a character for the rows of the action list. */
const ATTACKS = [
	["longsword", "1d8+3", {versatile: "1d10+3", properties: ["V"]}],
	["glaive", "1d10+3", {reach: 10, properties: ["H", "R", "2H"]}],
	["dagger", "1d4+3", {range: "20/60", properties: ["F", "L", "T"], monk: true}],
	["shortbow", "1d6+2", {reach: null, range: "80/320", properties: ["2H"]}],
	["bite", "1d6+3", {natural: true, asStrike: true}],
	["claws", "1d4+3", {natural: true, asStrike: true}],
	["unarmed strike", "4", {unarmed: true, bonus: 3}],
].map(([name, damage, more]) => ({id: name, name, damage, damageType: "slashing", ability: "str", reach: 5, properties: [], ...more}));
const WEAPONS = new Set(["longsword", "glaive", "dagger", "shortbow"]);
const FACTS = {
	known: ATTACKS,
	mod: {str: 3, dex: 2, con: 1, int: 0, wis: 0, cha: 0},
	namesOf: ({name}) => (WEAPONS.has(name) ? [name] : []),
	isSimple: ({name}) => name === "dagger",
	isWeaponName: word => WEAPONS.has(word),
};
const STYLE = {isArmored: false, hasEmptyHands: true};

/** What a row of the action list allows. */
const rowValues = (m, row) => ({type: row.type, name: row.name, attacks: m.turnAttacks(row, FACTS), special: m.specialAttack(row, ATTACKS)});

/** For each reader, what it gives for one text of `featureTexts`. `m` has the modules of `loadReaders`. */
export const READERS = {
	"natural-weapons": (m, one) => LEVELS.map(level => m.naturalWeapons([one], level)),
	"better-strikes": (m, one) => LEVELS.map(level => m.betterStrikes([one], one.classes(level), STYLE, level)),
	"feature-weapons": (m, one, findItem) => m.featureWeapons([one], findItem),
	"weapon-options": (m, one) => m.weaponOptions(one),
	"text-uses": (m, one) => [...m.textUses([one]).values()],
	"text-grants": (m, one) => {
		const {times, ...grants} = m.textGrants(one.feature);
		return [grants, times > 1 ? times : null, m.fixedValues(one.feature)];
	},
	// An older commit can lack this module.
	"text-proficiencies": (m, one) => m.textProficiencies?.(one.feature) ?? null,
	"armor-and-slots": (m, {feature: {entries = []}}) => [m.parseNaturalArmor(entries), m.naturalArmorBonus(entries), m.allowsSlots(entries)],
	"mastery-rules": (m, one) => {
		const idx = {itemMasteries: new Map([["gift|xphb", one]])};
		const [{missDamage, save}] = m.masteryRules(idx, {mastery: ["Gift|XPHB"]}, {abilityMod: 3, pb: 2});
		return [missDamage, save, m.masteryEnd(one)];
	},
	"actions": (m, one) => m.featureActions([one.feature]).map(row => rowValues(m, row)),
};

const MODULES = [
	"natural-weapons", "better-strikes", "feature-weapons", "weapon-options", "text-uses", "text-grants", "mastery-rules", "actions", "turn-attacks",
	"natural-armor", "spell-list", "text-proficiencies",
];

/** The functions of the readers in the working copy or the older commit below `root`. */
export async function loadReaders (root) {
	const files = MODULES.map(name => path.join(root, `shared/engine/${name}.js`)).filter(file => fs.existsSync(file));
	return Object.assign({}, ...await Promise.all(files.map(file => import(file))));
}

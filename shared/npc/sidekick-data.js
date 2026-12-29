// The part of a sidekick that its NPC stores, and what follows from it. Pure functions without the game data, so a
// sidekick keeps its values when the source of its class is gone. An NPC stores its values as they are now, and beside them
//   sidekick: {class: {key, name}, levels: [level, ...], parties: [{id}]}
// The number of levels is the level. A level has only what it has changed, so the last one can be taken back:
//   {hp, scores: {str: 2}, saves: ["dex"], skills: ["stealth"], expertise: ["stealth"], attack: 2, ac: 1, features: [{name, entries}],
//    cast: {cantrips: 2, spells: 3, slots: [3]}, role: {name, ability, classes: ["wizard"], title}}
// `hp` is the roll of the hit die, and null is the average. `attack` and `ac` are the bonus to all attack rolls and to the
// armor class. `cast` has all numbers of the level. `role` says which score the sidekick casts with and whose spells it
// can choose: class names, or none for all spells. Its `title` is the name of the feature. The chosen spells are not a part
// of a level: `spells` of the sidekick is [{name, source, level}]. `parties` are the parties where the sidekick travels.
// sidekick.js adds a level and takes one back.
import {averageHp} from "../engine/hit-points.js";
import {abilityMod} from "../util.js";
import {spellTag} from "./npc-text.js";

export const MAX_SIDEKICK_LEVEL = 20;
export const SIDEKICK_LIMITS = Object.freeze({parties: 50, features: 12, spells: 40, slots: 9, classes: 10});

const ABILITY_NAMES = {__proto__: null, str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma"};

/** The hit points that the levels add: the roll and the Constitution modifier for each one, but at least 1. */
export const levelHp = (levels, faces, mod) => levels.reduce((sum, {hp}) => sum + Math.max(1, (hp ?? averageHp(faces)) + mod), 0);

/** The features of the class for the stat block. When a later level has a feature with the same name, its text counts. */
export function sidekickFeatures (sidekick) {
	const features = new Map();
	for (const {features: added = []} of sidekick?.levels || []) for (const {name, entries} of added) features.set(name, {name, entries});
	return [...features.values()];
}

/** The bonus of the class to all attack rolls. */
export const attackBonus = sidekick => (sidekick?.levels || []).reduce((sum, x) => sum + (x.attack || 0), 0);

/**
 * The spellcasting of a sidekick, or null: {role, cantrips, spells, slots, dc, toHit, maxLevel}. `slots` starts with level 1,
 * and `maxLevel` is the highest level with slots.
 */
export function sidekickCasting (npc) {
	const levels = npc.sidekick?.levels || [];
	const role = levels.findLast(x => x.role)?.role;
	if (!role) return null;
	const {cantrips = 0, spells = 0, slots = []} = levels.findLast(x => x.cast)?.cast || {};
	const bonus = npc.pb + abilityMod(npc[role.ability]);
	return {role, cantrips, spells, slots, dc: 8 + bonus, toHit: bonus + attackBonus(npc.sidekick), maxLevel: slots.findLastIndex(n => n > 0) + 1};
}

/** How many spells of the list are missing. A negative number is how many are too many. */
export function missingSpells (npc) {
	const {cantrips, spells} = sidekickCasting(npc);
	const count = npc.sidekick.spells.filter(s => !s.level).length;
	return {cantrips: cantrips - count, spells: spells - (npc.sidekick.spells.length - count)};
}

/** The spellcasting in the form of the bestiary: [] or one block. */
export function spellcastingOf (npc) {
	const casting = sidekickCasting(npc);
	if (!casting) return [];
	const {role, slots, dc, toHit} = casting;
	const spells = Object.fromEntries(Array.from({length: 10}, (_, level) => [level, {
		...(level && slots[level - 1] ? {slots: slots[level - 1]} : {}),
		spells: npc.sidekick.spells.filter(s => s.level === level).map(s => spellTag(s) ?? s.name),
	}]));
	const title = role.name ? `${role.name}. ` : "";
	const values = `(spell save {@dc ${dc}}, {@hit ${toHit}} to hit with spell attacks)`;
	const header = `${title}The spellcasting ability is ${ABILITY_NAMES[role.ability]} ${values}.`;
	return [{name: role.title, type: "spellcasting", ability: role.ability, headerEntries: [header], spells}];
}

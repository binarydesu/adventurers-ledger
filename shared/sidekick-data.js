// The part of a sidekick that its NPC stores, and what follows from it. Pure functions without the game data, so a
// sidekick keeps its values when the source of its class is gone. An NPC stores its values as they are now, and beside them
//   sidekick: {class: {key, name}, levels: [level, ...], parties: [{id}]}
// The number of levels is the level. A level has only what it has changed, so the last one can be taken back:
//   {hp, scores: {str: 2}, saves: ["dex"], skills: ["stealth"], expertise: ["stealth"], attack: 2, ac: 1, features: [{name, entries}]}
// `hp` is the roll of the hit die, and null is the average. `attack` and `ac` are the bonus to all attack rolls and to the
// armor class. `parties` are the parties where the sidekick travels. sidekick.js adds a level and takes one back.

export const MAX_SIDEKICK_LEVEL = 20;
export const SIDEKICK_LIMITS = Object.freeze({parties: 50, features: 12});

export const averageRoll = faces => Math.floor(faces / 2) + 1;

/** The hit points that the levels add: the roll and the Constitution modifier for each one, but at least 1. */
export const levelHp = (levels, faces, mod) => levels.reduce((sum, {hp}) => sum + Math.max(1, (hp ?? averageRoll(faces)) + mod), 0);

/** The features of the class for the stat block. When a later level has a feature with the same name, its text counts. */
export function sidekickFeatures (sidekick) {
	const features = new Map();
	for (const {features: added = []} of sidekick?.levels || []) for (const {name, entries} of added) features.set(name, {name, entries});
	return [...features.values()];
}

/** The bonus of the class to all attack rolls. */
export const attackBonus = sidekick => (sidekick?.levels || []).reduce((sum, x) => sum + (x.attack || 0), 0);

// When a character may gain a level. The DM of a party chooses the way: free, by milestone or by experience
// points (XP). The server checks each new level with these functions, and the pages use them to show what is open.
// The XP that each level needs come from the game data. A party stores them with its rule, so that the server and a
// player without a connection need no game data for the check.

export const LEVELING_MODES = ["free", "milestone", "xp"];
export const MAX_XP = 1e7;
export const MAX_LEVEL = 20;

export class LevelingError extends Error {}

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** Whether `steps` has the XP of the levels 1 to 20: it starts with 0 and always grows. */
export function areSteps (steps) {
	if (!Array.isArray(steps) || steps.length !== MAX_LEVEL || steps[0] !== 0) return false;
	return steps.every((n, i) => Number.isInteger(n) && n <= MAX_XP && (!i || n > steps[i - 1]));
}

/** The checked rule of a party, or null for the usual one: each player gains levels freely. */
export function parseLeveling (input) {
	if (input == null) return null;
	if (!isObj(input) || !LEVELING_MODES.includes(input.mode)) throw new LevelingError("unknown way to gain levels");
	if (input.mode === "xp" && !areSteps(input.steps)) throw new LevelingError("the experience points of the levels are missing");
	const averageHp = input.averageHp === true;
	const multiclass = input.multiclass !== false;
	if (input.mode === "free" && !averageHp && multiclass) return null;
	return {mode: input.mode, averageHp, multiclass, steps: areSteps(input.steps) ? [...input.steps] : null};
}

/** The highest level that this number of XP reaches. */
export function levelOfXp (xp, steps) {
	return areSteps(steps) ? Math.max(1, steps.filter(n => n <= (xp || 0)).length) : 1;
}

/** The XP that count: a character that began at a higher level has at least the XP of this level. */
export function countedXp (xp, level, steps) {
	return Math.max(xp || 0, (areSteps(steps) && steps[level - 1]) || 0);
}

/**
 * The level that a character may reach now. `granted` is the level that the DM released. The level that the
 * character has always counts.
 */
export function mayReach ({leveling, granted = null, level, xp = null}) {
	if (!leveling || leveling.mode === "free") return MAX_LEVEL;
	const byXp = leveling.mode === "xp" ? levelOfXp(countedXp(xp, level, leveling.steps), leveling.steps) : 0;
	return Math.min(MAX_LEVEL, Math.max(granted || 0, level, byXp));
}

/**
 * Whether the level-up button lights up: the DM released a level, or the XP are enough. `steps` are the ones
 * of the game data, for a character without a rule of a party.
 */
export function levelIsReady ({leveling, granted, level, xp, steps = null}) {
	if (!level || level >= MAX_LEVEL) return false;
	if (leveling && leveling.mode !== "free") return mayReach({leveling, granted, level, xp}) > level;
	return xp != null && levelOfXp(xp, steps) > level;
}

const classesOf = levels => new Set(levels.map(l => l.class)).size;

/** Whether a level has a roll that the character did not have. A roll can move with its level when an earlier level goes. */
function hasNewRoll (before, after) {
	const left = before.map(l => `${l?.class}:${l?.hp}`);
	return after.some(l => {
		if (l?.hp == null) return false;
		const place = left.indexOf(`${l.class}:${l.hp}`);
		if (place >= 0) left.splice(place, 1);
		return place < 0;
	});
}

/** Why the rule of the party does not allow the new class levels: "locked", "multiclass", "hp", or null when it does. */
export function levelProblem (before, after, {leveling, granted, xp}) {
	if (!leveling || !Array.isArray(after)) return null;
	if (after.length > before.length && after.length > mayReach({leveling, granted, level: before.length, xp})) return "locked";
	if (!leveling.multiclass && classesOf(after) > Math.max(1, classesOf(before))) return "multiclass";
	if (leveling.averageHp && hasNewRoll(before, after)) return "hp";
	return null;
}

// The additional abilities of a variant of the rules: Honor and Sanity. They work like the six standard ones, but no
// class, item or monster has them. A character document keeps them beside the six scores:
// - `abilities.more`: {hon: 11}, the score at character creation. Without a value, the Decision about the scores is open.
// - `abilities.moreRolled`: {hon: 14}, what the player rolled for it.
// - `state.scoreChange`: {hon: -1}, what happened to the score during play. It is play state, so the DM can change it too.
// The values stay when the DM switches the variant off.
import {ABILITIES, POINT_BUY_BUDGET, POINT_COST, STANDARD_ARRAY} from "../util.js";

const OF_VARIANT = {honor: "hon", sanity: "san"};
export const MORE_ABILITIES = Object.values(OF_VARIANT);
/** What the standard array gets for each additional ability. Its points are what point buy gets. It counts while the player did not answer. */
export const MORE_SCORE = 11;
/** Only a score that a level can raise gets the increases that the player places freely. The DM alone changes Honor. */
export const RAISED_BY_LEVELS = ["san"];
/** The DM cannot award more than this, or take away more. */
export const [MIN_SCORE, MAX_SCORE] = [1, 20];

/** The additional abilities that these variants of a party have. */
export const moreAbilities = variants => Object.keys(OF_VARIANT).filter(kind => variants?.[kind]).map(kind => OF_VARIANT[kind]);
/** A list of the data that has all six abilities has the additional ones that a level can raise too. */
export const withFreeAbilities = (list, free) => (ABILITIES.every(ab => list.includes(ab)) ? [...new Set([...list, ...free])] : list);
/** The abilities on an evaluated sheet: the six, and the additional ones of the party. */
export const abilitiesOf = sheet => [...ABILITIES, ...MORE_ABILITIES.filter(ab => Object.hasOwn(sheet?.scores || {}, ab))];

const isScore = v => Number.isInteger(v) && v >= 1 && v <= 30;
const clamp = (v, open) => {
	const n = Math.trunc(Number(v));
	return Number.isFinite(n) ? Math.max(1, Math.min(30, n)) : open;
};
const sorted = list => [...list].map(Number).sort((a, b) => a - b);
const same = (a, b) => a.length === b.length && sorted(a).every((v, i) => v === sorted(b)[i]);

/** The score of character creation. `abilities` is the part of the document. */
export function baseScore (abilities, ab) {
	if (!MORE_ABILITIES.includes(ab)) return clamp(abilities?.base?.[ab], 10);
	return isScore(abilities?.more?.[ab]) ? abilities.more[ab] : MORE_SCORE;
}
/** The additional abilities that still need a score. */
export const openAbilities = (abilities, more) => more.filter(ab => !isScore(abilities?.more?.[ab]));

/** A copy of the part of the document with these scores of character creation. `null` opens an additional ability again. */
export function withScores (abilities, scores) {
	const next = {...abilities, base: {...abilities?.base}};
	for (const [ab, v] of Object.entries(scores)) {
		if (!MORE_ABILITIES.includes(ab)) next.base[ab] = v;
		else if (v !== null) next.more = {...next.more, [ab]: v};
		else if (next.more) delete (next.more = {...next.more})[ab];
	}
	return next;
}

export const standardArray = more => [...STANDARD_ARRAY, ...more.map(() => MORE_SCORE)];
export const pointBudget = more => POINT_BUY_BUDGET + more.length * POINT_COST[MORE_SCORE];
/** The rolled scores: those of the six, and one for each additional ability that has a roll. */
export const rolledScores = (abilities, more) => [...(abilities?.rolled || []), ...more.map(ab => abilities?.moreRolled?.[ab]).filter(isScore)];
export const pointsSpent = (abilities, more) => [...ABILITIES, ...more].reduce((sum, ab) => sum + (POINT_COST[baseScore(abilities, ab)] ?? 99), 0);

/** Whether the scores are the ones that the method of character creation gives. Point buy only gets a warning. */
export function scoresFit (abilities, more = []) {
	const scores = [...ABILITIES, ...more].map(ab => baseScore(abilities, ab));
	if (openAbilities(abilities, more).length) return false;
	if (abilities?.method === "standard") return same(scores, standardArray(more));
	return abilities?.method !== "roll" || (Array.isArray(abilities.rolled) && abilities.rolled.length === 6 && same(scores, rolledScores(abilities, more)));
}

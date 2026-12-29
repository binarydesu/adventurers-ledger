// The values of an NPC that the app computes: the proficiency bonus from the challenge rating or from the level of a
// sidekick, and the saves, the skills,
// the initiative, passive Perception and the hit points from the scores. Pure functions. Each value has a key: "pb",
// "initiative", "passive", "hpDice" (the hit dice), "hp" (the hit points), "save.dex", "skill.stealth".
//
// An NPC stores its values where a stat block has them, and beside them only what the rules need:
//   prof: {save: {dex: 1}, skill: {stealth: 2}, initiative: 0}   1 is proficient, 2 is expertise
//   own:  ["hp", "save.dex"]                                     the keys of the values that the DM has overwritten
// `withComputed` computes all values that are not in `own`. So a change of a score, of the challenge rating or of the hit
// dice is a change of this one field, and `parseNpc` does the rest.
import {ABILITIES, SKILLS, abilityMod, crToPb, profBonus} from "../util.js";
import {levelHp} from "./sidekick-data.js";

const HIT_DICE = {__proto__: null, T: 4, S: 6, M: 8, L: 10, H: 12, G: 20};
export const MAX_HIT_DICE = 999;

/** A bonus as a stat block stores it: "+3" or "-1". */
export const signed = n => (n < 0 ? `-${-n}` : `+${n}`);

/** The sum of a dice text such as "3d8 + 3": [{sign, count, faces}], with no faces for a number. Null for another text. */
function terms (formula) {
	const text = String(formula ?? "").replace(/\s+/g, "").replace(/−/g, "-").toLowerCase();
	if (!/^\d+(d\d+)?([+-]\d+(d\d+)?)*$/.test(text)) return null;
	return [...text.matchAll(/([+-]?)(\d+)(?:d(\d+))?/g)].map(([, sign, count, faces]) => ({
		sign: sign === "-" ? -1 : 1, count: Number(count), faces: faces ? Number(faces) : null,
	}));
}

/** The number of hit dice in the text of the hit dice, or null. */
export const hitDiceCount = formula => terms(formula)?.find(x => x.faces)?.count || null;

/** The hit die of a size. The larger one counts for "Medium or Small". */
const dieOfSize = size => Math.max(0, ...size.map(s => HIT_DICE[s] || 0)) || HIT_DICE.M;
/** The faces of the hit die of an NPC. Without hit dice, it is the one of the size. */
export const hitDie = ({hp, size}) => terms(hp.formula)?.find(x => x.faces)?.faces || dieOfSize(size);

/** The hit dice for this number of dice. */
export function hitDice (count, {size, con}) {
	const mod = count * abilityMod(con);
	return `${count}d${dieOfSize(size)}${mod ? ` ${mod < 0 ? "-" : "+"} ${Math.abs(mod)}` : ""}`;
}

/** The average of the hit dice, at least 1. Null for a text without dice. */
export function averageHp (formula) {
	const sum = average(formula);
	return sum === null ? null : Math.min(99999, Math.max(1, Math.floor(sum)));
}
function average (formula) {
	const all = terms(formula);
	return all?.some(x => x.faces) ? all.reduce((sum, {sign, count, faces}) => sum + sign * (faces ? count * (faces + 1) / 2 : count), 0) : null;
}

/** The hit points of an NPC. The last hit dice of a sidekick are the ones of its levels, and each has a roll of its own. */
function hitPoints ({hp, con, size, sidekick}) {
	if (!sidekick || !hitDiceCount(hp.formula)) return averageHp(hp.formula);
	const [faces, mod, {levels}] = [hitDie({hp, size}), abilityMod(con), sidekick];
	const own = Math.floor(average(hp.formula) - levels.length * ((faces + 1) / 2 + mod));
	return Math.min(99999, (hitDiceCount(hp.formula) > levels.length ? Math.max(1, own) : 0) + levelHp(levels, faces, mod));
}

/** The keys of all values of an NPC. A value comes after the ones that it depends on. */
export const valueKeys = npc => [
	"pb", ...ABILITIES.map(a => `save.${a}`), ...Object.keys(npc.skill).map(k => `skill.${k}`), "initiative", "passive", "hpDice", "hp",
];

/** False for a skill that the rules do not have. Its value is always the one of the DM or of the copy. */
export const canCompute = key => !key.startsWith("skill.") || key.slice(6) in SKILLS;

/** What the rules give for a value, from the NPC with its other values. A save without proficiency is the plain modifier. */
export function computedValue (npc, key) {
	const [kind, name] = key.split(".");
	const mod = a => abilityMod(npc[a]);
	switch (kind) {
		case "pb": return npc.sidekick ? profBonus(npc.sidekick.levels.length) : crToPb(npc.cr);
		case "save": return signed(mod(name) + (npc.prof.save[name] || 0) * npc.pb);
		case "skill": return signed(mod(SKILLS[name]) + (npc.prof.skill[name] || 1) * npc.pb);
		case "initiative": return mod("dex") + npc.prof.initiative * npc.pb; // the 2024 rules have the proficiency
		// A bonus such as "+2 plus PB" counts with its number.
		case "passive": return Math.max(0, Math.min(99, 10 + (parseInt(npc.skill.perception, 10) || (npc.skill.perception ? 0 : mod("wis")))));
		case "hpDice": {
			const count = hitDiceCount(npc.hp.formula);
			return count ? hitDice(Math.min(MAX_HIT_DICE, count), npc) : null;
		}
		default: return hitPoints(npc);
	}
}

/** The value of an NPC with this key. The text of the hit points is one of the forms of the hit dice. */
export function valueOf (npc, key) {
	const [kind, name] = key.split(".");
	return name ? npc[kind][name] : kind === "hp" ? npc.hp.average : kind === "hpDice" ? npc.hp.formula || npc.hp.special : npc[kind];
}

/** Whether two values are the same, whatever the way to write a bonus or the hit dice. */
function same (a, b) {
	const tidy = v => String(v ?? "").replace(/\s+/g, "").replace(/−/g, "-").replace(/^\+/, "").toLowerCase();
	return tidy(a) === tidy(b);
}

/**
 * `prof` and `own` for an NPC that has only values: a copy of a monster, or an NPC from before the app computed values. A
 * save or a skill of a stat block is proficient. A value that is not the computed one counts as overwritten.
 */
export function readValues (npc) {
	const out = {...npc, prof: {save: Object.fromEntries(Object.keys(npc.save).map(a => [a, 1])), skill: {}, initiative: 0}, own: []};
	for (const key of valueKeys(npc)) {
		const value = valueOf(npc, key);
		const [kind, name] = key.split(".");
		if (key === "pb") out.pb = value ?? computedValue(out, key);
		if (value === undefined) continue; // the stat block does not name it
		const fits = level => {
			if (name) out.prof[kind][name] = level;
			else out.prof[kind] = level;
			return same(value, computedValue(out, key));
		};
		if (kind === "skill" && canCompute(key)) fits(2) || fits(1);
		if (kind === "initiative") fits(2) || fits(1) || fits(0);
		if (!canCompute(key) || !same(value, computedValue(out, key))) out.own.push(key);
	}
	return out;
}

/** Whether a value stays as it is: the DM has overwritten it, it comes from the copy, or the app cannot compute it. */
function isKept (npc, key, value) {
	if (!canCompute(key)) return true;
	// A text without hit dice is always the one of the DM or of the copy.
	if (key === "hpDice" && value && !hitDiceCount(npc.hp.formula)) return true;
	if (!npc.own.includes(key)) return false;
	// The hit points and passive Perception can be empty. All other values need one, or they count as computed.
	return key === "hp" || key === "passive" ? value !== undefined : value != null && value !== "";
}

/** The NPC with all values that the DM has not overwritten computed again. */
export function withComputed (npc) {
	const {average: _average, formula, special, ...hp} = npc.hp;
	const out = {...npc, save: {}, skill: {}, own: [], hp: {average: null, ...hp, ...(formula ? {formula} : {}), ...(special ? {special} : {})}};
	for (const key of valueKeys(npc)) {
		const [kind, name] = key.split(".");
		const old = valueOf(npc, key);
		const kept = isKept(npc, key, old);
		if (kept) out.own.push(key);
		const value = kept ? old : computedValue(out, key);
		if (name) {
			if (kind === "skill" || kept || npc.prof.save[name]) out[kind][name] = value;
		} else if (kind === "hp") out.hp.average = value;
		else if (kind !== "hpDice") out[kind] = value;
		else if (!kept && value) out.hp.formula = value;
	}
	return out;
}

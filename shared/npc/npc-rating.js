// A target challenge rating for an NPC: the new values follow the averages of the monsters in the data of the operator
// (server/data/monster-averages.js). Pure functions, and no numbers of their own. `ratingChanges` gives the old and the new
// values, and `applyRating` takes the ones that the DM has chosen.
//
// A value is multiplied by the ratio of the averages of both ratings, so an NPC that is tougher than others stays tougher.
// An NPC that has no values yet, from an empty form, gets the averages themselves.
import {parseDice, DICE_LIMITS} from "../dice.js";
import {crToNumber, crToPb} from "../util.js";
import {average as diceAverage, unroundedAverage} from "./npc-attack.js";
import {MAX_HIT_DICE, averageHp, hitDice, hitDiceCount} from "./npc-values.js";
import {ATTACK_LISTS, NPC_LISTS, npcStat, parseNpc} from "./npc.js";
import {freeText, mapSaveDcs, mapTexts, saveDcs} from "./npc-numbers.js";

/** With fewer monsters at a rating, the next ratings count too. */
export const MIN_MONSTERS = 5;

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const signed = n => (n < 0 ? `−${-n}` : `+${n}`);

/**
 * The average of one value ("hp", "ac", "hit", "damage" or "dc") at a rating. `table` is the part of the averages for one
 * rules version: {cr: {hp: [number of monsters, average], ...}}.
 * @returns {{average: number, ratings: string[]} | null} `ratings` are the ratings that it comes from
 */
export function averageAt (table, cr, value) {
	const list = Object.keys(table || {}).filter(x => table[x][value]).sort((a, b) => crToNumber(a) - crToNumber(b));
	const found = [];
	const take = x => x !== undefined && found.push(x);
	const above = list.findIndex(x => crToNumber(x) >= crToNumber(cr));
	let high = above < 0 ? list.length : above;
	let low = high - 1;
	if (list[high] === cr) take(list[high++]);
	const monsters = () => found.reduce((n, x) => n + table[x][value][0], 0);
	for (; monsters() < MIN_MONSTERS && (low >= 0 || high < list.length); low--, high++) {
		take(list[low]);
		take(list[high]);
	}
	if (!found.length) return null;
	return {average: found.reduce((sum, x) => sum + table[x][value][0] * table[x][value][1], 0) / monsters(), ratings: list.filter(x => found.includes(x))};
}

/** The average of dice without rounding, or null for a text that is no dice. */
function exactAverage (dice) {
	try {
		return unroundedAverage(dice);
	} catch {
		return null;
	}
}

/**
 * Dice with the same kind of die and an average near `target`: another number of dice and another bonus. Dice without a
 * bonus get none, and one die is the lowest number. A text that the app cannot change stays as it is.
 */
export function scaleDice (dice, target) {
	const old = exactAverage(dice);
	if (!(old > 0)) return dice;
	const terms = parseDice(dice);
	const first = terms.find(x => x.type === "dice" && x.sign > 0);
	if (terms.some(x => x.keep)) return dice;
	if (!first) return String(clamp(Math.round(target), 1, DICE_LIMITS.maxConstant));
	const factor = target / old;
	const half = x => (x.faces + 1) / 2;
	const count = n => clamp(Math.round(n), 1, DICE_LIMITS.maxCount);
	const others = terms.filter(x => x.type === "dice" && x !== first).map(x => ({...x, count: count(x.count * factor)}));
	const rest = others.reduce((sum, x) => sum + x.sign * x.count * half(x), 0);
	const bonus = terms.reduce((sum, x) => sum + (x.type === "dice" ? 0 : x.sign * x.value), 0);
	const main = {...first, count: count((target - rest - bonus * factor) / half(first))};
	const left = Math.round(target - rest - main.count * half(main));
	// The new bonus has the same sign as the old one.
	const lowest = bonus < 0 ? -DICE_LIMITS.maxConstant : 0;
	const highest = bonus > 0 ? DICE_LIMITS.maxConstant : 0;
	const next = clamp(left, lowest, highest);
	const signOf = n => (n < 0 ? " - " : " + ");
	const dicePart = (x, i) => `${i ? signOf(x.sign) : ""}${x.count}d${x.faces}`;
	return [main, ...others].map(dicePart).join("") + (next ? `${signOf(next)}${Math.abs(next)}` : "");
}

/**
 * The damage of an attack times `factor`. What one part loses or gains with whole dice, the next part makes good. A part with
 * a bonus comes last, because it can fit exactly.
 */
function scaleDamage (damage, factor) {
	const out = [...damage];
	let left = 0;
	for (const {d, i} of damage.map((d, i) => ({d, i})).sort((a, b) => /[+-]/.test(a.d.dice) - /[+-]/.test(b.d.dice))) {
		const target = exactAverage(d.dice) * factor + left;
		out[i] = {...d, dice: scaleDice(d.dice, Math.max(1, target))};
		left = target - exactAverage(out[i].dice);
	}
	return out;
}

const hpText = ({average, formula, special}) => (formula || special ? `${average ?? "–"} (${formula || special})` : String(average ?? "–"));
const amountText = dice => (/^\d+$/.test(dice) ? dice : `${diceAverage(dice)} (${dice})`);
const damageText = damage => damage.map(({dice, type}) => [amountText(dice), type].filter(Boolean).join(" ")).join(" + ");

const hasOwnHp = npc => npc.own.includes("hp") || npc.own.includes("hpDice");

/**
 * True for an NPC without values to start from: a rating is missing, or the form still has the armor class and the hit points
 * of an empty one.
 */
export function isBlank (npc) {
	if (npc.cr == null) return true;
	if (npc.from) return false;
	const hasEmptyArmor = npc.ac.length === 1 && npc.ac[0] === 10;
	return npc.cr === "0" || (hasEmptyArmor && hitDiceCount(npc.hp.formula) === 1 && !hasOwnHp(npc));
}

/** The hit points for a new average. The same kind of die stays, and the average belongs to the dice. Null when there are none. */
function newHp (npc, target) {
	const {average, formula, special} = npc.hp;
	const ownDice = npc.own.includes("hpDice");
	if (ownDice || (special && !formula)) {
		if (hitDiceCount(formula)) {
			const next = scaleDice(formula, target);
			return exactAverage(formula) ? {hp: {average: averageHp(next), formula: next}, own: ["hpDice"]} : null;
		}
		// A text such as "as many as its owner" stays, and only the number beside it changes.
		return average == null ? null : {hp: {...npc.hp, average: Math.max(1, Math.round(target))}, own: ownDice ? ["hpDice", "hp"] : ["hp"]};
	}
	if (!formula && average != null) return {hp: {average: Math.max(1, Math.round(target))}, own: ["hp"]};
	const one = exactAverage(hitDice(1, npc));
	const old = hitDiceCount(formula) || 1;
	const count = one > 0 ? target / one : old * target / (average || 1); // each die of a very low Constitution can give nothing
	const next = hitDice(clamp(Math.round(count), 1, MAX_HIT_DICE), npc);
	return {hp: {average: averageHp(next), formula: next}, own: []};
}

/** The armor for a new challenge rating, or null when it does not change. `usual` is the usual armor class for this rating. */
function newArmor (npc, armorNow, {scaled, usual, blank}) {
	if (!armorNow) return blank && !npc.ac.length ? [Math.round(usual)] : null;
	const factor = scaled(armorNow) / armorNow;
	const change = v => clamp(Math.round(v * factor), 1, 99);
	return npc.ac.map(a => {
		if (typeof a === "number") return change(a);
		return a.ac == null ? a : {...a, ac: change(a.ac)};
	});
}

/**
 * The changes of an NPC for a new challenge rating. `averages` is {2014: table, 2024: table}.
 * @returns {{blank: boolean, thin: object[], rows: object[]}} Without monsters for the rules version, `rows` is empty.
 *   `thin` is a list of {cr, ratings}: a rating with too few monsters, and the ratings that count for it. A row has `kind`,
 *   `name`, `from`, `to`, `checked` (undefined when the DM has nothing to choose), `own` for an overwritten value, and
 *   `ratings`, a list like `thin` for a value that fewer monsters have than hit points.
 */
export function ratingChanges (npc, cr, averages) {
	const table = averages?.[npc.ruleset];
	const blank = isBlank(npc);
	const pool = value => {
		const now = averageAt(table, cr, value);
		const before = blank ? null : averageAt(table, npc.cr, value);
		if (!now || (!blank && !before)) return null;
		// The ratings that count for a rating with too few monsters.
		const lists = [[npc.cr, before], [cr, now]]
			.filter(([rating, x]) => x && x.ratings.join() !== rating)
			.map(([rating, x]) => ({cr: rating, ratings: x.ratings}));
		return {to: now.average, from: before?.average, lists};
	};
	const pools = Object.fromEntries(["hp", "ac", "hit", "damage", "dc"].map(value => [value, pool(value)]));
	if (!pools.hp) return {blank, thin: [], rows: []};
	const thin = [...new Map(pools.hp.lists.map(x => [x.cr, x])).values()];
	/** The new value. A ratio says nothing about zero or less, so the difference counts there. */
	const scaled = (value, v) => {
		const {to, from} = pools[value];
		if (blank) return to;
		return v > 0 && from > 0 ? v * to / from : v + to - from;
	};
	const rows = [];
	const add = (value, row, isOwn = false) => {
		const ratings = (pools[value]?.lists || []).filter(x => !thin.some(y => y.cr === x.cr && y.ratings.join() === x.ratings.join()));
		rows.push({...row, checked: row.from === row.to || row.hint ? undefined : !isOwn, own: isOwn, ratings});
	};

	const base = npc.own.includes("hp") ? npc.hp.average : exactAverage(npc.hp.formula || "") ?? npc.hp.average;
	const hp = blank || base != null ? newHp(npc, Math.max(1, scaled("hp", base ?? 0))) : null;
	if (hp) add("hp", {id: "hp", kind: "hp", from: hpText(npc.hp), to: hpText(hp.hp), hp}, hasOwnHp(npc));

	if (pools.ac) {
		const armor = npcStat(npc);
		const ac = newArmor(npc, armor.ac, {scaled: v => scaled("ac", v), usual: pools.ac.to, blank});
		if (ac) add("ac", {id: "ac", kind: "ac", from: armor.acText || "–", to: npcStat({...npc, ac}).acText, ac});
	}

	const attacks = ATTACK_LISTS.flatMap(list => npc[list].flatMap((x, i) => (x.attack ? [{list, i, ...x}] : [])));
	for (const {list, i, name, attack} of attacks) {
		if (pools.hit) {
			const toHit = clamp(Math.round(scaled("hit", attack.toHit)), -20, 99);
			add("hit", {id: `hit.${list}.${i}`, kind: "hit", name, from: signed(attack.toHit), to: signed(toHit), list, i, attack: {toHit}});
		}
		const all = attack.damage.reduce((sum, d) => sum + exactAverage(d.dice), 0);
		if (pools.damage && all > 0) {
			const factor = scaled("damage", all) / all;
			const damage = scaleDamage(attack.damage, factor);
			const [from, to] = [attack.damage, damage].map(damageText);
			add("damage", {id: `damage.${list}.${i}`, kind: "damage", name, from, to, list, i, attack: {damage}});
		}
	}
	const entries = Object.keys(NPC_LISTS).flatMap(list => npc[list]);
	const dcs = [...new Set(entries.flatMap(x => saveDcs(freeText(x))))].sort((a, b) => a - b);
	const namesWith = dc => [...new Set(entries.filter(x => saveDcs(freeText(x)).includes(dc)).map(x => x.name))];
	for (const dc of pools.dc ? dcs : []) {
		const to = clamp(Math.round(scaled("dc", dc)), 1, 99);
		add("dc", {id: `dc.${dc}`, kind: "dc", name: namesWith(dc).join(", "), from: String(dc), to: String(to), dc});
	}
	// An empty form has no attack yet, so the DM only sees what is usual.
	if (blank) {
		if (pools.hit && !attacks.length) add("hit", {id: "hit", kind: "hit", hint: true, from: "–", to: signed(Math.round(pools.hit.to))});
		if (pools.damage && !attacks.length) add("damage", {id: "damage", kind: "damage", hint: true, from: "–", to: String(Math.round(pools.damage.to))});
		if (pools.dc && !dcs.length) add("dc", {id: "dc", kind: "dc", hint: true, from: "–", to: String(Math.round(pools.dc.to))});
	}
	add("pb", {id: "pb", kind: "pb", from: signed(npc.pb), to: signed(crToPb(cr))}, npc.own.includes("pb"));
	return {blank, thin, rows};
}

/** The NPC with the new challenge rating and the values of the chosen rows. `chosen` has the ids. */
export function applyRating (npc, cr, rows, chosen) {
	const next = {...npc, cr, own: [...npc.own]};
	const dcs = new Map();
	const drop = (...keys) => {
		next.own = next.own.filter(k => !keys.includes(k));
	};
	for (const row of rows) {
		if (row.checked === undefined) continue;
		if (!chosen.has(row.id)) {
			// The bonus follows the rating by itself, so the old one becomes a value of the DM.
			if (row.kind === "pb" && !next.own.includes("pb")) next.own.push("pb");
		} else if (row.kind === "pb") drop("pb");
		else if (row.kind === "hp") {
			next.hp = row.hp.hp;
			drop("hp", "hpDice");
			next.own.push(...row.hp.own);
		} else if (row.kind === "ac") next.ac = row.ac;
		else if (row.kind === "dc") dcs.set(row.dc, Number(row.to));
		else next[row.list] = next[row.list].map((x, i) => (i === row.i ? {...x, attack: {...x.attack, ...row.attack}} : x));
	}
	if (dcs.size) {
		const change = entries => mapTexts(entries, str => mapSaveDcs(str, dc => dcs.get(dc) ?? dc));
		const withNewDcs = x => (x.attack ? {...x, attack: {...x.attack, extra: change(x.attack.extra)}} : {...x, entries: change(x.entries)});
		for (const list of Object.keys(NPC_LISTS)) next[list] = next[list].map(withNewDcs);
	}
	// A new NPC can still be without a name.
	return next.name ? parseNpc(next) : {...parseNpc({...next, name: "x"}), name: ""};
}

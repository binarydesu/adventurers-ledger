// Casting a spell from the sheet: what a cast can spend, the dice of a spell at a slot level, and the change of
// the play state. The results hold ids and numbers. The client turns them into text. The data is untrusted,
// so every field is checked.
import {stripTags} from "../util.js";
import {parseDice} from "../dice.js";
import {setConcentration} from "./concentration.js";
import {countersNamed, spendUses, usesLeft} from "./counters.js";
import {canMakeSlot, makeSlot, pointCost, spentPoints} from "./spell-points.js";

// -------------------------------------------------------------------------------------------------
// What a cast can spend

/** Usage notes that a character pays with the uses of a resource of the sheet. */
const LIMITED = new Set(["longRest", "shortRest", "per"]);
/** Usage notes of a granted spell that the character can also cast with its spell slots. */
const WITH_SLOTS = new Set(["always", "known", "slots", "spellPoints"]);
/** Usage notes that cost nothing. */
const FREE = new Set(["will", "innate"]);

/** Whether a row of the Spells tab can be cast as a ritual. `block` is the box of a class, or null. */
export function canRitual (spell, row, {ruleset, block}) {
	if (!spell?.meta?.ritual || !spell.level) return false;
	const usage = row.usage || [];
	if (usage.some(u => u.id === "ritual")) return true;
	if (row.from?.type === "item") return false;
	// 2024: every caster can cast a prepared spell with the Ritual tag as a ritual.
	if (ruleset === "2024") return true;
	// 2014: only the Ritual Casting of a class allows it, for the spells of that class.
	return Boolean(block?.ritual) && (!row.from || ["class", "subclass"].includes(row.from.type));
}

const left = (max, used) => Math.max(0, max - Math.max(0, used || 0));

/**
 * The ways to cast the spell of a row. `kind` is "slot", "points" (a slot that spell points make), "pact", "use" (a
 * resource of the sheet), "free", "ritual" or "dice" (no cost, for a use that Ledger does not know). A slot or use that
 * is spent is not listed.
 * `slotsFit` tells whether this spell can use spell slots at all, so that the client can say when none is free.
 * `spent` is the name of a use that has too few left for this cast, or null.
 */
export function castChoices ({spell, row, sheet, state, ruleset, block = null}) {
	if (!spell) return {choices: [], slotsFit: false, spent: null};
	// A cantrip costs nothing, except one that an item gives for charges.
	if (!spell.level && !row.charges?.length) return {choices: [{id: "free", kind: "free", level: 0}], slotsFit: false, spent: null};
	const usage = row.usage || [];
	const choices = [];
	const limited = sheet.resources.filter(r => !r.unlimited);
	const resource = id => limited.find(r => r.id === id);
	let spent = null;
	const addUse = (res, count) => {
		if (!res) return false;
		const free = usesLeft(state, res);
		if (free < count) spent = res.name;
		else choices.push({id: `use:${res.id}`, kind: "use", level: row.castLevel || spell.level, resourceId: res.id, name: res.name, count, left: free, max: res.max});
		return true;
	};

	let unknownCost = false;
	// The charges of each item that gives the spell. Equal items share a row, so no single one of them is "spent".
	const charges = row.charges || [];
	for (const {id, count} of charges) if (!addUse(resource(id), count)) unknownCost = true;
	if (spent && charges.length > 1) spent = row.from.name;
	const freeUses = row.freeUses || [];
	for (const {id, count} of freeUses) if (!addUse(resource(id), count)) unknownCost = true;
	for (const u of usage) {
		if (row.from?.type === "item" && (u.id === "charge" || u.id === "charges")) {
			if (!charges.length) unknownCost = true;
		} else if (LIMITED.has(u.id)) {
			if (!freeUses.length) unknownCost = true;
		} else if (u.id === "resource") {
			if (!addUse(countersNamed(limited, u.resource, {part: true})[0], u.count || 1)) unknownCost = true;
		} else if (row.from?.type === "item" && !FREE.has(u.id) && u.id !== "ritual") {
			unknownCost = true;
		}
	}
	if (usage.some(u => FREE.has(u.id))) choices.push({id: "free", kind: "free", level: row.castLevel || spell.level});

	const slotsFit = !row.from || usage.some(u => WITH_SLOTS.has(u.id));
	if (slotsFit) {
		const slots = [];
		const {slots: max = [], pact, points} = sheet.spellcasting;
		if (pact && pact.level >= spell.level) {
			const free = left(pact.count, state.pactUsed);
			if (free) slots.push({id: "pact", kind: "pact", level: pact.level, left: free, max: pact.count});
		}
		max.forEach((n, i) => {
			const free = points ? 0 : left(n, state.slotsUsed?.[i]);
			if (i + 1 >= spell.level && free) slots.push({id: `slot:${i + 1}`, kind: "slot", level: i + 1, left: free, max: n});
		});
		for (let level = Math.max(1, spell.level); points && level <= points.level; ++level) {
			if (canMakeSlot(state, max, level)) slots.push({id: `points:${level}`, kind: "points", level, count: pointCost(level), left: spentPoints(state, max).left, max: points.max});
		}
		// The lowest level first. At the same level the pact slot comes first: a short rest gives it back.
		choices.push(...slots.sort((a, b) => a.level - b.level || (a.kind === "pact" ? -1 : 1)));
	}

	if (canRitual(spell, row, {ruleset, block})) choices.push({id: "ritual", kind: "ritual", level: spell.level});
	// The dice alone stay possible where nothing can pay for the cast.
	if (unknownCost || slotsFit || !choices.length) choices.push({id: "dice", kind: "dice", level: row.castLevel || spell.level});
	return {choices, slotsFit, spent};
}

/** The choice that a dialog selects first. It never selects "dice only" or a ritual that takes ten minutes longer. */
export function defaultChoice (choices) {
	return choices.find(c => c.kind !== "dice" && c.kind !== "ritual") || null;
}

/** Spend what a cast costs, and start the concentration. "dice only" is no cast and changes nothing. Spell points need the `slots` of the sheet. */
export function applyCast (s, choice, {key, concentration, slots}) {
	if (!choice || choice.kind === "dice") return;
	if (choice.kind === "slot") s.slotsUsed[choice.level - 1] = (s.slotsUsed[choice.level - 1] || 0) + 1;
	if (choice.kind === "points") makeSlot(s, slots, choice.level);
	if (choice.kind === "pact") s.pactUsed = (s.pactUsed || 0) + 1;
	if (choice.kind === "use") spendUses(s, {id: choice.resourceId, max: choice.max}, choice.count);
	if (concentration) setConcentration(s, key);
}

// -------------------------------------------------------------------------------------------------
// The dice of a spell

const DAMAGE_TYPES = "acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder";
const TYPE_AFTER = new RegExp(`^\\s*(?:extra\\s+|additional\\s+)?(${DAMAGE_TYPES})\\b`, "i");
const PLUS_ABILITY = /^\s*(?:\+|plus)\s*your spellcasting ability modifier/i;
const MAX_ROLLS = 8;

/** Every text of the entries, in order. */
function strings (node, out = [], depth = 0) {
	if (typeof node === "string") out.push(node);
	else if (node && typeof node === "object" && depth < 8) for (const child of Object.values(node)) strings(child, out, depth + 1);
	return out;
}

/** A dice expression in one form without spaces, or null when the roller cannot read it. */
function cleanDice (text) {
	const expr = String(text ?? "").replace(/\s+/g, "").replace(/−/g, "-").toLowerCase();
	if (!/d/.test(expr)) return null;
	try {
		parseDice(expr);
		return expr;
	} catch {
		return null;
	}
}

/** `base` plus `times` times `more`: dice of one size join, and constants add up. */
export function addDice (base, more, times = 1) {
	const dice = new Map(); // faces -> count, in the order of their first use
	let constant = 0;
	const take = (expr, factor) => {
		for (const term of parseDice(expr)) {
			if (term.type === "const") constant += term.sign * term.value * factor;
			else dice.set(term.faces, (dice.get(term.faces) || 0) + term.sign * term.count * factor);
		}
	};
	take(base, 1);
	if (times > 0 && more) take(more, times);
	const parts = [...dice].filter(([, n]) => n > 0).map(([faces, n]) => `${n}d${faces}`);
	return parts.join("+") + (constant ? `${constant > 0 ? "+" : "-"}${Math.abs(constant)}` : "");
}

/** The levels of a scale tag: "3-9" or "2,4,6,8". null for another form. */
function scaleLevels (text) {
	const range = /^\s*(\d)\s*-\s*(\d)\s*$/.exec(text);
	if (range) return Array.from({length: Math.max(0, range[2] - range[1] + 1)}, (_, i) => Number(range[1]) + i);
	return /^\s*\d(\s*,\s*\d)*\s*$/.test(text) ? text.split(",").map(Number) : null;
}

const ONE_OF_TWO = /\bor\b[^.]*\byour choice\b/i;

/** The scale tags of the "higher levels" text: {@scaledamage 8d6|3-9|1d6}. */
function scaleRules (spell) {
	const out = [];
	for (const text of strings(spell.entriesHigherLevel)) {
		for (const m of text.matchAll(/\{@scale(?:damage|dice) ([^{}]*)\}/g)) {
			const [base, levels, more] = m[1].split("|");
			// "The Cold or Acid damage (your choice) increases by ...": only one of the damage types grows.
			const sentence = text.slice(text.lastIndexOf(". ", m.index) + 1, m.index);
			const rule = {base: String(base || "").split(";").map(cleanDice), levels: scaleLevels(String(levels || "")), more: cleanDice(more), either: ONE_OF_TWO.test(sentence)};
			if (rule.levels && rule.more) out.push(rule);
		}
	}
	return out;
}

/** The dice that the text of a spell names, with what they are for. */
function textRolls (spell) {
	const out = [];
	for (const text of strings(spell.entries)) {
		for (const m of text.matchAll(/\{@(damage|dice) ([^{}|]+)(?:\|[^{}]*)?\}/g)) {
			const expression = cleanDice(m[2]);
			if (!expression) continue;
			const after = stripTags(text.slice(m.index + m[0].length, m.index + m[0].length + 90));
			const before = stripTags(text.slice(Math.max(0, m.index - 160), m.index));
			const type = TYPE_AFTER.exec(after)?.[1].toLowerCase() || null;
			const heals = m[1] === "dice" && /regains?\b[^.]*$/i.test(before);
			const kind = m[1] === "damage" ? "damage" : heals ? "heal" : "other";
			out.push({kind, expression, type, plusAbility: PLUS_ABILITY.test(after)});
		}
	}
	return out;
}

/** The dice of a cantrip for a character level, from the table of the data. [] when the spell has no table. */
function cantripTables (spell, characterLevel) {
	const tables = [spell.scalingLevelDice].flat().filter(t => t && typeof t.scaling === "object" && t.scaling);
	return tables.map(table => {
		const steps = Object.keys(table.scaling).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
		const step = steps.filter(n => n <= Math.max(1, characterLevel)).pop();
		const expression = cleanDice(table.scaling[step]);
		return expression ? {first: cleanDice(table.scaling[steps[0]]), expression, label: String(table.label || "").slice(0, 80)} : null;
	}).filter(Boolean);
}

/**
 * The rolls of a spell that is cast at `slotLevel` by a character of `characterLevel`. `higher` tells whether the
 * client shows the "higher levels" text: after a cast above the level of the spell, and for a cantrip whose dice
 * the data does not scale. `either` is true when only one of the damage types grows, and the player chooses which
 * one. The rolls then have each type with the higher dice, and after them each type with the base dice.
 */
export function spellRolls (spell, {slotLevel = spell?.level || 0, characterLevel = 1, abilityMod = null} = {}) {
	if (!spell) return {rolls: [], higher: false, either: false};
	let rolls = textRolls(spell);
	let either = false;
	let tables = [];
	if (!spell.level) {
		tables = cantripTables(spell, characterLevel);
		if (tables.length) {
			const used = new Set();
			const fromTables = tables.map(table => {
				const match = rolls.find((r, i) => r.expression === table.first && !used.has(i));
				if (match) used.add(rolls.indexOf(match));
				const damage = /damage/i.test(table.label);
				return {kind: match?.kind || (damage ? "damage" : "other"), expression: table.expression, type: match?.type || null, plusAbility: Boolean(match?.plusAbility), label: tables.length > 1 ? table.label : null};
			});
			// The text of such a cantrip also lists the dice of its later levels. The table already has them.
			rolls = fromTables;
		}
	} else if (slotLevel > spell.level) {
		for (const rule of scaleRules(spell)) {
			const times = rule.levels.filter(l => l > spell.level && l <= slotLevel).length;
			const grows = r => rule.base.includes(r.expression) && !r.scaled;
			const choice = rule.either && times > 0 && new Set(rolls.filter(grows).map(r => r.type)).size > 1;
			const base = choice ? rolls.filter(grows).map(r => ({...r, scaled: true})) : [];
			rolls = [...rolls.map(r => (grows(r) ? {...r, expression: addDice(r.expression, rule.more, times), scaled: true} : r)), ...base];
			either = either || choice;
		}
	}
	const seen = new Set();
	const out = [];
	for (const r of rolls) {
		let {expression} = r;
		if (r.plusAbility && Number.isInteger(abilityMod) && abilityMod) expression = `${expression}${abilityMod > 0 ? "+" : "-"}${Math.abs(abilityMod)}`;
		const roll = {kind: r.kind, expression, type: r.type, label: r.label || null, missingAbility: r.plusAbility && !Number.isInteger(abilityMod)};
		const id = `${roll.kind}|${roll.expression}|${roll.type}|${roll.label}`;
		if (!seen.has(id) && out.length < MAX_ROLLS) out.push(roll);
		seen.add(id);
	}
	const hasText = strings(spell.entriesHigherLevel).length > 0;
	return {rolls: out, higher: hasText && (spell.level ? slotLevel > spell.level : !tables.length), either};
}

// What an own item does by the rules: `rules` at an own item of a character, of the treasury or of a loot drop. The
// player or the DM fills it in. It counts like an item of the data: only while the character has it equipped, and
// attuned where it needs that. All input is untrusted: `parseItemRules` builds a new object from known fields only.
import {ABILITIES, DAMAGE_TYPES} from "../util.js";
import {parseDice} from "../dice.js";

/** The numbers that count for the character: field -> field of an item of the data. `weapon` needs a base item. */
const BONUSES = [["weapon", "bonusWeapon"], ["ac", "bonusAc"], ["save", "bonusSavingThrow"], ["spellAttack", "bonusSpellAttack"], ["spellDc", "bonusSpellSaveDc"]];
export const BONUS_FIELDS = BONUSES.map(([field]) => field);
export const RECHARGES = ["dawn", "restShort", "restLong"];
export const RULE_LIMITS = Object.freeze({bonus: 10, extra: 3, charges: 99, abilityBonus: 10, abilityScore: 30, base: 200});
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const DICE_RE = /^\d{1,2}d\d{1,3}([+-]\d{1,2})?$/;
const KEY_BAD_RE = /[\u0000-\u001f<>]/;

function diceText (value) {
	const text = typeof value === "string" ? value.replace(/\s+/g, "").toLowerCase() : "";
	if (!DICE_RE.test(text)) return null;
	try {
		parseDice(text);
		return text;
	} catch {
		return null;
	}
}

const wholeIn = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

/**
 * The rules of an own item from a request, a file or another browser, or null when nothing is in it. `fail(message)`
 * throws the error of the caller.
 */
export function parseItemRules (input, fail) {
	if (input == null) return null;
	if (!isObj(input)) fail("the rules of an item must be an object");
	const out = {};
	if (input.base != null && input.base !== "") {
		if (typeof input.base !== "string" || input.base.length > RULE_LIMITS.base || KEY_BAD_RE.test(input.base)) fail("invalid base item");
		out.base = input.base.toLowerCase();
	}
	for (const [field] of BONUSES) {
		if (!input[field]) continue;
		if (!wholeIn(input[field], -RULE_LIMITS.bonus, RULE_LIMITS.bonus)) fail(`a bonus must be a whole number from -${RULE_LIMITS.bonus} to ${RULE_LIMITS.bonus}`);
		out[field] = input[field];
	}
	if (input.extra != null) {
		if (!Array.isArray(input.extra) || input.extra.length > RULE_LIMITS.extra) fail(`an item has at most ${RULE_LIMITS.extra} kinds of extra damage`);
		const extra = input.extra.map(x => ({dice: diceText(x?.dice) || fail("extra damage must be dice such as 1d6"), type: DAMAGE_TYPES.includes(x.type) ? x.type : fail("unknown damage type")}));
		if (extra.length) out.extra = extra;
	}
	if (input.abilities != null) {
		if (!isObj(input.abilities)) fail("the ability scores of an item must be an object");
		const abilities = ABILITIES.filter(ab => Object.hasOwn(input.abilities, ab) && input.abilities[ab] != null).map(ab => {
			const {add, set} = isObj(input.abilities[ab]) ? input.abilities[ab] : {};
			if (wholeIn(set, 1, RULE_LIMITS.abilityScore)) return [ab, {set}];
			if (wholeIn(add, -RULE_LIMITS.abilityBonus, RULE_LIMITS.abilityBonus) && add) return [ab, {add}];
			return fail("invalid ability score of an item");
		});
		if (abilities.length) out.abilities = Object.fromEntries(abilities);
	}
	if (input.resist != null) {
		if (!Array.isArray(input.resist) || input.resist.some(x => !DAMAGE_TYPES.includes(x))) fail("unknown damage type");
		const resist = DAMAGE_TYPES.filter(x => input.resist.includes(x));
		if (resist.length) out.resist = resist;
	}
	if (input.attune === true) out.attune = true;
	if (input.charges) {
		if (!wholeIn(input.charges, 1, RULE_LIMITS.charges)) fail(`an item has 1 to ${RULE_LIMITS.charges} charges`);
		out.charges = input.charges;
		if (input.recharge != null) {
			if (!RECHARGES.includes(input.recharge)) fail("unknown recharge of an item");
			out.recharge = input.recharge;
		}
		if (input.regain != null && input.regain !== "") {
			const text = String(input.regain).trim();
			out.regain = /^\d{1,2}$/.test(text) && Number(text) > 0 ? text : diceText(text) || fail("the charges that come back must be a number or dice such as 1d6+1");
		}
	}
	return Object.keys(out).length ? out : null;
}

/** The rules of a stored item, or null when they are damaged. */
export function readItemRules (rules) {
	try {
		return parseItemRules(rules, message => {
			throw new Error(message);
		});
	} catch {
		return null;
	}
}

const signed = n => (n < 0 ? String(n) : `+${n}`);

/**
 * The rules as the fields that an item of the data has, so that the rest of the engine sees no difference. Only
 * `extraDamage` is new, because the data has extra damage as text.
 */
export function itemFields (rules) {
	const abilities = Object.entries(rules.abilities || {});
	const fixed = abilities.filter(([, x]) => x.set).map(([ab, x]) => [ab, x.set]);
	return {
		rules,
		...Object.fromEntries(BONUSES.filter(([field]) => rules[field]).map(([field, prop]) => [prop, signed(rules[field])])),
		...(abilities.length ? {ability: Object.fromEntries([...abilities.filter(([, x]) => x.add).map(([ab, x]) => [ab, x.add]), ...(fixed.length ? [["static", Object.fromEntries(fixed)]] : [])])} : {}),
		...(rules.extra ? {extraDamage: rules.extra} : {}),
		...(rules.resist ? {resist: rules.resist} : {}),
		...(rules.attune ? {reqAttune: true} : {}),
		...(rules.charges ? {charges: rules.charges, ...(rules.recharge ? {recharge: rules.recharge} : {}), ...(rules.regain ? {rechargeAmount: rules.regain} : {})} : {}),
	};
}

/** The extra damage of an attack as text, such as " + 1d6 fire", or "". */
export const extraDamageText = attack => (attack.extra || []).map(x => ` + ${x.dice} ${x.type}`).join("");

// -------------------------------------------------------------------------------------------------
// The form

/** The rules as the texts of a form. */
export function rulesDraft (rules) {
	const r = rules || {};
	const number = n => (n ? signed(n) : "");
	return {
		base: r.base || "", ...Object.fromEntries(BONUSES.map(([field]) => [field, number(r[field])])),
		extra: (r.extra || []).map(x => ({...x})),
		abilities: Object.entries(r.abilities || {}).map(([ability, x]) => (x.set ? {ability, mode: "set", value: String(x.set)} : {ability, mode: "add", value: signed(x.add)})),
		resist: r.resist || [], attune: r.attune === true, charges: r.charges ? String(r.charges) : "", recharge: r.recharge || (r.charges ? "" : "dawn"), regain: r.regain || "",
	};
}

/** A whole number from a text field: null for an empty one, NaN for a text that is no whole number. */
const typed = text => (/^\s*$/.test(text) ? null : /^\s*[+-]?\d{1,3}\s*$/.test(text) ? Number(text) : NaN);

/**
 * What the form says: {rules, bad}. `bad` has the names of the fields that are not right, and `rules` is null when
 * nothing is in the form. `isWeapon` says whether the base item is a weapon, because only a weapon has damage.
 */
export function rulesOfDraft (draft, isWeapon) {
	const bad = new Set();
	const check = (field, part) => {
		const rules = readItemRules(part);
		if (!rules) bad.add(field);
		return rules || {};
	};
	const parts = [];
	if (draft.base) parts.push({base: draft.base});
	for (const [field] of BONUSES) {
		const n = field === "weapon" && !isWeapon ? null : typed(draft[field]);
		if (n) parts.push(check(field, {[field]: n}));
		else if (Number.isNaN(n)) bad.add(field);
	}
	if (isWeapon) draft.extra.forEach((x, i) => check(`extra.${i}`, {extra: [x]}));
	const abilities = draft.abilities.map(({ability, mode, value}, i) => [ability, check(`ability.${i}`, {abilities: {[ability]: {[mode]: typed(value)}}}).abilities?.[ability]]);
	const charges = typed(draft.charges);
	if (charges !== null) parts.push(check("charges", {charges}));
	const back = charges ? {...(draft.recharge ? {recharge: draft.recharge} : {}), ...(draft.recharge === "dawn" && draft.regain.trim() ? {regain: draft.regain} : {})} : {};
	if (back.regain) check("regain", {charges: 1, ...back});
	if (bad.size) return {rules: null, bad};
	const all = Object.assign({}, ...parts, back, {resist: draft.resist, attune: draft.attune}, isWeapon ? {extra: draft.extra} : {}, {abilities: Object.fromEntries(abilities)});
	return {rules: readItemRules(all), bad};
}

// The form for the rules of an own item: its texts, and the rules that they give.
import {BONUS_FIELDS, kindGroup, readItemRules} from "./item-rules.js";

const signed = n => (n < 0 ? String(n) : `+${n}`);
const textOf = n => (n ? String(n) : "");

/** The rules as the texts of a form. */
export function rulesDraft (rules) {
	const r = rules || {};
	const abilityText = ([ability, x]) => (x.set ? {ability, mode: "set", value: String(x.set)} : {ability, mode: "add", value: signed(x.add)});
	return {
		kind: r.kind || "other",
		base: r.base || "",
		category: r.category || "simple",
		damage: r.damage ?? (kindGroup(r.kind) === "weapon" ? "" : "1d6"),
		damageType: r.damageType || (r.kind === "ranged" ? "piercing" : "slashing"),
		twoHands: r.twoHands || "",
		properties: r.properties || [],
		range: r.range || "",
		ammunition: r.ammunition || "",
		weight: r.weight || "light",
		armorClass: textOf(r.armorClass),
		stealth: r.stealth === true,
		strength: textOf(r.strength),
		heal: r.heal || "",
		...Object.fromEntries(BONUS_FIELDS.map(field => [field, r[field] ? signed(r[field]) : ""])),
		extra: (r.extra || []).map(x => ({...x})),
		abilities: Object.entries(r.abilities || {}).map(abilityText),
		resist: r.resist || [],
		attune: r.attune === true,
		charges: textOf(r.charges),
		recharge: r.recharge || (r.charges ? "" : "dawn"),
		regain: r.regain || "",
	};
}

/** What the form starts with for a kind. */
const FIRST_VALUES = {
	__proto__: null,
	melee: {damageType: "slashing"},
	ranged: {damageType: "piercing", range: "80/320", ammunition: "arrow"},
	armor: {armorClass: "11"},
	shield: {armorClass: "2"},
};

/** The form with another kind. The template goes, because it is of the old kind. The magic stays. */
export function draftOfKind (draft, kind) {
	const {damage, damageType, twoHands, properties, range, ammunition, armorClass, category} = rulesDraft(null);
	const empty = {base: "", category, damage, damageType, twoHands, properties, range, ammunition, armorClass};
	return {...draft, ...empty, ...FIRST_VALUES[kind], kind};
}

/** A whole number from a text field: null for an empty one, NaN for a text that is no whole number. */
function typed (text) {
	if (/^\s*$/.test(text)) return null;
	return /^\s*[+-]?\d{1,3}\s*$/.test(text) ? Number(text) : NaN;
}

/**
 * The rules of the fields that only this kind has. `check(field, part)` reads a part of the rules and notes the field when
 * the part is not right.
 */
function kindRules (draft, check) {
	const {kind} = draft;
	const group = kindGroup(kind);
	if (group === "weapon") {
		const {category, damageType, properties, ammunition} = draft;
		const [damage, twoHands, range] = [draft.damage.trim(), draft.twoHands.trim(), draft.range.trim()];
		check("damage", {kind, damageType, damage});
		if (twoHands) check("twoHands", {kind, damageType, damage: "1d4", twoHands});
		check("range", {kind, range});
		return {category, damageType, properties, ammunition, damage, twoHands, range};
	}
	if (group === "armor") {
		const {weight, stealth} = draft;
		const rules = {weight, stealth, ...check("armorClass", {kind, weight, armorClass: typed(draft.armorClass)})};
		if (kind !== "armor") return rules;
		const {strength} = check("strength", {kind, weight, armorClass: 10, strength: typed(draft.strength)});
		return strength ? {...rules, strength} : rules;
	}
	return kind === "potion" ? check("heal", {kind, heal: draft.heal.trim()}) : {};
}

/** The rules of the charges and of what comes back. */
function chargeRules (draft, check) {
	const charges = typed(draft.charges);
	if (charges === null) return {};
	const rules = check("charges", {charges});
	if (!charges) return rules;
	const back = draft.recharge ? {recharge: draft.recharge} : {};
	if (draft.recharge === "dawn" && draft.regain.trim()) {
		back.regain = draft.regain;
		check("regain", {charges: 1, ...back});
	}
	return {...rules, ...back};
}

/**
 * What the form says: {rules, bad}. `bad` has the names of the fields that are not right, and `rules` is null when
 * nothing is in the form.
 */
export function rulesOfDraft (draft) {
	const bad = new Set();
	const check = (field, part) => {
		const rules = readItemRules(part);
		if (!rules) bad.add(field);
		return rules || {};
	};
	const isWeapon = kindGroup(draft.kind) === "weapon";
	const all = {};
	if (draft.base || draft.kind !== "other") Object.assign(all, {kind: draft.kind}, draft.base ? {base: draft.base} : {});
	Object.assign(all, kindRules(draft, check));
	for (const field of BONUS_FIELDS) {
		const n = field === "weapon" && !isWeapon ? null : typed(draft[field]);
		if (n) Object.assign(all, check(field, {[field]: n}));
		else if (Number.isNaN(n)) bad.add(field);
	}
	if (isWeapon) draft.extra.forEach((x, i) => check(`extra.${i}`, {extra: [x]}));
	const abilities = draft.abilities.map(({ability, mode, value}, i) => {
		const rules = check(`ability.${i}`, {abilities: {[ability]: {[mode]: typed(value)}}});
		return [ability, rules.abilities?.[ability]];
	});
	Object.assign(all, chargeRules(draft, check));
	if (bad.size) return {rules: null, bad};
	const {resist, attune, extra} = draft;
	Object.assign(all, {resist, attune, abilities: Object.fromEntries(abilities)}, isWeapon ? {extra} : {});
	return {rules: readItemRules(all), bad};
}

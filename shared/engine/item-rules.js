// What an own item is and what it does by the rules: `rules` at an own item of a character, of the treasury or of a loot
// drop. The player or the DM fills it in. `kind` says what it is. `base` is the template, an item of the data: the own
// item keeps from it what the form does not have, such as its text and its spells. The rules count like those of an item
// of the data: only while the character has it equipped, and attuned where it needs that. All input is untrusted:
// `parseItemRules` builds a new object from known fields only.
// ruled-item.js gives an own item the fields of the data, item-template.js reads the rules of an item of the data, and
// item-form.js has the form.
import {ABILITIES, DAMAGE_TYPES} from "../util.js";
import {parseDice} from "../dice.js";

/** The numbers that count for the character: field -> field of an item of the data. `weapon` is only for a weapon. */
export const BONUSES = [
	["weapon", "bonusWeapon"], ["ac", "bonusAc"], ["save", "bonusSavingThrow"], ["spellAttack", "bonusSpellAttack"], ["spellDc", "bonusSpellSaveDc"],
];
export const BONUS_FIELDS = BONUSES.map(([field]) => field);
/**
 * The kinds of an own item: kind -> {group, type}. `type` is the code of the data. Without a kind, or with "other", the
 * item is only a thing to carry. "other" stands in the rules only together with a template.
 */
export const ITEM_KINDS = new Map([
	["melee", {group: "weapon", type: "M"}], ["ranged", {group: "weapon", type: "R"}],
	["armor", {group: "armor"}], ["shield", {group: "armor", type: "S"}],
	["ring", {group: "magic", type: "RG"}], ["wand", {group: "magic", type: "WD"}], ["rod", {group: "magic", type: "RD"}],
	["staff", {group: "magic", field: "staff"}], ["wondrous", {group: "magic", field: "wondrous"}],
	["potion", {group: "used", type: "P"}], ["scroll", {group: "used", type: "SC"}], ["ammunition", {group: "used", type: "A"}],
	["other", {group: "other"}],
]);
export const kindGroup = kind => ITEM_KINDS.get(kind)?.group || "other";
export const ARMOR_WEIGHTS = {__proto__: null, light: "LA", medium: "MA", heavy: "HA"};
export const WEAPON_CATEGORIES = ["simple", "martial"];
/** The properties of a weapon that the form offers. "V" and "A" follow from the damage with two hands and the ammunition. */
export const WEAPON_PROPERTIES = {__proto__: null, melee: ["F", "L", "H", "2H", "R", "T"], ranged: ["F", "L", "H", "2H", "LD", "T"]};
export const AMMUNITION = ["arrow", "bolt", "bullet", "needle"];
export const RECHARGES = ["dawn", "restShort", "restLong"];
export const RULE_LIMITS = Object.freeze({
	bonus: 10, extra: 3, charges: 99, abilityBonus: 10, abilityScore: 30, base: 200, damage: 99, armorClass: 30, strength: 30,
});

/** A number with its sign, for a form: with a plain minus, so that the text is a number again. */
export const signed = n => (n < 0 ? String(n) : `+${n}`);

/** The code of a type or a property of the data: "M|XPHB" or {uid: "V|XPHB"}. */
export const codeOf = value => String(value?.uid ?? value).split("|")[0];

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const DICE_RE = /^\d{1,2}d\d{1,3}([+-]\d{1,2})?$/;
const RANGE_RE = /^\d{1,4}(\/\d{1,4})?$/;
const AMMO_RE = /^[a-z][a-z0-9 ,'|-]{0,59}$/;
const KEY_BAD_RE = /[\u0000-\u001f<>]/;

/** Dice such as "1d8+1" without spaces, or null. */
export function diceText (value) {
	const text = typeof value === "string" ? value.replace(/\s+/g, "").toLowerCase() : "";
	if (!DICE_RE.test(text)) return null;
	try {
		parseDice(text);
		return text;
	} catch {
		return null;
	}
}

export const wholeIn = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

/** The damage of a weapon: dice, or a whole number as for a blowgun. */
const damageText = value => (/^\s*\d{1,2}\s*$/.test(value) && Number(value) > 0 ? String(Number(value)) : diceText(value));

/** A range in feet without spaces, such as "80/320", or null. */
function rangeText (value) {
	const text = String(value).replace(/\s+/g, "");
	return RANGE_RE.test(text) ? text : null;
}

const ammunitionText = value => (typeof value === "string" && AMMO_RE.test(value.toLowerCase()) ? value.toLowerCase() : null);

/**
 * Reads optional fields of `input` into `out`. `text` takes what `read` gives, and `number` a whole number from 1 to
 * `max`. An empty field is left out, and any other value fails with the message.
 */
function fieldReader (input, out, fail) {
	return {
		text (field, read, message) {
			if (input[field] == null || input[field] === "") return;
			out[field] = read(input[field]) || fail(message);
		},
		number (field, max, message) {
			if (input[field] == null || input[field] === 0) return;
			out[field] = wholeIn(input[field], 1, max) ? input[field] : fail(message);
		},
	};
}

/** The values that only a weapon has. */
function parseWeapon (input, fail) {
	const out = {category: input.category === "martial" ? "martial" : "simple"};
	const {text} = fieldReader(input, out, fail);
	text("damage", damageText, "the damage of a weapon must be dice such as 1d8");
	if (out.damage) {
		out.damageType = DAMAGE_TYPES.includes(input.damageType) ? input.damageType : fail("unknown damage type");
		text("twoHands", diceText, "the damage with two hands must be dice such as 1d10");
	}
	if (input.properties != null) {
		const known = Object.values(WEAPON_PROPERTIES).flat();
		if (!Array.isArray(input.properties) || input.properties.some(x => !known.includes(x))) fail("unknown property of a weapon");
		const properties = WEAPON_PROPERTIES[input.kind].filter(x => input.properties.includes(x));
		if (properties.length) out.properties = properties;
	}
	text("range", rangeText, "a range must be a number of feet, or two such as 80/320");
	text("ammunition", ammunitionText, "unknown ammunition");
	return out;
}

/** The values that only armor and a shield have. */
function parseArmor (input, fail) {
	const out = {};
	const {number} = fieldReader(input, out, fail);
	const {armorClass, strength} = RULE_LIMITS;
	const isArmor = input.kind === "armor";
	if (isArmor) {
		const isKnown = typeof input.weight === "string" && input.weight in ARMOR_WEIGHTS;
		out.weight = isKnown ? input.weight : fail("armor is light, medium or heavy");
	}
	if (!input.armorClass) fail("armor needs an armor class");
	number("armorClass", armorClass, `an armor class must be a whole number from 1 to ${armorClass}`);
	if (isArmor && input.stealth === true) out.stealth = true;
	if (isArmor) number("strength", strength, `a Strength score must be a whole number from 1 to ${strength}`);
	return out;
}

/** The kind of the item, and the values that only this kind has. */
function parseKind (input, fail) {
	const {kind} = input;
	if (kind == null) return {};
	if (typeof kind !== "string" || !ITEM_KINDS.has(kind)) return fail("unknown kind of item");
	if (kindGroup(kind) === "weapon") return {kind, ...parseWeapon(input, fail)};
	if (kindGroup(kind) === "armor") return {kind, ...parseArmor(input, fail)};
	const out = {kind};
	if (kind === "potion") fieldReader(input, out, fail).text("heal", diceText, "the healing of a potion must be dice such as 2d4+2");
	return out;
}

/** The kinds of extra damage: [{dice, type}]. */
function parseExtra (extra, fail) {
	if (!Array.isArray(extra) || extra.length > RULE_LIMITS.extra) fail(`an item has at most ${RULE_LIMITS.extra} kinds of extra damage`);
	return extra.map(x => ({
		dice: diceText(x?.dice) || fail("extra damage must be dice such as 1d6"),
		type: DAMAGE_TYPES.includes(x.type) ? x.type : fail("unknown damage type"),
	}));
}

/** The changes of ability scores as [ability, {set} or {add}]. */
function parseAbilities (input, fail) {
	if (!isObj(input)) fail("the ability scores of an item must be an object");
	return ABILITIES.filter(ab => Object.hasOwn(input, ab) && input[ab] != null).map(ab => {
		const {add, set} = isObj(input[ab]) ? input[ab] : {};
		if (wholeIn(set, 1, RULE_LIMITS.abilityScore)) return [ab, {set}];
		if (wholeIn(add, -RULE_LIMITS.abilityBonus, RULE_LIMITS.abilityBonus) && add) return [ab, {add}];
		return fail("invalid ability score of an item");
	});
}

/** The charges that come back: a number as text, or dice. */
function parseRegain (regain, fail) {
	const text = String(regain).trim();
	if (/^\d{1,2}$/.test(text) && Number(text) > 0) return text;
	return diceText(text) || fail("the charges that come back must be a number or dice such as 1d6+1");
}

function parseCharges ({charges, recharge, regain}, fail) {
	if (!charges) return {};
	if (!wholeIn(charges, 1, RULE_LIMITS.charges)) fail(`an item has 1 to ${RULE_LIMITS.charges} charges`);
	if (recharge != null && !RECHARGES.includes(recharge)) fail("unknown recharge of an item");
	return {
		charges,
		...(recharge != null ? {recharge} : {}),
		...(regain != null && regain !== "" ? {regain: parseRegain(regain, fail)} : {}),
	};
}

/**
 * The rules of an own item from a request, a file or another browser, or null when nothing is in it. `fail(message)`
 * throws the error of the caller.
 */
export function parseItemRules (input, fail) {
	if (input == null) return null;
	if (!isObj(input)) fail("the rules of an item must be an object");
	const out = parseKind(input, fail);
	if (input.base != null && input.base !== "") {
		if (typeof input.base !== "string" || input.base.length > RULE_LIMITS.base || KEY_BAD_RE.test(input.base)) fail("invalid base item");
		out.base = input.base.toLowerCase();
	}
	if (out.kind === "other" && !out.base) delete out.kind;
	const {bonus} = RULE_LIMITS;
	for (const field of BONUS_FIELDS) {
		if (!input[field]) continue;
		if (!wholeIn(input[field], -bonus, bonus)) fail(`a bonus must be a whole number from -${bonus} to ${bonus}`);
		out[field] = input[field];
	}
	if (input.extra != null) {
		const extra = parseExtra(input.extra, fail);
		if (extra.length) out.extra = extra;
	}
	if (input.abilities != null) {
		const abilities = parseAbilities(input.abilities, fail);
		if (abilities.length) out.abilities = Object.fromEntries(abilities);
	}
	if (input.resist != null) {
		if (!Array.isArray(input.resist) || input.resist.some(x => !DAMAGE_TYPES.includes(x))) fail("unknown damage type");
		const resist = DAMAGE_TYPES.filter(x => input.resist.includes(x));
		if (resist.length) out.resist = resist;
	}
	if (input.attune === true) out.attune = true;
	Object.assign(out, parseCharges(input, fail));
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

/** What makes an own item magic. The rest says only what the thing is. */
const MAGIC_FIELDS = [...BONUS_FIELDS, "extra", "abilities", "resist", "attune", "charges"];
export const isMagic = rules => Boolean(rules) && (kindGroup(rules.kind) === "magic" || MAGIC_FIELDS.some(field => rules[field] !== undefined));

/** The extra damage of an attack as text, such as " + 1d6 fire", or "". */
export const extraDamageText = attack => (attack.extra || []).map(x => ` + ${x.dice} ${x.type}`).join("");

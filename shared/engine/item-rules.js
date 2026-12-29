// What an own item is and what it does by the rules: `rules` at an own item of a character, of the treasury or of a loot
// drop. The player or the DM fills it in. `kind` says what it is. `base` is the template, an item of the data: the own
// item keeps from it what the form does not have, such as its text and its spells. The rules count like those of an item
// of the data: only while the character has it equipped, and attuned where it needs that. All input is untrusted:
// `parseItemRules` builds a new object from known fields only.
import {ABILITIES, DAMAGE_TYPES, DMG_TYPE_CODES, stripTags} from "../util.js";
import {parseDice} from "../dice.js";

/** The numbers that count for the character: field -> field of an item of the data. `weapon` is only for a weapon. */
const BONUSES = [["weapon", "bonusWeapon"], ["ac", "bonusAc"], ["save", "bonusSavingThrow"], ["spellAttack", "bonusSpellAttack"], ["spellDc", "bonusSpellSaveDc"]];
export const BONUS_FIELDS = BONUSES.map(([field]) => field);
/**
 * The kinds of an own item: kind -> {group, type}. `type` is the code of the data. Without a kind, or with "other", the
 * item is only a thing to carry. "other" stands in the rules only together with a template.
 */
export const ITEM_KINDS = new Map([
	["melee", {group: "weapon", type: "M"}], ["ranged", {group: "weapon", type: "R"}],
	["armor", {group: "armor"}], ["shield", {group: "armor", type: "S"}],
	["ring", {group: "magic", type: "RG"}], ["wand", {group: "magic", type: "WD"}], ["rod", {group: "magic", type: "RD"}], ["staff", {group: "magic", field: "staff"}], ["wondrous", {group: "magic", field: "wondrous"}],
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
export const RULE_LIMITS = Object.freeze({bonus: 10, extra: 3, charges: 99, abilityBonus: 10, abilityScore: 30, base: 200, damage: 99, armorClass: 30, strength: 30});
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const DICE_RE = /^\d{1,2}d\d{1,3}([+-]\d{1,2})?$/;
const RANGE_RE = /^\d{1,4}(\/\d{1,4})?$/;
const AMMO_RE = /^[a-z][a-z0-9 ,'|-]{0,59}$/;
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

/** The damage of a weapon: dice, or a whole number as for a blowgun. */
const damageText = value => (/^\s*\d{1,2}\s*$/.test(value) && Number(value) > 0 ? String(Number(value)) : diceText(value));

/** The values that only one kind of item has. */
function parseKind (input, fail) {
	const {kind} = input;
	if (kind == null) return {};
	if (typeof kind !== "string" || !ITEM_KINDS.has(kind)) return fail("unknown kind of item");
	const out = {kind};
	const text = (field, read, message) => {
		if (input[field] == null || input[field] === "") return;
		out[field] = read(input[field]) || fail(message);
	};
	const number = (field, max, message) => {
		if (input[field] == null || input[field] === 0) return;
		out[field] = wholeIn(input[field], 1, max) ? input[field] : fail(message);
	};
	if (kindGroup(kind) === "weapon") {
		out.category = input.category === "martial" ? "martial" : "simple";
		text("damage", damageText, "the damage of a weapon must be dice such as 1d8");
		if (out.damage) out.damageType = DAMAGE_TYPES.includes(input.damageType) ? input.damageType : fail("unknown damage type");
		if (out.damage) text("twoHands", diceText, "the damage with two hands must be dice such as 1d10");
		if (input.properties != null) {
			if (!Array.isArray(input.properties) || input.properties.some(x => !Object.values(WEAPON_PROPERTIES).flat().includes(x))) fail("unknown property of a weapon");
			const properties = WEAPON_PROPERTIES[kind].filter(x => input.properties.includes(x));
			if (properties.length) out.properties = properties;
		}
		text("range", value => (RANGE_RE.test(String(value).replace(/\s+/g, "")) ? String(value).replace(/\s+/g, "") : null), "a range must be a number of feet, or two such as 80/320");
		text("ammunition", value => (typeof value === "string" && AMMO_RE.test(value.toLowerCase()) ? value.toLowerCase() : null), "unknown ammunition");
	} else if (kindGroup(kind) === "armor") {
		if (kind === "armor") out.weight = typeof input.weight === "string" && input.weight in ARMOR_WEIGHTS ? input.weight : fail("armor is light, medium or heavy");
		if (!input.armorClass) fail("armor needs an armor class");
		number("armorClass", RULE_LIMITS.armorClass, `an armor class must be a whole number from 1 to ${RULE_LIMITS.armorClass}`);
		if (kind === "armor" && input.stealth === true) out.stealth = true;
		if (kind === "armor") number("strength", RULE_LIMITS.strength, `a Strength score must be a whole number from 1 to ${RULE_LIMITS.strength}`);
	} else if (kind === "potion") text("heal", diceText, "the healing of a potion must be dice such as 2d4+2");
	return out;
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

/** What makes an own item magic. The rest says only what the thing is. */
const MAGIC_FIELDS = [...BONUS_FIELDS, "extra", "abilities", "resist", "attune", "charges"];
export const isMagic = rules => Boolean(rules) && (kindGroup(rules.kind) === "magic" || MAGIC_FIELDS.some(field => rules[field] !== undefined));

/** The fields of an item of the data that the form sets. With a kind, the form has the last word, also when it is empty. */
const MAGIC_DATA = [...BONUSES.map(([, prop]) => prop), "ability", "resist", "reqAttune", "charges", "recharge", "rechargeAmount"];
const KIND_DATA = ["type", "weapon", "weaponCategory", "dmg1", "dmg2", "dmgType", "range", "ammoType", "armor", "ac", "stealth", "strength", "staff", "wondrous"];
const codeOfDamage = name => Object.keys(DMG_TYPE_CODES).find(code => DMG_TYPE_CODES[code] === name);
const codeOf = property => String(property?.uid ?? property).split("|")[0];
const ALL_PROPERTIES = new Set([...Object.values(WEAPON_PROPERTIES).flat(), "V", "A"]);

/** What the kind says, as the fields of the data. A property that the form does not have stays from the template. */
function kindFields (rules, template) {
	const {type, field, group} = ITEM_KINDS.get(rules.kind);
	const base = {...(type ? {type} : {}), ...(field ? {[field]: true} : {})};
	if (group === "weapon") {
		const more = (Array.isArray(template.property) ? template.property : []).filter(p => !ALL_PROPERTIES.has(codeOf(p)));
		return {
			...base, weapon: true, weaponCategory: rules.category,
			...(rules.damage ? {dmg1: rules.damage, dmgType: codeOfDamage(rules.damageType)} : {}), ...(rules.twoHands ? {dmg2: rules.twoHands} : {}),
			property: [...(rules.properties || []), ...(rules.twoHands ? ["V"] : []), ...(rules.ammunition ? ["A"] : []), ...more],
			...(rules.range ? {range: rules.range} : {}), ...(rules.ammunition ? {ammoType: rules.ammunition} : {}),
		};
	}
	if (rules.kind === "armor") return {type: ARMOR_WEIGHTS[rules.weight], armor: true, ac: rules.armorClass, ...(rules.stealth ? {stealth: true} : {}), ...(rules.strength ? {strength: String(rules.strength)} : {})};
	if (rules.kind === "shield") return {...base, ac: rules.armorClass};
	return base;
}

/** The fields of an own item: those of its template (`template`, or {}), with what the rules say. */
export function ruledItem (rules, template) {
	if (!rules.kind) return {...template, ...magicFields(rules)};
	const set = new Set(rules.kind === "other" ? MAGIC_DATA : [...MAGIC_DATA, ...KIND_DATA, "property"]);
	return {...Object.fromEntries(Object.entries(template).filter(([field]) => !set.has(field))), ...magicFields(rules), ...(rules.kind === "other" ? {} : kindFields(rules, template))};
}

/**
 * The rules as the fields that an item of the data has, so that the rest of the engine sees no difference. Only
 * `extraDamage` is new, because the data has extra damage as text.
 */
function magicFields (rules) {
	const abilities = Object.entries(rules.abilities || {});
	const fixed = abilities.filter(([, x]) => x.set).map(([ab, x]) => [ab, x.set]);
	return {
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
// The template

const isWeaponItem = item => Boolean(item.weapon) || item.weaponCategory != null || ["M", "R"].includes(codeOf(item.type));

/** The kind that an item of the data would have as an own item. */
export function kindOfItem (item) {
	const type = codeOf(item.type ?? "");
	if (isWeaponItem(item)) return type === "R" ? "ranged" : "melee";
	if (["LA", "MA", "HA"].includes(type)) return "armor";
	if (type === "AF") return "ammunition";
	for (const [kind, x] of ITEM_KINDS) if (x.type && x.type === type) return kind;
	return item.staff ? "staff" : item.wondrous ? "wondrous" : "other";
}

/** Whether an item of the data can be the template for a kind. A magic staff is a weapon too, so it fits both. */
export const fitsKind = (item, kind) => kindOfItem(item) === kind || (kind === "staff" && Boolean(item.staff));

const listOf = value => (Array.isArray(value) ? value : []);

/**
 * The rules that an item of the data gives as a template: {base, kind, ...}. `key` is its key. A value that the form
 * cannot hold is left out.
 */
export function rulesOfItem (item, key) {
	const kind = kindOfItem(item);
	const whole = value => (/^\s*[+-]?\d+\s*$/.test(value) ? Number(value) : 0);
	const type = codeOf(item.type ?? "");
	const codes = listOf(item.property).map(codeOf);
	const has = item.ability && typeof item.ability === "object" ? item.ability : {};
	const recharge = {__proto__: null, dusk: "dawn", midnight: "dawn"}[item.recharge] || item.recharge;
	const all = {
		kind, base: key,
		category: item.weaponCategory, damage: item.dmg1, damageType: DMG_TYPE_CODES[item.dmgType] || "bludgeoning", twoHands: item.dmg2,
		properties: (WEAPON_PROPERTIES[kind] || []).filter(x => codes.includes(x)), range: item.range, ammunition: item.ammoType,
		weight: Object.keys(ARMOR_WEIGHTS).find(x => ARMOR_WEIGHTS[x] === type), armorClass: whole(item.ac) || 10, stealth: Boolean(item.stealth), strength: whole(item.strength),
		...Object.fromEntries(BONUSES.map(([field, prop]) => [field, field === "weapon" && kindGroup(kind) !== "weapon" ? 0 : whole(item[prop])])),
		abilities: Object.fromEntries(ABILITIES.map(ab => [ab, wholeIn(has.static?.[ab], 1, RULE_LIMITS.abilityScore) ? {set: has.static[ab]} : has[ab] ? {add: has[ab]} : null])),
		resist: listOf(item.resist).filter(x => DAMAGE_TYPES.includes(x)), attune: Boolean(item.reqAttune),
		charges: whole(item.charges), recharge: RECHARGES.includes(recharge) ? recharge : null, regain: recharge !== "dawn" ? null : diceText(stripTags(String(item.rechargeAmount ?? ""))) || String(whole(item.rechargeAmount) || ""),
	};
	// One value that the form cannot hold must not cost the others.
	const start = readItemRules({kind, base: key, weight: all.weight, armorClass: 10}) || {kind, base: key};
	return Object.entries(all).reduce((rules, [field, value]) => readItemRules({...rules, ...(field === "damage" ? {damageType: all.damageType} : {}), ...(field === "recharge" || field === "regain" ? {charges: rules.charges} : {}), [field]: value}) || rules, start);
}

// -------------------------------------------------------------------------------------------------
// The form

/** The rules as the texts of a form. */
export function rulesDraft (rules) {
	const r = rules || {};
	const group = kindGroup(r.kind);
	const number = n => (n ? signed(n) : "");
	return {
		kind: r.kind || "other", base: r.base || "",
		category: r.category || "simple", damage: r.damage ?? (group === "weapon" ? "" : "1d6"), damageType: r.damageType || (r.kind === "ranged" ? "piercing" : "slashing"), twoHands: r.twoHands || "", properties: r.properties || [], range: r.range || "", ammunition: r.ammunition || "",
		weight: r.weight || "light", armorClass: r.armorClass ? String(r.armorClass) : "", stealth: r.stealth === true, strength: r.strength ? String(r.strength) : "", heal: r.heal || "",
		...Object.fromEntries(BONUSES.map(([field]) => [field, number(r[field])])),
		extra: (r.extra || []).map(x => ({...x})),
		abilities: Object.entries(r.abilities || {}).map(([ability, x]) => (x.set ? {ability, mode: "set", value: String(x.set)} : {ability, mode: "add", value: signed(x.add)})),
		resist: r.resist || [], attune: r.attune === true, charges: r.charges ? String(r.charges) : "", recharge: r.recharge || (r.charges ? "" : "dawn"), regain: r.regain || "",
	};
}

/** A whole number from a text field: null for an empty one, NaN for a text that is no whole number. */
const typed = text => (/^\s*$/.test(text) ? null : /^\s*[+-]?\d{1,3}\s*$/.test(text) ? Number(text) : NaN);

/** The form with another kind. The template goes, because it is of the old kind. The magic stays. */
export function draftOfKind (draft, kind) {
	const first = {__proto__: null, melee: {damageType: "slashing"}, ranged: {damageType: "piercing", range: "80/320", ammunition: "arrow"}, armor: {armorClass: "11"}, shield: {armorClass: "2"}}[kind];
	const {damage, damageType, twoHands, properties, range, ammunition, armorClass, category} = rulesDraft(null);
	return {...draft, base: "", category, damage, damageType, twoHands, properties, range, ammunition, armorClass, ...first, kind};
}

/**
 * What the form says: {rules, bad}. `bad` has the names of the fields that are not right, and `rules` is null when
 * nothing is in the form.
 */
export function rulesOfDraft (draft) {
	const bad = new Set();
	const {kind} = draft;
	const isWeapon = kindGroup(kind) === "weapon";
	const check = (field, part) => {
		const rules = readItemRules(part);
		if (!rules) bad.add(field);
		return rules || {};
	};
	const parts = [];
	if (draft.base || kind !== "other") parts.push({kind, ...(draft.base ? {base: draft.base} : {})});
	if (isWeapon) {
		const {category, damageType, properties, ammunition} = draft;
		parts.push({category, damageType, properties, ammunition});
		check("damage", {kind, damageType, damage: draft.damage.trim()});
		if (draft.twoHands.trim()) check("twoHands", {kind, damageType, damage: "1d4", twoHands: draft.twoHands});
		check("range", {kind, range: draft.range.trim()});
		parts.push({damage: draft.damage.trim(), twoHands: draft.twoHands.trim(), range: draft.range.trim()});
	} else if (kindGroup(kind) === "armor") {
		const {weight, stealth} = draft;
		parts.push({weight, stealth}, check("armorClass", {kind, weight, armorClass: typed(draft.armorClass)}));
		if (kind === "armor") parts.push(check("strength", {kind, weight, armorClass: 10, strength: typed(draft.strength)}).strength ? {strength: typed(draft.strength)} : {});
	} else if (kind === "potion") parts.push(check("heal", {kind, heal: draft.heal.trim()}));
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

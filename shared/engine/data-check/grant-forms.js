// The forms of what an entry gives: proficiencies, ability increases and defenses.
import {SKILLS} from "../../util.js";
import {skillOf} from "../skills.js";
import {ABILITY_BY_NAME} from "./abilities.js";
import {count, isObj} from "./forms.js";

const lc = s => String(s ?? "").toLowerCase();
const letters = s => lc(s).replace(/[^a-z]/g, "");

const SKILL_BY_LETTERS = new Map(Object.keys(SKILLS).map(s => [letters(s), s]));
const ARMOR = new Map([["light", "light"], ["medium", "medium"], ["heavy", "heavy"], ["shield", "shield"], ["shields", "shield"]]);

/** The one-word grants ("any two skills") that the engine knows, per kind of proficiency. */
const ANY_KEYS = {
	skill: ["any", "anySkill"],
	language: ["any", "anyLanguage", "anyStandard", "anyExotic", "anyRare"],
	tool: ["any", "anyTool", "anyArtisansTool", "anyMusicalInstrument", "anyGamingSet"],
	save: ["any"],
	weapon: [],
	armor: [],
	expertise: ["anyProficientSkill"],
};

/** The known name for a name in the data, or null. Languages, tools and weapons have open lists: each name counts. */
function knownName (kind, name, ctx) {
	const word = String(name).split("|")[0].trim();
	switch (kind) {
		case "skill":
		case "expertise": return SKILL_BY_LETTERS.get(letters(word)) || skillOf(word, ctx?.skills);
		case "save": return ABILITY_BY_NAME.get(lc(word)) || null;
		case "armor": return ARMOR.get(lc(word)) || null;
		default: return word ? name : null;
	}
}

/** One entry of a proficiency list, such as {arcana: true, choose: {from: ["history"], count: 1}}. */
export const grant = kind => (obj, note, ctx) => {
	if (!isObj(obj)) {
		// "arcana" instead of {arcana: true}
		const name = typeof obj === "string" ? knownName(kind, obj, ctx) : null;
		if (name) return Object.fromEntries([[name, true]]);
		note(typeof obj === "string" ? "value" : "shape", obj);
		return undefined;
	}
	const out = [];
	for (const [k, v] of Object.entries(obj)) {
		if (v == null || v === false) continue;
		if (k === "choose" || (k === "all" && kind === "weapon")) {
			const chosen = grantChoice(kind, v, note, ctx);
			if (chosen) out.push([k, chosen]);
		} else if (ANY_KEYS[kind].includes(k)) out.push([k, count(v)]);
		else if (kind === "expertise" && !knownName(kind, k, ctx)) note("skills", k === "anyProficientTool" ? "" : k.split("|")[0]);
		else if (k === "other" && kind === "language") out.push([k, v]);
		else if (/^any([A-Z]|$)/.test(k)) note("value", k);
		else if (v !== true && typeof v !== "number") note("shape", k);
		else {
			const name = knownName(kind, k, ctx);
			if (name) out.push([name, true]);
			else note("value", k.split("|")[0]);
		}
	}
	// An entry that lost all of its content gives nothing. An entry that was empty before is a real option.
	return out.length || !Object.keys(obj).length ? Object.fromEntries(out) : undefined;
};

/** The `choose` of a proficiency entry with the names that the app knows, or null when none is left. */
function grantChoice (kind, v, note, ctx) {
	if (isObj(v) && kind === "weapon" && typeof v.fromFilter === "string") return {...v, count: count(v.count)};
	const from = isObj(v) ? v.from : v;
	if (!Array.isArray(from)) {
		note("shape", "choose");
		return null;
	}
	const names = [];
	for (const x of from) {
		if (typeof x !== "string") continue;
		const name = kind === "skill" && lc(x) === "anyskill" ? x : knownName(kind, x, ctx);
		if (name) names.push(name);
		else note("value", x.split("|")[0]);
	}
	return names.length ? {...(isObj(v) ? v : {}), from: names, count: count(v.count)} : null;
}

const abilitiesOf = v => (Array.isArray(v) ? v.map(a => ABILITY_BY_NAME.get(lc(a))).filter(Boolean) : []);

/** The `choose` of an ability entry, or null when it does not say which abilities or numbers. */
function abilityChoice (v, note) {
	if (isObj(v.weighted)) {
		const from = abilitiesOf(v.weighted.from);
		const weights = Array.isArray(v.weighted.weights) ? v.weighted.weights.filter(Number.isFinite).slice(0, 30) : [];
		return from.length && weights.length ? {...v, weighted: {...v.weighted, from, weights}} : null;
	}
	const from = abilitiesOf(v.from);
	if (!from.length) return null;
	const numbers = {};
	for (const field of ["count", "amount"]) {
		if (v[field] == null) continue;
		numbers[field] = count(v[field]);
		if (numbers[field] !== Number(v[field])) note("value", v[field]);
	}
	return {...v, from, ...numbers};
}

/** One entry of `ability`: {str: 2} or {choose: {from, amount, count}} or {choose: {weighted: {from, weights}}}. */
export const abilityEntry = (obj, note) => {
	if (!isObj(obj)) {
		note("shape");
		return undefined;
	}
	const out = [];
	for (const [k, v] of Object.entries(obj)) {
		if (v == null) continue;
		if (["max", "hidden"].includes(k)) out.push([k, v]);
		else if (k === "choose") {
			const choice = isObj(v) ? abilityChoice(v, note) : null;
			if (choice) out.push([k, choice]);
			else note("shape", "choose");
		} else {
			const name = ABILITY_BY_NAME.get(lc(k));
			if (!name) note("value", k);
			else if (!Number.isFinite(Number(v))) note("shape", k);
			else out.push([name, Number(v)]);
		}
	}
	return out.length ? Object.fromEntries(out) : undefined;
};

/** Resistances and immunities: a name, or {choose: {from: [names]}}. */
export const defense = known => (v, note) => {
	if (typeof v === "string") {
		if (known.has(lc(v).trim())) return lc(v).trim();
		note("value", v);
		return undefined;
	}
	const names = isObj(v) && isObj(v.choose) && Array.isArray(v.choose.from) ? v.choose.from : [];
	const from = names.filter(x => typeof x === "string" && known.has(lc(x)));
	if (from.length) return {...v, choose: {...v.choose, from, count: count(v.choose.count)}};
	note("shape");
	return undefined;
};

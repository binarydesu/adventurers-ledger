// Species with a fixed set of variants ("Tiefling; Abyssal Legacy", "Dragonborn (Black)"), and species that several
// books print. The data describes a variant twice: as an own version of the species, and as single options of the
// species, such as a list of resistances. The player must decide only once.
import {parseUid, stripTags} from "../util.js";
import {numberOf} from "./text-grants.js";
import {fitsRuleset, reprintPasses} from "./sources.js";
import {getEntity} from "./data-index.js";

const lc = s => String(s ?? "").toLowerCase();
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What a version can fix, and the base offers as an open choice. */
const DECIDED = ["ability", "skillProficiencies", "languageProficiencies", "toolProficiencies", "weaponProficiencies", "armorProficiencies",
	"skillToolLanguageProficiencies", "resist", "immune", "conditionImmune", "feats", "additionalSpells"];

/** The own part of a version name: "Tiefling; Abyssal Legacy" gives "Abyssal Legacy". Null when the name has another form. */
function ownPart (base, name) {
	if (lc(name).startsWith(`${lc(base)}; `)) return name.slice(base.length + 2);
	const inner = /^(.*?) \((.*)\)$/.exec(name);
	if (!inner) return null;
	if (lc(inner[1]) === lc(base)) return inner[2];
	const outer = /^(.*?) \((.*)\)$/.exec(base);
	return outer && lc(inner[1]) === lc(outer[1]) && lc(inner[2]).startsWith(`${lc(outer[2])}; `) ? inner[2].slice(outer[2].length + 2) : null;
}

/** The traits that only the variant has. */
function ownTraits (base, version) {
	const known = new Set((base.entries || []).map(e => JSON.stringify(e)));
	return (version.entries || []).filter(e => !known.has(JSON.stringify(e)));
}

/**
 * The data can leave the resistance of a variant open, although its text names the damage type ("Dragonborn (Chromatic;
 * Black)"). When the own traits of the variant name exactly one of the types, the variant gives this one.
 */
export function settleVariant (base, version) {
	const from = Array.isArray(version.resist) && version.resist.length === 1 ? version.resist[0]?.choose?.from : null;
	if (!Array.isArray(from)) return version;
	const text = lc(JSON.stringify(ownTraits(base, version)));
	const named = from.filter(type => typeof type === "string" && /^[a-z]+$/i.test(type) && new RegExp(`(?:^|[^a-z])${lc(type)}(?:[^a-z]|$)`).test(text));
	return named.length === 1 ? {...version, resist: named} : version;
}

/** The level at which the player makes this decision: a trait can start with "When you reach 3rd level". */
function decisionLevel (base, version) {
	const first = ownTraits(base, version)[0];
	const text = typeof first === "string" ? first : (first?.entries || []).find(x => typeof x === "string");
	const m = /^(?:when|once|starting when) you reach (?:character level (\d+)|(\d+)\w* level)/i.exec(text || "");
	return m ? Number(m[1] || m[2]) : 1;
}

/**
 * The variants of a species as one decision, or null.
 * {required, group: "Legacy" | null, level, options: [{value, label, source}]}. A single version is an optional variant.
 */
export function speciesVariants (base, versions, keyOf) {
	if (!versions.length) return null;
	const parts = versions.map(v => ownPart(String(base.name), String(v.name)));
	const required = versions.length > 1 && parts.every(Boolean);
	// All parts end with one word, such as "Lineage": it is the name of the decision.
	const last = required ? parts.map(p => /^(.+) (\S+)$/.exec(p)) : [];
	const group = required && last.every(m => m && m[2] === last[0][2]) ? last[0][2] : null;
	const labelOf = (version, i) => {
		if (group) return last[i][1];
		return required ? parts[i] : version.name;
	};
	return {
		required, group,
		level: required ? Math.min(...versions.map(v => decisionLevel(base, v))) : 1,
		options: versions.map((v, i) => ({value: keyOf(v), label: labelOf(v, i), source: v.source})),
	};
}

/** The species while its variant is open: without the options that the variant decides. */
export function withoutVariantOptions (base, versions) {
	const out = {...base};
	for (const key of DECIDED) if (base[key] != null && versions.some(v => !same(v[key], base[key]))) delete out[key];
	return out;
}

/** The variant that older characters chose with the single options: the spell list, or the resistance. */
export function variantOfOptions (base, versions, stored) {
	const only = list => (list.length === 1 ? list[0] : null);
	const spells = Array.isArray(base.additionalSpells) ? base.additionalSpells[Number(stored("species:spells:alt") ?? NaN)]?.name : null;
	const bySpells = spells ? only(versions.filter(v => lc(v.name).includes(lc(spells)))) : null;
	const resist = [].concat(stored("species:resist:0") ?? [])[0];
	return bySpells || (typeof resist === "string" ? only(versions.filter(v => Array.isArray(v.resist) && v.resist.some(r => lc(r) === lc(resist)))) : null);
}

/** True when a newer print of this species is in the list too. */
export function isOlderPrint (idx, ent, list) {
	return reprintPasses(ent, uid => {
		const hit = getEntity(idx, "race", parseUid(uid).key);
		return Boolean(hit) && hit !== ent && list.has(hit);
	});
}

export const speciesFits = (idx, ent, ruleset) => fitsRuleset(ent, ruleset, uid => getEntity(idx, "race", parseUid(uid).key));

const NTH = "(\\d+)(?:st|nd|rd|th) level";
const TRAIT_OPTIONS = new RegExp(`^at ${NTH}, .*\\bchoose one of (the options you didn['’]t take at ${NTH}, or one of )?the following options:$`, "i");

/**
 * The lists in the text of a trait from which the player picks one entry for good: "At 5th level, choose one of the
 * following options:" and then the list. [{level, options: [{name, entries}]}]. A list can also offer the options that
 * are left from the ones before. Another form, such as "choose one each time", gives nothing.
 */
export function traitOptions (trait) {
	const out = [];
	const entries = Array.isArray(trait?.entries) ? trait.entries : [];
	const textsOf = option => (Array.isArray(option.entries) ? option.entries : [option.entry].filter(x => typeof x === "string"));
	entries.forEach((e, i) => {
		const m = typeof e === "string" ? TRAIT_OPTIONS.exec(stripTags(e)) : null;
		const list = entries[i + 1];
		const items = m && list?.type === "list" && Array.isArray(list.items) ? list.items : [];
		const own = items.filter(o => typeof o?.name === "string" && o.name).map(o => ({name: o.name, entries: textsOf(o)}));
		if (own.length > 1 && own.length === items.length) out.push({level: Number(m[1]), options: [...own, ...(m[2] ? out.flatMap(l => l.options) : [])]});
	});
	return out;
}

const TRAIT_COUNT = /\b(?:any|choose|select|pick)\s+(\w+)\s+(?:\w+\s+)?traits\b/i;

/**
 * Some books build a species from a list of traits that the player can swap ("building your character around any eight
 * traits"). The data has this only in the text: links to optional features, and a filter link with their type.
 * {types, count, suggested: [key], fewer: {feet, small} | null}, or null for every other species.
 */
export function speciesTraits (race, idx) {
	if (race.optionalfeatureProgression) return null;
	const text = JSON.stringify(race.entries || []);
	const links = [...text.matchAll(/\{@optfeature ([^|}]+)\|([^|}]+)/g)];
	const keys = links.map(([, name, source]) => `${lc(name)}|${lc(source)}`).filter(k => idx.optionalfeatures.has(k));
	const filter = /\{@filter [^}]*\|optionalfeatures\|([^}]*)\}/.exec(text)?.[1];
	let types = (/feature type=([^|]+)/i.exec(filter || "")?.[1] || "").split(";").map(x => lc(x.trim())).filter(Boolean);
	if (!types.length && keys.length) {
		// Without a filter link, the types that all named traits have in common count.
		const typesOf = k => (idx.optionalfeatures.get(k).featureType || []).map(lc);
		types = keys.map(typesOf).reduce((a, b) => a.filter(x => b.includes(x)));
	}
	const count = numberOf(TRAIT_COUNT.exec(stripTags(text))?.[1]) || keys.length;
	if (!types.length || count < 2) return null;
	const seen = new Map();
	const suggested = keys.map(k => {
		seen.set(k, (seen.get(k) || 0) + 1);
		return seen.get(k) > 1 ? `${k}*${seen.get(k)}` : k;
	});
	const speed = stripTags(JSON.stringify(race.speedEntry || ""));
	const fewer = /reduce your speed by (\d+) feet to gain an extra/i.exec(speed);
	return {types, count, suggested: suggested.slice(0, count), fewer: fewer ? {feet: Number(fewer[1]), small: /if you are small/i.test(speed)} : null};
}

// Finds the spells that a text of the data means: a filter, a list of names, or one name. Only spells that the sources
// and the rules year allow count. `rules` is what `rulesOf` gives.
import {displayName, entKey, parseUid, plainName, lc} from "../../util.js";
import {readFilter} from "../filters.js";

/** The most names of a fixed list. The data is untrusted, and each unknown name costs a search. */
const MAX_LISTED_SPELLS = 60;

const keyOf = spell => entKey(spell.name, spell.source);

/** Spells as the options of a Choice. */
function optionsOf (spells) {
	const options = spells.map(sp => ({value: keyOf(sp), label: sp.name, source: sp.source, entity: {kind: "spell", key: keyOf(sp)}}));
	return options.sort((a, b) => a.label.localeCompare(b.label));
}

/** Whether a spell is on the list of a class. The class of the core book counts first, then each class with this name. */
function isOfClass ({idx, coreSource}, spell, name) {
	const classes = [...(spell._classes || []), ...(spell._classVariants || [])];
	const core = `${name}|${lc(coreSource)}`;
	return idx.classes.has(core) ? classes.includes(core) : classes.some(key => key.startsWith(`${name}|`));
}

/**
 * Whether a spell fits a 5etools filter such as "level=0|class=Wizard", "level=1|school=E;D",
 * "source=EGW;!XGE" or "level=1|components & miscellaneous=ritual", as a function. An empty filter matches every spell,
 * and so does a part that the app does not know.
 */
export function spellFilter (rules, text) {
	const filter = readFilter(text);
	const [levels, schools, subschools] = ["level", "school", "subschool"].map(name => filter.get(name));
	// "magus (tmc'24)" has the short name of the book behind the class.
	const classes = filter.get("class")?.map(name => name.replace(/ \([^)]*\)$/, ""));
	const sources = filter.get("source") || [];
	const only = sources.filter(x => !x.startsWith("!"));
	const without = sources.filter(x => x.startsWith("!")).map(x => x.slice(1));
	const misc = filter.get("components & miscellaneous") || [];
	const attacks = filter.get("spell attack");
	const times = filter.get("casting time");
	return spell => {
		const source = lc(spell.source);
		if (levels && !levels.includes(String(spell.level))) return false;
		if (schools && !schools.includes(lc(spell.school))) return false;
		if (subschools && !(spell.subschools || []).some(name => subschools.includes(lc(name)))) return false;
		if (only.length && !only.includes(source)) return false;
		if (without.includes(source)) return false;
		if (misc.includes("ritual") && !spell.meta?.ritual) return false;
		if (misc.includes("concentration") && !(spell.duration || []).some(d => d?.concentration)) return false;
		if (attacks && !(spell.spellAttack || []).some(kind => attacks.includes(lc(kind)))) return false;
		if (times && !(spell.time || []).some(time => time?.number === 1 && times.includes(lc(time.unit)))) return false;
		return !classes || classes.some(name => isOfClass(rules, spell, name));
	};
}

/** The spells that fit such a filter, as options. */
export function spellsOfFilter (rules, text) {
	const fits = spellFilter(rules, text);
	return optionsOf([...rules.idx.spells.values()].filter(spell => rules.allowsSpell(spell) && fits(spell)));
}

/** Whether at least one spell fits such a filter. */
export function hasSpellOfFilter (rules, text) {
	const fits = spellFilter(rules, text);
	return [...rules.idx.spells.values()].some(spell => fits(spell) && rules.allowsSpell(spell));
}

/**
 * The spells of a fixed list, each as "name" or "name|source", with an optional "#c" for a cantrip. A name without
 * a source means the core book of the ruleset. Where the data has no spell under that key, as for a homebrew list
 * that names a spell of another book without it, the name alone counts.
 */
export function spellsOfList (rules, list) {
	const found = new Map();
	for (const uid of list.slice(0, MAX_LISTED_SPELLS)) {
		if (typeof uid !== "string") continue;
		const {name, key} = parseUid(uid, rules.coreSource);
		const exact = rules.idx.spells.get(key);
		const spell = exact && rules.allowsSource(exact.source) ? exact : spellByName(rules, name);
		if (spell) found.set(keyOf(spell), spell);
	}
	return optionsOf([...found.values()]);
}

/**
 * The spell that a reference means: "name", "name|source" or with a "#c" for a cantrip. A name without a source
 * means the core book of the ruleset. Homebrew often names the wrong book, or a book that this server does not
 * have. Then the name alone counts. `ent` is null when the data has no such spell. The name is good to show then.
 */
export function findSpell (rules, ref) {
	const uid = parseUid(ref, rules.coreSource);
	const ent = rules.idx.spells.get(uid.key) || spellByName(rules, uid.name);
	if (!ent) return {ent: null, key: uid.key, name: displayName(uid.name), source: uid.source.toUpperCase()};
	return {ent, key: keyOf(ent), name: ent.name, source: ent.source};
}

/**
 * The spell that a name means when the data does not have it in the named book, or null. The
 * spell that replaced it (`reprintedAs`) comes first, then a spell with the same name.
 */
function spellByName ({idx, allowsSpell}, name) {
	const wanted = plainName(name);
	const named = [...idx.spells.values()].filter(sp => plainName(sp.name) === wanted);
	for (const sp of named) {
		for (const ref of Array.isArray(sp.reprintedAs) ? sp.reprintedAs : []) {
			const uid = typeof ref === "string" ? ref : ref?.uid || "";
			const next = idx.spells.get(parseUid(uid).key);
			if (next && allowsSpell(next)) return next;
		}
	}
	return named.find(allowsSpell) || null;
}

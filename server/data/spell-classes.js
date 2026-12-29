// Which classes and subclasses have a spell. The 5etools data has a file of its own for this. Older formats and homebrew
// write the classes at the spell, or the spells at the class.

import {nameSource, strip} from "./entries.js";
import {plainName, lc} from "../../shared/util.js";

/** The class keys of a part of the file: {CLASS_SOURCE: {ClassName: ...}}. */
function classKeys (bySource) {
	return Object.entries(bySource || {}).flatMap(([source, byName]) => Object.keys(byName || {}).map(name => `${lc(name)}|${lc(source)}`));
}

/** The keys of the subclasses: {CLASS_SOURCE: {ClassName: {SUBCLASS_SOURCE: {ShortName: ...}}}}. */
function subclassKeys (bySource) {
	const keys = [];
	for (const [classSource, byClass] of Object.entries(bySource || {})) {
		for (const [className, bySubclassSource] of Object.entries(byClass || {})) {
			for (const [source, byShortName] of Object.entries(bySubclassSource || {})) {
				for (const shortName of Object.keys(byShortName || {})) keys.push([className, classSource, shortName, source].map(lc).join("|"));
			}
		}
	}
	return keys;
}

/** gendata-spell-source-lookup.json, {source: {name: {class, classVariant, subclass}}}, as a Map from the key of a spell. */
function readLookup (lookup) {
	const out = new Map();
	for (const [source, byName] of Object.entries(lookup || {})) {
		for (const [name, info] of Object.entries(byName || {})) {
			out.set(`${lc(name)}|${lc(source)}`, {
				classes: classKeys(info.class),
				variants: classKeys(info.classVariant),
				subclasses: subclassKeys(info.subclass),
			});
		}
	}
	return out;
}

const NO_CLASSES = {classes: [], variants: [], subclasses: []};

/** A spell with the keys of its classes: `_classes`, `_classVariants` (from an optional class feature) and `_subclasses`. */
function withClasses (spell, found = NO_CLASSES) {
	const classes = [...found.classes, ...(spell.classes?.fromClassList || []).map(nameSource)];
	const variants = [...found.variants, ...(spell.classes?.fromClassListVariant || []).map(nameSource)];
	return {
		...strip(spell),
		_classes: [...new Set(classes)],
		...(variants.length ? {_classVariants: [...new Set(variants)]} : {}),
		...(found.subclasses.length ? {_subclasses: [...new Set(found.subclasses)]} : {}),
	};
}

/** Finds the spells that a class names. A name without a book means each spell with that name: the rules year of the character decides later. */
function spellFinder (spells) {
	const byKey = new Map(spells.map(s => [nameSource(s), s]));
	const byName = new Map();
	for (const s of spells) {
		const name = plainName(s.name);
		if (!byName.has(name)) byName.set(name, []);
		byName.get(name).push(s);
	}
	return ref => {
		const [name, source] = String(ref).split("|").map(x => x.trim());
		const exact = source ? byKey.get(nameSource({name, source})) : null;
		return exact ? [exact] : byName.get(plainName(name)) || [];
	};
}

/**
 * The spells and the subclasses with their links: {spell, subclass}. `lookup` is the file of the 5etools data. Older
 * homebrew names the spells on the class (`classSpells`) or the subclass (`subclassSpells`): the classes go to the
 * spells, and such a subclass gets an expanded list.
 */
export function linkSpells ({spell, class: classes, subclass}, lookup) {
	const found = readLookup(lookup);
	const spells = spell.map(s => withClasses(s, found.get(nameSource(s))));
	const find = spellFinder(spells);
	const names = list => (Array.isArray(list) ? list.filter(x => typeof x === "string") : []);
	for (const cls of classes) {
		for (const s of names(cls.classSpells).flatMap(find)) s._classes = [...new Set([...s._classes, nameSource(cls)])];
	}
	return {
		spell: spells,
		subclass: subclass.map(sc => {
			const listed = names(sc.subclassSpells);
			return listed.length && !sc.additionalSpells ? {...sc, additionalSpells: [{expanded: {_: listed}}]} : sc;
		}),
	};
}

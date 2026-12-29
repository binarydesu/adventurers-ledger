// Lookup structures over a compendium bundle (5etools format, pre-resolved by the server).

import {entKey} from "../util.js";
import {addedSkills} from "./skills.js";

const lc = s => String(s ?? "").toLowerCase();

export function classKey (cls) {
	return entKey(cls.name, cls.source);
}

export function subclassKey (sc) {
	return `${lc(sc.className)}|${lc(sc.classSource || "PHB")}|${lc(sc.shortName)}|${lc(sc.source)}`;
}

/** UID of a class feature reference, e.g. "Fighting Style|Fighter|XPHB|1" (5etools defaults: class source PHB, feature source = class source). */
export function parseClassFeatureRef (ref) {
	const [name, className, classSource, level, source] = String(ref).split("|").map(s => s.trim());
	const cs = classSource || "PHB";
	return {name, className, classSource: cs, level: Number(level), source: source || cs};
}

export function parseSubclassFeatureRef (ref) {
	const [name, className, classSource, subclassShortName, subclassSource, level, source] = String(ref).split("|").map(s => s.trim());
	const cs = classSource || "PHB";
	const ss = subclassSource || "PHB";
	return {name, className, classSource: cs, subclassShortName, subclassSource: ss, level: Number(level), source: source || ss};
}

const idOf = parts => parts.map(lc).join("|");
export const classFeatureId = f => idOf([f.name, f.className, f.classSource, String(f.level), f.source]);
export const subclassFeatureId = f => idOf([f.name, f.className, f.classSource, f.subclassShortName, f.subclassSource, String(f.level), f.source]);

/** The source that an entry belongs to. Most magic variants name it only in `inherits`. */
export function sourceOf (kind, ent) {
	const inherited = kind === "magicvariant" ? ent?.inherits?.source : null;
	return ent?.source ?? (typeof inherited === "string" ? inherited : null);
}

/** The key of a magic variant. Characters and treasure store it. */
export const variantKey = v => entKey(v.name, v.inherits?.source || v.source || "DMG");

function mapBy (list, keyFn) {
	const m = new Map();
	for (const e of list || []) {
		const k = keyFn(e);
		if (!m.has(k)) m.set(k, e);
	}
	return m;
}

export function createIndex (bundle) {
	const idx = {
		bundle,
		sources: bundle.sources || [],
		levelXp: bundle.levelXp || {},
		sourceById: new Map((bundle.sources || []).map(s => [lc(s.id), s])),
		classes: mapBy(bundle.class, classKey),
		subclasses: mapBy(bundle.subclass, subclassKey),
		classFeatures: mapBy(bundle.classFeature, classFeatureId),
		subclassFeatures: mapBy(bundle.subclassFeature, subclassFeatureId),
		races: mapBy(bundle.race, e => entKey(e.name, e.source)),
		subraces: mapBy(bundle.subrace, e => entKey(e.name, e.source)),
		backgrounds: withCustomBackgrounds(mapBy(bundle.background, e => entKey(e.name, e.source))),
		feats: mapBy(bundle.feat, e => entKey(e.name, e.source)),
		optionalfeatures: mapBy(bundle.optionalfeature, e => entKey(e.name, e.source)),
		spells: mapBy(bundle.spell, e => entKey(e.name, e.source)),
		items: mapBy(bundle.item, e => entKey(e.name, e.source)),
		baseitems: mapBy(bundle.baseitem, e => entKey(e.name, e.source)),
		itemGroups: mapBy(bundle.itemGroup, e => entKey(e.name, e.source)),
		magicvariants: mapBy(bundle.magicvariant, variantKey),
		skills: addedSkills(bundle.skill),
		languages: mapBy(bundle.language, e => entKey(e.name, e.source)),
		conditions: mapBy([...(bundle.condition || []), ...(bundle.status || [])], e => entKey(e.name, e.source)),
		actions: bundle.action || [],
		itemProperties: mapBy(bundle.itemProperty, e => `${lc(e.abbreviation)}|${lc(e.source)}`),
		itemMasteries: mapBy(bundle.itemMastery, e => entKey(e.name, e.source)),
		itemTypes: mapBy(bundle.itemType, e => `${lc(e.abbreviation)}|${lc(e.source)}`),
		subclassesByClass: new Map(),
		subracesByBase: new Map(),
		versionsByBase: new Map(),
		spellsByClass: new Map(),
		spellsBySubclass: new Map(),
	};

	for (const sc of bundle.subclass || []) {
		const k = `${lc(sc.className)}|${lc(sc.classSource || "PHB")}`;
		if (!idx.subclassesByClass.has(k)) idx.subclassesByClass.set(k, []);
		idx.subclassesByClass.get(k).push(sc);
	}
	for (const sr of bundle.subrace || []) {
		if (!idx.subracesByBase.has(sr._baseKey)) idx.subracesByBase.set(sr._baseKey, []);
		idx.subracesByBase.get(sr._baseKey).push(sr);
	}
	for (const r of bundle.race || []) {
		if (!r._versionOf) continue;
		const k = entKey(r._versionOf.name, r._versionOf.source);
		if (!idx.versionsByBase.has(k)) idx.versionsByBase.set(k, []);
		idx.versionsByBase.get(k).push(r);
	}
	for (const sp of bundle.spell || []) {
		for (const ck of [...(sp._classes || []), ...(sp._classVariants || [])]) {
			if (!idx.spellsByClass.has(ck)) idx.spellsByClass.set(ck, []);
			idx.spellsByClass.get(ck).push(sp);
		}
		for (const sk of sp._subclasses || []) {
			if (!idx.spellsBySubclass.has(sk)) idx.spellsBySubclass.set(sk, []);
			idx.spellsBySubclass.get(sk).push(sp);
		}
	}
	return idx;
}

export function getClassFeature (idx, ref) {
	return idx.classFeatures.get(classFeatureId(parseClassFeatureRef(ref))) || null;
}

export function getSubclassFeature (idx, ref) {
	return idx.subclassFeatures.get(subclassFeatureId(parseSubclassFeatureRef(ref))) || null;
}

/** What names a class or subclass feature in the 5etools data. Its name alone is not enough. */
export function featureRef (feat) {
	const {className, classSource = "PHB", subclassShortName, subclassSource, level} = feat;
	if (!subclassShortName) return {prop: "classFeature", className, classSource, level};
	return {prop: "subclassFeature", className, classSource, subclassShortName, subclassSource, level};
}

/** Look up any entity by kind and "name|source" key. */
export function getEntity (idx, kind, key) {
	const map = {
		race: idx.races, subrace: idx.subraces, background: idx.backgrounds, feat: idx.feats, optionalfeature: idx.optionalfeatures,
		spell: idx.spells, item: idx.items, baseitem: idx.baseitems, class: idx.classes, subclass: idx.subclasses, condition: idx.conditions,
		language: idx.languages,
	}[kind];
	return map?.get(lc(key)) || null;
}

/** Resolve an item key against magic items first, then base items. */
export function getAnyItem (idx, key) {
	const k = lc(key);
	return idx.items.get(k) || idx.baseitems.get(k) || null;
}

/** The 2024 flexible ability increase of a background: +2/+1 or +1/+1/+1 among the given abilities. */
export function flexibleAbility (from) {
	return [{choose: {weighted: {from: [...from], weights: [2, 1]}}}, {choose: {weighted: {from: [...from], weights: [1, 1, 1]}}}];
}

/**
 * Custom backgrounds. 2024: the server adds "Custom Background" (XDMG) to the bundle. 2014: the data has
 * "Custom Background" (PHB); its tool/language options are corrected to the rule "a total of two tool
 * proficiencies or languages".
 */
function withCustomBackgrounds (map) {
	const phb = map.get("custom background|phb");
	if (phb) {
		map.set("custom background|phb", {
			...phb,
			_custom: true,
			languageProficiencies: undefined,
			skillToolLanguageProficiencies: [{choose: [{from: ["anyTool", "anyLanguage"], count: 2}]}],
		});
	}
	return map;
}

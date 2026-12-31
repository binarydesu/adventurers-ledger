// The names of the data, so that the data check finds what an entry refers to.
import {entKey, parseUid, plainName, lc} from "../../util.js";
import {classFeatureId, parseClassFeatureRef, parseSubclassFeatureRef, subclassFeatureId} from "../data-index.js";
import {guideOf, handbookOf} from "../core-books.js";
import {markedVersion, RULESETS} from "../rules-version.js";
import {addedSkills} from "../skills.js";

/** The handbook and the guide of the rules version of `ent`, then the ones of the other version. */
function coreBooksFor (ent) {
	const own = markedVersion(ent) || "2024";
	return [own, ...RULESETS.filter(ruleset => ruleset !== own)].flatMap(ruleset => [handbookOf(ruleset), guideOf(ruleset)]).map(lc);
}

/** The kinds of features: how to read a reference, its exact id, a loose id without the books, and how to write it. */
const FEATURES = [
	{
		kind: "classFeature",
		parse: parseClassFeatureRef,
		exactId: classFeatureId,
		looseId: f => [plainName(f.name), lc(f.className), f.level].join("|"),
		refTo: f => [f.name, f.className, f.classSource, f.level, f.source].join("|"),
	},
	{
		kind: "subclassFeature",
		parse: parseSubclassFeatureRef,
		exactId: subclassFeatureId,
		looseId: f => [plainName(f.name), lc(f.className), lc(f.subclassShortName), f.level].join("|"),
		refTo: f => [f.name, f.className, f.classSource, f.subclassShortName, f.subclassSource, f.level, f.source].join("|"),
	},
];

/** The entry of the same book comes first, then the core book of the rules year of the entry `ent` that names it. */
function best (found, ent) {
	const order = [lc(ent.source), ...coreBooksFor(ent)];
	const rank = e => (order.includes(lc(e.source)) ? order.indexOf(lc(e.source)) : order.length);
	return [...found].sort((a, b) => rank(a) - rank(b))[0];
}

/** Map of an id to the entries with this id. */
function groupBy (entries, idOf) {
	const groups = new Map();
	for (const e of entries) {
		const id = idOf(e);
		if (!groups.has(id)) groups.set(id, []);
		groups.get(id).push(e);
	}
	return groups;
}

/**
 * A function (uid, ent) for the entries of these kinds: `uid` when it is exact, else that of the entry with the same
 * name, or null. `ent` is the entry that has the reference.
 */
function entryFinder (lists, kinds) {
	const entries = kinds.flatMap(kind => lists[kind] || []).filter(e => typeof e?.name === "string" && typeof e.source === "string");
	const exact = new Set(entries.map(e => entKey(e.name, e.source)));
	const byName = groupBy(entries, e => plainName(e.name));
	return (uid, ent) => {
		const {name, key} = parseUid(uid, "PHB");
		if (exact.has(key)) return uid;
		const found = byName.get(plainName(name));
		if (!found) return null;
		const entry = best(found, ent);
		return `${entry.name}|${entry.source}`;
	};
}

/** The same for a kind of features, where the class and the level count too. */
function featureFinder (features, {parse, exactId, looseId, refTo}) {
	const exact = new Set(features.map(f => exactId(f)));
	const loose = groupBy(features, looseId);
	return (uid, ent) => {
		const ref = parse(uid);
		if (exact.has(exactId(ref))) return uid;
		const found = loose.get(looseId(ref));
		return found ? refTo(best(found, ent)) : null;
	};
}

/**
 * Finds the entry that a name in the data means. `lists` has the entries by kind, before any content is blocked.
 * `for(ent)` gives the `ctx` for the forms of this entry: {spells, skills, find(kind, uid), findFeature(kind, uid)}.
 * The two functions return the reference itself when it is exact, else the reference to the entry with the same name,
 * or null.
 */
export function referenceIndex (lists) {
	const entries = {feat: entryFinder(lists, ["feat"]), item: entryFinder(lists, ["item", "baseitem", "itemGroup"])};
	const features = Object.fromEntries(FEATURES.map(rules => [rules.kind, featureFinder(lists[rules.kind] || [], rules)]));
	const skills = addedSkills(lists.skill);
	const spells = new Set((lists.spell || []).map(s => plainName(s.name)));
	return {
		for: ent => ({
			spells,
			skills,
			find: (kind, uid) => entries[kind](uid, ent),
			findFeature: (kind, uid) => features[kind](uid, ent),
		}),
	};
}

// The species and the subspecies of the bundle, from the entries of the data after their `_copy`. The 5etools data
// calls them "race" and "subrace".

import {expandVersions} from "./copy.js";
import {nameSource, strip} from "./entries.js";
import {deepClone, lc, ABILITIES} from "../../shared/util.js";

// --- Subraces (port of 5etools Renderer.race._getMergedSubrace, MIT) ---------------------------------

export function getSubraceName (raceName, subraceName) {
	if (!subraceName) return raceName;
	const m = /^(.*?)(\(.*?\))$/.exec(raceName || "");
	if (!m) return `${raceName} (${subraceName})`;
	const inner = m[2].substring(1, m[2].length - 1);
	return `${m[1]}(${[inner, subraceName].join("; ")})`;
}

// How a subrace changes a field of its race. `sub` has the field. With `sub.overwrite`, it can replace the one of the race.

function mergeAbility (race, sub) {
	const base = sub.overwrite?.ability || !race.ability ? sub.ability.map(() => ({})) : race.ability;
	return base.length === sub.ability.length ? base.map((obj, i) => ({...obj, ...sub.ability[i]})) : sub.ability;
}

function mergeEntries (race, sub) {
	const entries = [...(race.entries || [])];
	for (const ent of sub.entries) {
		// An entry can name the one of the race that it replaces.
		const replaced = ent?.data?.overwrite;
		const at = replaced ? entries.findIndex(it => lc(it?.name).trim() === lc(replaced).trim()) : -1;
		if (at >= 0) entries[at] = ent;
		else entries.push(ent);
	}
	return entries;
}

function mergeList (race, sub, prop) {
	return sub.overwrite?.[prop] ? sub[prop] : (race[prop] || []).concat(sub[prop]);
}

function mergeSkills (race, sub) {
	const [ofRace, ofSub] = [race.skillProficiencies, sub.skillProficiencies];
	const isMerged = ofRace && !sub.overwrite?.skillProficiencies && ofRace.length === 1 && ofSub.length === 1;
	return isMerged ? [{...ofRace[0], ...ofSub[0]}] : ofSub;
}

const MERGED_FIELDS = Object.entries({
	ability: mergeAbility, entries: mergeEntries, traitTags: mergeList, languageProficiencies: mergeList, skillProficiencies: mergeSkills,
});

function mergeSubrace (raceIn, subIn) {
	const {subraces, srd, srd52, basicRules, basicRules2024, _versions, reprintedAs, ...race} = deepClone(raceIn);
	const {raceName, raceSource, name, overwrite, ...sub} = deepClone(subIn);
	const merged = {...race, _baseName: race.name, _baseSource: race.source, _subraceName: name || null};
	if (name) merged.name = getSubraceName(race.name, name);
	for (const [prop, merge] of MERGED_FIELDS) {
		if (!sub[prop]) continue;
		merged[prop] = merge(race, {...sub, overwrite}, prop);
		delete sub[prop];
	}
	return Object.fromEntries(Object.entries({...merged, ...sub}).filter(([, v]) => v != null));
}

/** Ability scores as the data writes them: the player gives each of the `weights` to another ability. */
export const weighted = weights => ({choose: {weighted: {from: [...ABILITIES], weights}}});

// --- Lineages ----------------------------------------------------------------------------------------

/** A lineage of the books before 2024 has its ability scores and its languages only in the text of the rules. */
function applyLegacyLineage (race) {
	const isLegacy = race.lineage && race.lineage !== true && (race.edition === "classic" || race.edition == null);
	if (!isLegacy) return race;
	const r = deepClone(race);
	if (r.lineage === "VRGR") r.ability = r.ability || [weighted([2, 1]), weighted([1, 1, 1])];
	else if (r.lineage === "UA1") r.ability = r.ability || [weighted([2, 1])];
	if (!r.languageProficiencies) r.languageProficiencies = [{common: true, anyStandard: 1}];
	return r;
}

/**
 * The versions of a subspecies, from its merged entry. Some name only their own part ("Coast Folk; Swimmer"): they get the
 * name of the species too, like every subspecies.
 */
function subraceVersions (merged, warnings) {
	return expandVersions(merged, warnings).map(({overwrite: _, ...version}) => {
		const isComplete = lc(version.name).startsWith(lc(merged._baseName));
		return {...version, name: isComplete ? version.name : getSubraceName(merged._baseName, version.name), _isOfSubrace: true};
	});
}

/**
 * {race, subrace}. `race` has each species, and behind it its versions and the ones of its subspecies. `subrace` has each
 * subspecies merged with its species. `markLike(child, parent)` keeps the mark of a homebrew file (homebrew-entries.js).
 */
export function buildSpecies (races, subraces, {markLike, warnings}) {
	const listed = new Map(); // key of a species -> its subspecies
	for (const sr of subraces) {
		const race = nameSource({name: sr.raceName, source: sr.raceSource});
		listed.set(race, [...(listed.get(race) || []), sr]);
	}
	const lists = {race: [], subrace: []};
	for (const race of races.map(applyLegacyLineage)) {
		const _baseKey = nameSource(race);
		const subs = [...(listed.get(_baseKey) || []), ...(race.subraces || []).map(sr => markLike(sr, race))];
		const {subraces: _omit, ...base} = race;
		const merged = subs.map(sr => mergeSubrace(base, {...sr, source: sr.source || race.source}));
		for (const {_versions, ...sr} of merged) lists.subrace.push(strip({...sr, _baseKey}));
		lists.race.push(strip(subs.length ? {...base, _hasSubraces: true} : base));
		for (const version of expandVersions(race, warnings)) {
			const {subraces: _none, ...v} = markLike(version, race);
			lists.race.push(strip({...v, _baseKey}));
		}
		for (const version of merged.flatMap(sr => subraceVersions(sr, warnings))) lists.race.push(strip({...version, _baseKey}));
	}
	return lists;
}

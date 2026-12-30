// The rule behind a Decision: the feature or the feat that asks for it. The builder shows its text beside the Decision.
import {lc, slug} from "../util.js";
import {getClassFeature} from "./data-index.js";

const SPELL_FEATURES = ["spellcasting", "pact-magic"];

/** A name for the comparison. The Pool "Arcane Shots" belongs to the feature "Arcane Shot". */
const nameKey = name => slug(name).replace(/s$/, "");

/** The features of the class table at the level of the origin: [{feat, gainsSubclass}], also those that the player did not take. */
function tableRows ({classKey, level}, idx) {
	const refs = idx.classes.get(lc(classKey))?.classFeatures || [];
	const rows = refs.map(ref => ({feat: getClassFeature(idx, ref?.classFeature ?? ref), gainsSubclass: Boolean(ref?.gainSubclassFeature)}));
	return rows.filter(({feat}) => feat?.level === level);
}

/** The feature that a name in the Decision tells: in its origin, in its id or in its label. */
function namedRule ({id, origin = {}, params, help, limit}, features) {
	const inId = /:gain:([^:]+)/.exec(id)?.[1];
	const name = origin.feature ?? help?.name ?? inId ?? (limit != null ? params?.name : null);
	if (!name) return null;
	const same = features.filter(f => !f.feat && nameKey(f.name) === nameKey(name));
	// Several levels and classes can give a feature with one name.
	return same.find(f => origin.charLevel != null && f.origin?.charLevel === origin.charLevel)
		?? same.find(f => origin.classKey && f.origin?.classKey === origin.classKey) ?? same[0] ?? null;
}

/** The feature behind a Pool or a spell of a class, which has no origin of its own. */
function rulesOfPool ({id}, features) {
	const [kind, key] = id.split(":");
	if (kind === "mastery") return features.find(f => nameKey(f.name) === "weapon-mastery");
	if (kind === "expertise") return features.find(f => nameKey(f.name) === "expertise");
	if (kind !== "spells") return null;
	return features.find(f => f.origin?.classKey === key && SPELL_FEATURES.includes(slug(f.name)));
}

/**
 * {name, entries} of the rule behind a Choice or a Pool, or null if the data has no text for it. `result` is the result
 * of `evaluate`.
 */
export function ruleOf (decision, result, idx) {
	const {id, origin = {}} = decision;
	const {features} = result;
	let found;
	if (id.startsWith("subclass:")) found = tableRows(origin, idx).find(row => row.gainsSubclass)?.feat;
	else if (decision.help?.optional) found = tableRows(origin, idx).map(row => row.feat).find(feat => feat.name === decision.help.name);
	else if (origin.type === "feat") found = features.find(f => f.feat && f.name === origin.name);
	else if (origin.type === "optionalfeature") found = features.find(f => f.optionalfeature && f.name === origin.name);
	else found = namedRule(decision, features) ?? rulesOfPool(decision, features);
	return found?.entries?.length ? {name: found.name, entries: found.entries} : null;
}

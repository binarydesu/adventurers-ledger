// The words for a proficiency grant of the data, for the options of an either-or grant.
import {displayName} from "../util.js";
import {describeWeaponFilter, readWeaponFilter} from "./weapon-proficiency.js";

/** The keys of the "any ..." options and their words (singular, plural). A Map, because the keys come from the data. */
const ANY_WORDS = new Map([
	["anyArtisansTool", ["artisan's tool", "artisan's tools"]],
	["anyMusicalInstrument", ["musical instrument", "musical instruments"]],
	["anyGamingSet", ["gaming set", "gaming sets"]],
	["anyStandard", ["standard language", "standard languages"]],
	["anyExotic", ["exotic language", "exotic languages"]],
	["anyRare", ["rare language", "rare languages"]],
	["anyLanguage", ["language", "languages"]],
	["anyProficientSkill", ["skill that you are proficient in", "skills that you are proficient in"]],
]);

/** The words of the key "any", which means what its field is about. */
const FIELD_WORDS = new Map([
	["skill", ["skill", "skills"]],
	["tool", ["tool", "tools"]],
	["language", ["language", "languages"]],
	["feat", ["feat", "feats"]],
]);

function anyWords (key, field) {
	return key === "any" ? FIELD_WORDS.get(field) || FIELD_WORDS.get("skill") : ANY_WORDS.get(key);
}

/** "anyVehicleKind" -> "vehicle kind": a key that the app does not know. */
function wordsFromKey (key) {
	const one = key.replace(/^any/, "").replace(/([A-Z])/g, " $1").trim().toLowerCase();
	return [one, `${one}s`];
}

/** A short fact such as "2 skills of your choice", for the key "any..." of a proficiency or feat field. */
export function anyOfYourChoice (key, value, field) {
	const count = Number(value) || 1;
	const [one, many] = anyWords(key, field) || wordsFromKey(key);
	return `${count} ${count === 1 ? one : many} of your choice`;
}

function anyInWords ([one, many], value) {
	const count = Number(value) || 1;
	return count === 1 ? `one ${one}` : `${count} ${many}`;
}

function choiceInWords ({from, count}) {
	const names = (Array.isArray(from) ? from : []).map(x => displayName(String(x)));
	const n = Number(count) || 1;
	return names.length ? `${n} of: ${names.join(", ")}` : `${n} of your choice`;
}

/** A short text for one option of an either-or proficiency grant, such as {anyArtisansTool: 1}. `field`: see FIELD_WORDS. */
export function describeProfObject (grant, field) {
	return Object.entries(grant && typeof grant === "object" ? grant : {}).map(([key, value]) => {
		const words = anyWords(key, field);
		if (words) return anyInWords(words, value);
		if (key === "other" && field === "language") return "another language";
		if (key === "choose" && value && typeof value === "object") return choiceInWords(value);
		if (key === "all" && value?.fromFilter) return describeWeaponFilter(readWeaponFilter(value.fromFilter));
		return displayName(key);
	}).join(", ");
}

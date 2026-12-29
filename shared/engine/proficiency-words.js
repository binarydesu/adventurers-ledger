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
	["any", ["skill", "skills"]],
	["anyProficientSkill", ["skill that you are proficient in", "skills that you are proficient in"]],
]);

function anyInWords ([one, many], value) {
	const count = Number(value) || 1;
	return count === 1 ? `one ${one}` : `${count} ${many}`;
}

function choiceInWords ({from, count}) {
	const names = (Array.isArray(from) ? from : []).map(x => displayName(String(x)));
	const n = Number(count) || 1;
	return names.length ? `${n} of: ${names.join(", ")}` : `${n} of your choice`;
}

/** A short text for one option of an either-or proficiency grant, such as {anyArtisansTool: 1}. */
export function describeProfObject (grant) {
	return Object.entries(grant && typeof grant === "object" ? grant : {}).map(([key, value]) => {
		const words = ANY_WORDS.get(key);
		if (words) return anyInWords(words, value);
		if (key === "choose" && value && typeof value === "object") return choiceInWords(value);
		if (key === "all" && value?.fromFilter) return describeWeaponFilter(readWeaponFilter(value.fromFilter));
		return displayName(key);
	}).join(", ");
}

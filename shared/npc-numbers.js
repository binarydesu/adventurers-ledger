// Numbers in the free texts of an NPC. The app changes its own values, but it does not know what a number in a text is
// for. So a dialog that changes values lists these texts for the DM.
import {NPC_LISTS} from "./npc.js";
import {entriesToText} from "./npc-text.js";

/** Distances and times do not depend on the level or the challenge rating. */
const FIXED = /\b\d+(?:[-\s]+(?:to|or)[-\s]+\d+)?[-\s]*(?:foot|feet|ft|miles?|rounds?|turns?|minutes?|hours?|days?)\b\.?/gi;

/** The free texts of an NPC with a number: [{name, text}]. The fields of an attack are not a free text, but its "Extra" is. */
export function textsWithNumbers (npc) {
	return Object.keys(NPC_LISTS).flatMap(key => npc[key]).map(x => ({name: x.name, text: entriesToText(x.attack ? x.attack.extra : x.entries).text.replace(/[[\]]|^[\s,;:.]+/g, "")}))
		.filter(({text}) => /\d/.test(text.replace(FIXED, "")));
}

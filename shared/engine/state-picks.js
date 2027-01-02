// What the player picks for a state, such as one damage type of a list.
import {MAX_DEPTH} from "./feature-text.js";
import {DAMAGE_TYPES, SKILLS, displayName, lc, slug, stripTags} from "../util.js";

/** What a player can pick: "resistance to one of the following damage types of your choice: acid, cold, or fire" */
const ALL_TYPES = "(?:one|a) (?:damage type|type of damage)(?: of your choice)?";
const TYPES = "([a-z]+(?:, [a-z]+)*,? (?:or|and) [a-z]+)";
const PICKS = [
	new RegExp(`^you (?:have|gain) resistance to (one|two) of the following (?:damage types|types of damage)(?: of your choice)?: ${TYPES}(?: damage)?$`, "i"),
	new RegExp(`^you (?:have|gain) resistance to (?:either |your choice of )?${TYPES} damage \\((?:your choice|choose (?:one )?)[^)]{0,60}\\)$`, "i"),
	new RegExp(`^you (?:have|gain) resistance to your choice of ${TYPES}(?: damage)?$`, "i"),
	new RegExp(`^you (?:have|gain) resistance to ${ALL_TYPES}: ${TYPES}(?: damage)?$`, "i"),
	new RegExp(`^you (?:have|gain) resistance to ${ALL_TYPES}(?:,? other than ([a-z]+))?$`, "i"),
];
/**
 * "You gain resistance to the damage type chosen for the drake's Draconic Essence", "you become immune to the damage type
 * associated with your Chromatic Ancestry": another feature names the types.
 */
const CHOSEN_FOR = new RegExp("^you (?:(?:have|gain) (resistance|immunity)|(?:are|become) (immune)) to the (?:damage type|type of damage)"
	+ " (?:chosen for|associated with|determined by) ([^,.]{3,60})$", "i");
/** [words, types]. The first one that fits counts. */
const TYPES_OF_DRAGONS = [
	[/\bgem\b/i, ["force", "necrotic", "psychic", "radiant", "thunder"]],
	[/\b(?:draconic|dragon|drake|chromatic|metallic)/i, ["acid", "cold", "fire", "lightning", "poison"]],
];
const CHOOSES = [
	new RegExp("\\bchoose (?:one of (?:the following|these|those) (?:damage types|types of damage)"
		+ "|(?:one|a) (?:damage type|type of damage)(?: (?:from|among|of) the following(?: list)?)?"
		+ `|one of the following)(?: \\([^)]*\\))?: ${TYPES}`, "i"),
	/\bchoose (?:one|a) (?:damage type|type of damage)(?:,? other than ([a-z]+)\b)?(?! (?:from|among|of) |:)/i,
];
/** "you can choose one skill or tool proficiency that you lack and gain it", "you choose one skill or tool. For 10 minutes, ..." */
const LACKS_SKILL = /^you can choose one skill(?: or tool)? proficiency that you lack and gain it\b/i;
const HAS_SKILL = /^you (?:have|gain) proficiency (?:in|with) (?:the|that) chosen (?:skill|skill or tool)$/i;
/** "resistance to a damage type associated with your land choice, as shown in the table" */
const IN_TABLE = /\bresistance to (?:a|one) (?:damage type|type of damage)\b.*\b(?:shown|detailed|listed|table)\b/i;
const SKILL_PICK = /^you (?:have|gain) (?:proficiency (?:in|with) one skill(?: or tool)?|one skill(?: or tool)? proficiency)(?: of your choice)?(?: that you (?:lack|don't have))?$/i;
const HAS_CHOSEN = /^you (?:have|gain) resistance to (?:that|the chosen) (?:damage type|type of damage|type|damage)(?: until you choose [^.]*)?$/i;

/** The damage types in a list, or null when a word is none. */
function typesIn (text) {
	const types = lc(text).split(/,? (?:or|and) |, /);
	return types.every(type => DAMAGE_TYPES.includes(type)) ? types : null;
}

function typesOf (match) {
	const words = match.slice(1).filter(Boolean);
	const list = words.find(word => /[, ]/.test(word));
	if (list) return typesIn(list);
	const except = words.map(lc).filter(word => word !== "one");
	return DAMAGE_TYPES.filter(type => !except.includes(type));
}

/** Each pair of a list, for "two of the following". */
const pairs = list => list.flatMap((a, i) => list.slice(i + 1).map(b => [a, b]));

const typeOptions = (groups, field = "resist") => groups.map(types => ({
	value: slug(types.join(" ")), label: types.map(displayName).join(", "), values: {[field]: types},
}));

/** The options of the table that the text names, with a damage type in each row: "Arid" gives "Fire". */
export function tableOptions (text, entries) {
	if (!IN_TABLE.test(text)) return [];
	const table = findTable(entries);
	return (table?.rows || []).flatMap(row => {
		const cells = (Array.isArray(row) ? row : []).map(cell => (typeof cell === "string" ? stripTags(cell).trim() : ""));
		const type = cells.map(lc).find(cell => DAMAGE_TYPES.includes(cell));
		return type && slug(cells[0]) ? [{value: slug(cells[0]).slice(0, 60), label: `${cells[0]} (${displayName(type)})`, values: {resist: [type]}}] : [];
	});
}

function findTable (node, depth = 0) {
	if (!node || typeof node !== "object" || depth > MAX_DEPTH) return null;
	if (node.type === "table") return node;
	return (Array.isArray(node) ? node : [node.entries].flat()).map(child => findTable(child, depth + 1)).find(Boolean) || null;
}

const skillOptions = () => Object.keys(SKILLS).map(skill => ({value: slug(skill), label: displayName(skill), values: {skills: [skill]}}));

/** The options of a sentence that lets the player pick damage types or a skill, or null. */
export function pickedValues (text) {
	if (SKILL_PICK.test(text) || HAS_SKILL.test(text) || LACKS_SKILL.test(text)) return skillOptions();
	const [, kind, immune, chosenFor] = CHOSEN_FOR.exec(text) || [];
	if (chosenFor) {
		const types = TYPES_OF_DRAGONS.find(([words]) => words.test(chosenFor))?.[1] || DAMAGE_TYPES;
		return typeOptions(types.map(type => [type]), immune || lc(kind) === "immunity" ? "immune" : "resist");
	}
	const match = PICKS.map(form => form.exec(text)).find(Boolean);
	const types = match && typesOf(match);
	if (!types) return null;
	return typeOptions(lc(match[1]) === "two" ? pairs(types) : types.map(type => [type]));
}

/** The damage types of which a sentence lets the player choose one, as options, or null. A later sentence gives the resistance. */
export function typesToChoose (line) {
	const chooses = CHOOSES.map(form => form.exec(line)).find(Boolean);
	const types = chooses && typesOf(chooses);
	return types ? typeOptions(types.map(type => [type])) : null;
}

/** Whether the text gives the resistance to the type that the player chose in a sentence before it. */
export const givesChosenType = text => HAS_CHOSEN.test(text);

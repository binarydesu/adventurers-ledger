// Tools: the ability of a check with one, and the ones that the text of a feature names.
import {ABILITY, abilityOf} from "./ability-words.js";
import {plainTexts} from "./feature-text.js";
import {itemTypeCode} from "./items.js";
import {lc, stripTags} from "../util.js";

/** The types of the items that are tools, and the usual ability of each type. */
const TOOL_TYPES = new Map([["AT", "int"], ["T", "int"], ["GS", "wis"], ["INS", "cha"]]);
/** For a proficiency that is no item, or whose item has no ability in the data. */
const USUAL = new Map([
	["thieves' tools", "dex"], ["vehicles (land)", "dex"], ["vehicles (water)", "dex"], ["land vehicles", "dex"], ["water vehicles", "dex"],
	["musical instrument", "cha"], ["gaming set", "wis"], ["disguise kit", "cha"], ["herbalism kit", "int"], ["navigator's tools", "wis"],
]);
const ONLY_ABILITY = new RegExp(`^(${ABILITY})\\b`, "i");

/** An item that is only a tool. A magic item with such a type has its own rules. */
export const isTool = item => TOOL_TYPES.has(itemTypeCode(item)) && ["none", undefined].includes(item.rarity);

/** The ability that the item names: {name: "Ability:", entries: ["Intelligence"]}. The 2024 rules have it for each tool. */
function namedAbility (node, depth = 0) {
	if (!node || typeof node !== "object" || depth > 5) return null;
	if (Array.isArray(node)) return node.map(one => namedAbility(one, depth + 1)).find(Boolean) || null;
	if (/^ability:?$/i.test(String(node.name || ""))) {
		const [, word] = ONLY_ABILITY.exec(stripTags(String([node.entries ?? node.entry].flat()[0] ?? ""))) || [];
		if (word) return abilityOf(word);
	}
	return namedAbility(node.entries ?? node.items, depth + 1);
}

const cache = new WeakMap();
/** name in lower case -> ability, from all tools of the data. */
function abilitiesOfTools (idx) {
	if (!cache.has(idx)) {
		const found = new Map();
		for (const item of idx.items?.values() || []) {
			const code = itemTypeCode(item);
			if (!TOOL_TYPES.has(code)) continue;
			const name = lc(item.name);
			const own = namedAbility(item.entries);
			if (own || !found.has(name)) found.set(name, own || USUAL.get(name) || TOOL_TYPES.get(code));
		}
		cache.set(idx, found);
	}
	return cache.get(idx);
}

/** The usual ability of a check with a tool. In the 2014 rules, the DM names it for each check. */
export const toolAbility = (idx, name) => abilitiesOfTools(idx).get(name) || USUAL.get(name) || "int";

const TOOL_WORDS = /\bthieves' tools\b/i;
/** The tools that a feature offers for Expertise beside the skills, such as the one of the 2014 rogue. */
export const toolsForExpertise = entries => (plainTexts(entries).some(text => TOOL_WORDS.test(text) && /\bproficienc/i.test(text)) ? ["thieves' tools"] : []);

// The rule of each mastery property: its values for one attack, how long it lasts, and whether the party plays with
// masteries. The values come from the text of the data, so a property of homebrew has them too. A text that is not clear
// gives no values, and the sheet then shows the rule only.
import {ABILITY, abilityOf} from "./ability-words.js";
import {fitsRuleset} from "./rules-version.js";
import {makeSourceFilter} from "./sources.js";
import {lc, parseUid, stripTags} from "../util.js";
import {ruleFor} from "./rule-differences.js";

const BOOK = "XPHB";
const BASE_DC = 8;
/** The text of a mastery is a few sentences. A longer one gives no values. */
const MAX_TEXT = 1000;

/** The words for the modifier of an attack roll: "the ability modifier you used to make the attack roll". */
const MODIFIER = "(?:the|your) ability modifier (?:that )?(?:you )?used (?:to make|for) the attack(?: roll)?";
const MISS_DAMAGE = new RegExp(`\\bmiss(?:es)?\\b[^.]*\\bdamage\\b[^.]*\\bequal to ${MODIFIER}(?:\\.|$)`, "i");
const SAVE = new RegExp(`\\b(${ABILITY}) saving throw \\(DC 8 (?:plus|\\+) ([^)]*)\\)`, "i");
const DC_PARTS = [new RegExp(`^${MODIFIER}$`, "i"), /^your proficiency bonus$/i];
const NEXT_TURN = /\b(?:before|until) the (start|end) of your next turn\b/i;

/** Whether the DM switched the masteries off for the party. Only the 2024 rules have masteries. */
export const areMasteriesOff = (ruleset, variants) => ruleFor(ruleset, "hasWeaponMasteries") && variants?.mastery === "off";

/** A mastery property of a weapon: {key, name, entity}. `uid` is for example "Sap|XPHB". `entity` is null when the data lacks it. */
export function masteryOf (idx, uid) {
	const text = String(uid?.uid ?? uid);
	const {key} = parseUid(text, BOOK);
	const entity = idx.itemMasteries.get(key) || null;
	return {key, name: entity?.name || text.split("|")[0], entity};
}

/** The plain texts of an entry, or "" when they are too long. Homebrew can have any value there. */
function textOf (entity) {
	const entries = Array.isArray(entity?.entries) ? entity.entries : [];
	const text = entries.filter(e => typeof e === "string").map(stripTags).join(" ");
	return text.length > MAX_TEXT ? "" : text;
}

/** The ability of a saving throw against "DC 8 plus the ability modifier of the attack and your Proficiency Bonus", or null. */
function saveAbility (text) {
	const [, name, sum] = SAVE.exec(text) || [];
	if (!sum) return null;
	const parts = sum.split(/ and | plus | \+ /).map(part => part.trim());
	const isUsual = parts.length === 2 && DC_PARTS.every(pattern => parts.some(part => pattern.test(part)));
	return isUsual ? abilityOf(name) : null;
}

/**
 * The mastery properties of a weapon for one attack: [{key, name, missDamage?, save?}]. `abilityMod` is the modifier of the
 * attack roll. `save` is {ability, dc}.
 */
export function masteryRules (idx, weapon, {abilityMod, pb}) {
	return (weapon.mastery || []).map(uid => {
		const {key, name, entity} = masteryOf(idx, uid);
		const text = textOf(entity);
		const ability = saveAbility(text);
		return {
			key,
			name,
			...(MISS_DAMAGE.test(text) ? {missDamage: Math.max(0, abilityMod)} : {}),
			...(ability ? {save: {ability, dc: BASE_DC + abilityMod + pb}} : {}),
		};
	});
}

/** When a mastery ends: at the "start" or the "end" of the next turn of the attacker. Null when it does not last. */
export const masteryEnd = entity => lc(NEXT_TURN.exec(textOf(entity))?.[1]) || null;

/** The masteries of the core book that are bad for the figure with the mark. The app does not judge the others. */
const HARMFUL = new Set(["vex", "sap", "slow"]);

/** Whether a mark is "bad" for the figure, or "neutral" when the app does not know the mastery. */
export const masteryTone = key => (HARMFUL.has(key.split("|")[0]) ? "bad" : "neutral");

/**
 * The masteries that last until the next turn of the attacker, by name: [{key, name, until, entity}]. The table can mark
 * a figure with them. `policy` has the allowed sources and the variants of the party. The core book always counts.
 */
export function lastingMasteries (idx, {ruleset, policy}) {
	if (!ruleFor(ruleset, "hasWeaponMasteries") || areMasteriesOff(ruleset, policy?.variants)) return [];
	const allowed = makeSourceFilter(policy);
	const isOffered = m => (m.source === BOOK || allowed(m.source)) && fitsRuleset(m, ruleset);
	return [...idx.itemMasteries]
		.filter(([, entity]) => isOffered(entity) && masteryEnd(entity))
		.map(([key, entity]) => ({key, name: entity.name, until: masteryEnd(entity), entity}))
		.sort((a, b) => a.name.localeCompare(b.name));
}

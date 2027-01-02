// Casting a spell from the sheet: what a cast can spend, the dice of a spell at a slot level, and the change of
// the play state. The results hold ids and numbers. The client turns them into text. The data is untrusted,
// so every field is checked.
import {DAMAGE_TYPES, stripTags} from "../util.js";
import {parseDice} from "../dice.js";
import {setConcentration} from "./concentration.js";
import {countersNamed, spendUses, usesLeft} from "./counters.js";
import {canMakeSlot, makeSlot, pointCost, spentPoints} from "./spell-points.js";
import {spellAmounts} from "./spell-amounts.js";
import {cantripGrowth, growthInText} from "./spell-growth.js";
import {sentences} from "./feature-text.js";
import {hitDiceRolls} from "./spell-hit-dice.js";
import {ruleFor} from "./rule-differences.js";

// -------------------------------------------------------------------------------------------------
// What a cast can spend

/** Usage notes that a character pays with the uses of a resource of the sheet. */
const LIMITED = new Set(["longRest", "shortRest", "per"]);
/** Usage notes of a granted spell that the character can also cast with its spell slots. */
const WITH_SLOTS = new Set(["always", "known", "slots", "spellPoints"]);
/** Usage notes that cost nothing. */
const FREE = new Set(["will", "innate"]);

/** Whether a row of the Spells tab can be cast as a ritual. `block` is the box of a class, or null. */
export function canRitual (spell, row, {ruleset, block}) {
	if (!spell?.meta?.ritual || !spell.level) return false;
	const usage = row.usage || [];
	if (usage.some(u => u.id === "ritual")) return true;
	if (row.from?.type === "item") return false;
	if (!ruleFor(ruleset, "ritualsNeedFeature")) return true;
	// The Ritual Casting of a class is only for the spells of that class.
	return Boolean(block?.ritual) && (!row.from || ["class", "subclass"].includes(row.from.type));
}

const left = (max, used) => Math.max(0, max - Math.max(0, used || 0));

/**
 * What a row costs besides spell slots: `costs` are {resource, count} with a resource of the sheet. `isUnknown` says that
 * the row has a limit that the sheet does not count.
 */
function costsOf ({usage = [], charges = [], freeUses = [], from}, resources) {
	const byId = ({id, count}) => ({resource: resources.find(r => r.id === id), count});
	const costs = [...charges, ...freeUses].map(byId);
	const isItem = from?.type === "item";
	// The beads of a necklace that casts a spell a number of times: the counter of what the item holds.
	const stock = isItem && resources.find(({recharge, origin}) => recharge === "none" && origin?.type === "item" && origin.name === from.name);
	let isUnknown = false;
	for (const {id, resource, count} of usage) {
		if (id === "uses" && stock) costs.push({resource: stock, count: 1});
		else if (isItem && (id === "charge" || id === "charges")) isUnknown ||= !charges.length;
		else if (LIMITED.has(id)) isUnknown ||= !freeUses.length;
		else if (id === "resource") costs.push({resource: countersNamed(resources, resource, {part: true})[0], count: count || 1});
		else if (isItem && !FREE.has(id) && id !== "ritual") isUnknown = true;
	}
	return {costs: costs.filter(c => c.resource), isUnknown: isUnknown || costs.some(c => !c.resource)};
}

/** The slots that are free for a spell of this level, and with the variant "spell points" the slots that points can make. */
function slotChoices (spell, {slots = [], pact, points}, state) {
	const out = [];
	const pactLeft = pact && pact.level >= spell.level ? left(pact.count, state.pactUsed) : 0;
	if (pactLeft) out.push({id: "pact", kind: "pact", level: pact.level, left: pactLeft, max: pact.count});
	if (points) {
		const pool = {left: spentPoints(state, slots).left, max: points.max};
		for (let level = Math.max(1, spell.level); level <= points.level; ++level) {
			if (canMakeSlot(state, slots, level)) out.push({id: `points:${level}`, kind: "points", level, count: pointCost(level), ...pool});
		}
	} else {
		slots.forEach((max, i) => {
			const [level, free] = [i + 1, left(max, state.slotsUsed?.[i])];
			if (level >= spell.level && free) out.push({id: `slot:${level}`, kind: "slot", level, left: free, max});
		});
	}
	// The lowest level first. At the same level the pact slot comes first: a short rest gives it back.
	return out.sort((a, b) => a.level - b.level || (a.kind === "pact" ? -1 : 1));
}

/**
 * The ways to cast the spell of a row. `kind` is "slot", "points" (a slot that spell points make), "pact", "use" (a
 * resource of the sheet), "free", "ritual" or "dice" (no cost, for a use that Ledger does not know). A slot or use that
 * is spent is not listed.
 * `slotsFit` tells whether this spell can use spell slots at all, so that the client can say when none is free.
 * `spent` is the name of a use that has too few left for this cast, or null.
 */
export function castChoices ({spell, row, sheet, state, ruleset, block = null}) {
	if (!spell) return {choices: [], slotsFit: false, spent: null};
	const usage = row.usage || [];
	const charges = row.charges || [];
	// A cantrip costs nothing, except one that an item gives for charges.
	if (!spell.level && !charges.length) return {choices: [{id: "free", kind: "free", level: 0}], slotsFit: false, spent: null};
	const level = row.castLevel || spell.level;
	const choices = [];
	let spent = null;
	const {costs, isUnknown} = costsOf(row, sheet.resources.filter(r => !r.unlimited));
	for (const {resource, count} of costs) {
		const {id, name, max} = resource;
		const free = usesLeft(state, resource);
		if (free >= count) choices.push({id: `use:${id}`, kind: "use", level, resourceId: id, name, count, left: free, max});
		// The charges of each item that gives the spell. Equal items share a row, so no single one of them is "spent".
		else spent = charges.length > 1 && charges.some(c => c.id === id) ? row.from.name : name;
	}
	if (usage.some(u => FREE.has(u.id))) choices.push({id: "free", kind: "free", level});

	const slotsFit = !row.from || usage.some(u => WITH_SLOTS.has(u.id));
	if (slotsFit) choices.push(...slotChoices(spell, sheet.spellcasting, state));
	if (canRitual(spell, row, {ruleset, block})) choices.push({id: "ritual", kind: "ritual", level: spell.level});
	// The dice alone stay possible where nothing can pay for the cast.
	if (isUnknown || slotsFit || !choices.length) choices.push({id: "dice", kind: "dice", level});
	return {choices, slotsFit, spent};
}

/** The choice that a dialog selects first. It never selects "dice only" or a ritual that takes ten minutes longer. */
export function defaultChoice (choices) {
	return choices.find(c => c.kind !== "dice" && c.kind !== "ritual") || null;
}

/**
 * Spend what a cast costs, and start the concentration. "dice only" is no cast and changes nothing. Spell points need the
 * `slots` of the sheet.
 */
export function applyCast (s, choice, {key, concentration, slots}) {
	if (!choice || choice.kind === "dice") return;
	if (choice.kind === "slot") s.slotsUsed[choice.level - 1] = (s.slotsUsed[choice.level - 1] || 0) + 1;
	if (choice.kind === "points") makeSlot(s, slots, choice.level);
	if (choice.kind === "pact") s.pactUsed = (s.pactUsed || 0) + 1;
	if (choice.kind === "use") spendUses(s, {id: choice.resourceId, max: choice.max}, choice.count);
	if (concentration) setConcentration(s, key);
}

// -------------------------------------------------------------------------------------------------
// The dice of a spell

const TYPE_AFTER = new RegExp(`^\\s*(?:extra\\s+|additional\\s+|points of\\s+)?(${DAMAGE_TYPES.join("|")})\\b`, "i");
/** Homebrew often writes {@dice 5d6} cold damage. */
const DAMAGE_AFTER = new RegExp(`^\\s*(?:extra\\s+|additional\\s+|points of\\s+)?(?:(?:${DAMAGE_TYPES.join("|")})\\s+)?damage\\b`, "i");
/** "takes necrotic damage from the maggot equal to 1d8" */
const DAMAGE_BEFORE = new RegExp(`\\b(?:takes?|taking|deals?|dealing)(?: (${DAMAGE_TYPES.join("|")}))? damage\\b[^.]{0,40}\\bequal to\\s*$`, "i");
const TEMPORARY_AFTER = /^\s*temporary hit points\b/i;
const PLUS_ABILITY = /^\s*(?:\+|plus)\s*your spellcasting ability modifier/i;
/** "The damage is reduced by 1d10" */
const REDUCED_BY = /\breduc\w*\b[^.]{0,60}\bby\s*$/i;
/** "an aegis with 3d8 hit points": what has them is not the character. */
const HIT_POINTS_AFTER = /^\s*hit points\b/i;
const AT_TURN = /^[^.]{0,60}\bat the (?:start|end) of\b/i;
/** "11-60 feet: 4d6": a line of a list with dice only. */
const IS_LINE = /^[^.:]{1,40}:\s*$/;
const MAX_ROLLS = 8;
/** "The damage increases by 1d8 if the target is a Celestial." */
const IS_GROWTH = /\bincreases? (?:by|to) (?:an? )?(?:extra |additional )?$/i;
const IS_EXTRA = /\b(?:extra|additional|bonus)\s*$/i;

/** Every text of the entries, in order. */
function strings (node, out = [], depth = 0) {
	if (typeof node === "string") out.push(node);
	else if (node && typeof node === "object" && depth < 8) for (const child of Object.values(node)) strings(child, out, depth + 1);
	return out;
}

/** A dice expression in one form without spaces, or null when the roller cannot read it. */
function cleanDice (text) {
	const expr = String(text ?? "").replace(/\s+/g, "").replace(/−/g, "-").toLowerCase();
	if (!/d/.test(expr)) return null;
	try {
		parseDice(expr);
		return expr;
	} catch {
		return null;
	}
}

/** `base` plus `times` times `more`: dice of one size join, and constants add up. */
export function addDice (base, more, times = 1) {
	const dice = new Map(); // faces -> count, in the order of their first use
	let constant = 0;
	const take = (expr, factor) => {
		for (const term of parseDice(expr)) {
			if (term.type === "const") constant += term.sign * term.value * factor;
			else dice.set(term.faces, (dice.get(term.faces) || 0) + term.sign * term.count * factor);
		}
	};
	take(base, 1);
	if (times > 0 && more) take(more, times);
	const parts = [...dice].filter(([, n]) => n > 0).map(([faces, n]) => `${n}d${faces}`);
	return parts.join("+") + (constant ? `${constant > 0 ? "+" : "-"}${Math.abs(constant)}` : "");
}

/** The levels of a scale tag: "3-9" or "2,4,6,8". null for another form. */
function scaleLevels (text) {
	const range = /^\s*(\d)\s*-\s*(\d)\s*$/.exec(text);
	if (range) return Array.from({length: Math.max(0, range[2] - range[1] + 1)}, (_, i) => Number(range[1]) + i);
	return /^\s*\d(\s*,\s*\d)*\s*$/.test(text) ? text.split(",").map(Number) : null;
}

const TWO_TAGS = /\{@scale(?:damage|dice) [^{}]*\} and \{@scale(?:damage|dice) [^{}]*\},? respectively\b/;
const ONE_OF_TWO = /\bor\b[^.]*\byour choice\b/i;

const facesOf = dice => /d(\d+)$/.exec(dice)?.[1];
/**
 * Whether a tag that names `dice` is for a roll. "The initial and ongoing damage increases by 1d10 and 1d6": homebrew can name the first roll in both
 * tags, and then the size of the dice says which roll grows.
 */
function growsBy ({expression, kind}, dice, more, rolls) {
	const isNamed = dice.includes(expression);
	const size = facesOf(more);
	const isOther = one => one.kind === "damage" && !dice.includes(one.expression) && facesOf(one.expression) === size;
	if (!size || dice.some(one => facesOf(one) === size) || !rolls.some(isOther)) return isNamed;
	return !isNamed && kind === "damage" && facesOf(expression) === size;
}

/** What the "higher levels" text says, first its words (spell-growth.js) and then its scale tags: {@scaledamage 8d6|3-9|1d6}. */
function scaleRules (spell) {
	// "increases by 1d10 and 1d6, respectively": only the tags say which roll gets which dice.
	const out = growthInText(strings(spell.entriesHigherLevel).filter(text => !TWO_TAGS.test(text)));
	for (const text of strings(spell.entriesHigherLevel)) {
		for (const m of text.matchAll(/\{@scale(?:damage|dice) ([^{}]*)\}/g)) {
			const [base, levels, more] = m[1].split("|");
			// "The Cold or Acid damage (your choice) increases by ...": only one of the damage types grows.
			const sentence = text.slice(text.lastIndexOf(". ", m.index) + 1, m.index);
			const added = cleanDice(String(more || "").replace(/,\s*$/, ""));
			const rule = {levels: scaleLevels(String(levels || "")), more: added, either: ONE_OF_TWO.test(sentence)};
			if (rule.levels && rule.more) {
				const dice = String(base || "").split(";").map(cleanDice);
				out.push({...rule, pick: rolls => rolls.filter(roll => growsBy(roll, dice, rule.more, rolls))});
			}
		}
	}
	return out;
}

/** What dice of the text are for. `tag` is their tag in the data, and `before` is the text in front of them. */
function rollKind (tag, before, after) {
	if (tag === "damage" || DAMAGE_AFTER.test(after) || DAMAGE_BEFORE.test(before)) return "damage";
	if (TEMPORARY_AFTER.test(after)) return "temporary";
	return /(?:regains?|restores?)\b[^.]*$/i.test(before) ? "heal" : "other";
}

/** The texts of the lists: "choose one of the following effects". */
function listTexts (node, out = new Set(), depth = 0) {
	if (!node || typeof node !== "object" || depth > 8) return out;
	if (node.type === "list") strings(node.items).forEach(text => out.add(text));
	for (const child of Object.values(node)) listTexts(child, out, depth + 1);
	return out;
}

/** Dice in a tag, any other tag, or dice that homebrew has as plain text. */
const DICE_IN_TEXT = /\{@(damage|dice) ([^{}|]+)(?:\|[^{}]*)?\}|\{@[^{}]*\}|(?<![\w{}+-])(\d{1,2}d\d{1,3})(?![\w{}+-])/g;

/** The dice that the text of a spell names, with what they are for. */
function textRolls (spell) {
	const out = [];
	const inList = listTexts(spell.entries);
	for (const text of strings(spell.entries)) {
		for (const m of text.matchAll(DICE_IN_TEXT)) {
			const expression = cleanDice(m[2] || m[3]);
			if (!expression) continue;
			const after = stripTags(text.slice(m.index + m[0].length, m.index + m[0].length + 90));
			const before = stripTags(text.slice(Math.max(0, m.index - 160), m.index));
			const kind = rollKind(m[1], before, after);
			if (m[3] && kind === "other") continue;
			const type = (TYPE_AFTER.exec(after) || DAMAGE_BEFORE.exec(before))?.[1]?.toLowerCase() || null;
			out.push({
				kind, expression, type, plusAbility: PLUS_ABILITY.test(after), isExtra: IS_EXTRA.test(before), isGrowth: IS_GROWTH.test(before),
				isReduction: REDUCED_BY.test(before), isPool: HIT_POINTS_AFTER.test(after), isLater: AT_TURN.test(after), isOption: inList.has(text),
				isLine: IS_LINE.test(before) && !after.trim(),
			});
		}
	}
	// "The target takes cold damage based on its distance", and a list has the dice.
	const isOnlyInList = Array.isArray(spell.damageInflict) && spell.damageInflict.length > 0 && !out.some(({kind}) => kind === "damage");
	return out.map(roll => (isOnlyInList && roll.isOption && roll.isLine ? {...roll, kind: "damage"} : roll));
}

/** The tables of a cantrip that only its text has. A roll of the text has the dice of the first level. */
function tablesInText (spell) {
	const growth = cantripGrowth(strings([spell.entries, spell.entriesHigherLevel]));
	if (!growth) return [];
	const {steps, second, pick, label} = growth;
	// "The attack deals extra fire damage when you reach level 5 (1d6)": there are no such dice before.
	if (label) return [{scaling: steps, label}];
	return pick(textRolls(spell)).map(({expression}, i) => ({scaling: {1: expression, ...(second && i ? second : steps)}}));
}

/** The dice of a cantrip for a character level, from the table of the data or from the text. [] when the spell has none. */
function cantripTables (spell, characterLevel) {
	const inData = [spell.scalingLevelDice].flat().filter(t => t && typeof t.scaling === "object" && t.scaling);
	const tables = inData.length ? inData : tablesInText(spell);
	return tables.map(table => {
		const steps = Object.keys(table.scaling).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
		const step = steps.filter(n => n <= Math.max(1, characterLevel)).pop();
		const expression = cleanDice(table.scaling[step]);
		return expression ? {first: cleanDice(table.scaling[steps[0]]), expression, label: String(table.label || "").slice(0, 80)} : null;
	}).filter(Boolean);
}

/** The rolls of a cantrip with the dice of its tables. The text lists the dice of its later levels too, so only the tables count. */
function rollsFromTables (rolls, tables) {
	const used = new Set();
	return tables.map(({first, expression, label}) => {
		const match = rolls.find(r => r.expression === first && !used.has(r));
		if (match) used.add(match);
		return {
			kind: match?.kind || (/damage/i.test(label) ? "damage" : "other"),
			expression,
			type: match?.type || null,
			plusAbility: Boolean(match?.plusAbility),
			label: tables.length > 1 ? label : null,
		};
	});
}

/** The rolls with the higher dice of a slot level: {rolls, either}. `either` says that only one of the damage types grows. */
function scaledRolls (spell, slotLevel) {
	let rolls = textRolls(spell);
	let either = false;
	for (const rule of scaleRules(spell)) {
		if (rule.becomes && !(rule.from <= slotLevel && slotLevel <= rule.until)) continue;
		const times = rule.becomes ? 1 : rule.levels.filter(l => l > spell.level && l <= slotLevel).length;
		const picked = new Set(rule.pick(rolls));
		const grows = r => picked.has(r) && !r.scaled;
		const isChoice = rule.either && times > 0 && new Set(rolls.filter(grows).map(r => r.type)).size > 1;
		const unchanged = isChoice ? rolls.filter(grows).map(r => ({...r, scaled: true})) : [];
		const higher = r => ({...r, expression: rule.becomes || addDice(r.expression, rule.more, times), scaled: true});
		rolls = [...rolls.map(r => (grows(r) ? higher(r) : r)), ...unchanged];
		either ||= isChoice;
	}
	return {rolls, either};
}

/** The rolls for the client: with the ability modifier, each one once, and never more than MAX_ROLLS. */
function shownRolls (rolls, abilityMod) {
	const hasAbility = Number.isInteger(abilityMod);
	const out = new Map();
	for (const {kind, expression: dice, type, label = null, plusAbility} of rolls) {
		const expression = plusAbility && hasAbility && abilityMod ? `${dice}${abilityMod > 0 ? "+" : "-"}${Math.abs(abilityMod)}` : dice;
		const id = `${kind}|${expression}|${type}|${label}`;
		if (!out.has(id)) out.set(id, {kind, expression, type, label: label || null, missingAbility: plusAbility && !hasAbility});
	}
	return [...out.values()].slice(0, MAX_ROLLS);
}

/** The amounts without dice, of the kinds that the dice of the spell do not have. */
function amountsOf (spell, cast, rolls) {
	const plain = node => strings(node).map(text => stripTags(text));
	const amounts = spellAmounts({texts: plain(spell.entries), higher: plain(spell.entriesHigherLevel), level: spell.level}, cast);
	return amounts.filter(({kind}) => !rolls.some(roll => roll.kind === kind));
}

/** The rolls of the character's own Hit Dice. */
function ownDice (spell, cast, abilityMod) {
	const lines = node => strings(node).flatMap(sentences);
	return shownRolls(hitDiceRolls({texts: lines(spell.entries), higher: lines(spell.entriesHigherLevel), level: spell.level}, cast), abilityMod);
}

/**
 * The rolls of a spell that is cast at `slotLevel` by a character of `characterLevel`. `higher` tells whether the
 * client shows the "higher levels" text: after a cast above the level of the spell, and for a cantrip whose dice
 * the data does not scale. `either` is true when only one of the damage types grows, and the player chooses which
 * one. The rolls then have each type with the higher dice, and after them each type with the base dice. A roll with
 * `isFixed` is a number such as "70", and nobody rolls for it. `hitDice` are the ones of the sheet, for a spell that rolls them.
 */
export function spellRolls (spell, {slotLevel = spell?.level || 0, characterLevel = 1, abilityMod = null, hitDice = null} = {}) {
	if (!spell) return {rolls: [], higher: false, either: false};
	const hasText = strings(spell.entriesHigherLevel).length > 0;
	const own = ownDice(spell, {slotLevel, characterLevel, hitDice}, abilityMod);
	if (!spell.level) {
		const tables = cantripTables(spell, characterLevel);
		const rolls = tables.length ? rollsFromTables(textRolls(spell), tables) : textRolls(spell);
		return {rolls: [...shownRolls(rolls, abilityMod), ...own], higher: hasText && !tables.length && !own.length, either: false};
	}
	const isHigher = slotLevel > spell.level;
	const {rolls, either} = isHigher ? scaledRolls(spell, slotLevel) : {rolls: textRolls(spell), either: false};
	const shown = [...shownRolls(rolls, abilityMod), ...own];
	return {rolls: [...shown, ...amountsOf(spell, {slotLevel, abilityMod}, shown)], higher: hasText && isHigher, either};
}

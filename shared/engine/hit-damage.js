// The extra damage that a feature deals under a condition, such as Divine Strike: "you can cause the attack to deal an
// extra 1d8 radiant damage". The player knows when it counts, so the sheet shows it as a roll beside the class dice.
// The module also reads the dice with a name of their own, such as the Superiority Dice, and how both of them grow.
import {allTexts, sentences} from "./feature-text.js";
import {amountIn} from "./text-numbers.js";
import {lc, slug, stripTags} from "../util.js";

const DAMAGE_TYPE = "(?:acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)";
const TYPES = `((?:${DAMAGE_TYPE}(?:, or |, | or )?)*)`;
const DICE = "(\\d{1,2}d\\d{1,3})";
/** Deeper entries have no text for the player. */
const MAX_DEPTH = 12;
const ORDINAL = "(?:st|nd|rd|th)";

/** "an extra 9 (2d8) radiant damage": a stat block and some items have the average in front of the dice. */
const AVERAGE = /(?<=\b(?:extra|additional|bonus|takes?|deals?|taking|dealing) )\d{1,3} \((\d{1,2}d\d{1,3}(?: ?\+ ?\d+)?)\)/g;
/** The sentences of a feature in small letters. The Dungeon Master's Guide of 2014 writes "his or her" for "your". */
export const linesOf = entries => allTexts(entries || []).flatMap(sentences).map(line => lc(line).replace(/\bhis or her\b/g, "your").replace(AVERAGE, "$1"));

// ---------- Growth ----------

/** "3d6 at 6th level", "1d6 when you reach ranger level 11" */
const AT_LEVEL = new RegExp(`${DICE} (?:at|when you reach) (?:([a-z]+) )?(?:level )?(\\d{1,2})${ORDINAL}?\\b`, "g");
/** "5th level (2d10)", "levels 11 (3d4) and 17 (4d4)" */
const IN_BRACKETS = new RegExp(`\\b(\\d{1,2})${ORDINAL}?(?: level)? \\(${DICE}\\)`, "g");
const MORE_SPEED = /\bthe speed bonus increases to (\d{1,2}) feet\b/;
/** "Swift improvement": "The speed bonus increases to 10 feet when you reach 6th level.": {of: "swift", feet: 10}, or null. */
export function moreSpeedFrom ({name, entries}) {
	const of = firstName(name || "");
	if (of === lc(name)) return null;
	const [, feet] = linesOf(entries).map(line => MORE_SPEED.exec(line)).find(Boolean) || [];
	return feet ? {of, feet: Number(feet)} : null;
}
/** "When you reach 14th level, the extra damage increases to 2d8" */
const FROM_LEVEL = new RegExp(`^(?:at|when (?:you reach|the [a-z]+ reaches)) (?:([a-z]+) )?(?:level )?(\\d{1,2})${ORDINAL}?\\b[^.]*\\bincreases to ${DICE}`);

/** The steps in a sentence about more damage: [{level, dice, isTotal}]. `isTotal`: the level of the character counts. */
function stepsIn (line) {
	if (!/\bdamage\b[^.]*\bincreases?\b|\bincreases?\b[^.]*\bdamage\b/.test(line)) return [];
	const isTotal = /\bcharacter levels?\b/.test(line);
	const start = FROM_LEVEL.exec(line);
	if (start) return [{level: Number(start[2]), dice: start[3], isTotal}];
	return [
		...[...line.matchAll(AT_LEVEL)].map(([, dice, , level]) => ({level: Number(level), dice, isTotal})),
		...[...line.matchAll(IN_BRACKETS)].map(([, level, dice]) => ({level: Number(level), dice, isTotal})),
	];
}

/** "The extra damage of your Divine Strike increases to 2d8." stands in another feature: {of, dice}, or null. */
const OF_ANOTHER = new RegExp("\\bdamage (?:and (?:the )?healing )?(?:of|you deal with|dealt by) (?:your |the )?([a-z' -]{3,40}?)(?: feature)? "
	+ `(?:(?:both )?increases? to|becomes) ${DICE}`);
export function growthOfAnother (line) {
	const [, of, dice] = OF_ANOTHER.exec(line) || [];
	return of ? {of, dice} : null;
}

/** "Divine Strike (14th Level)", "Hands of a Healer (d8)", "Mark improvement": a later part of the feature with the first words as its name. */
const LATER_PART = /^(.{3,60}?)(?: \((?:level \d{1,2}|\d{1,2}(?:st|nd|rd|th) level|\d*d\d{1,2})\)| improvements?)$/;
/** The name of the feature to which a feature belongs: its own one without the level. */
export const firstName = name => LATER_PART.exec(lc(name))?.[1] || lc(name);
/** "When you reach 14th level, the extra damage increases to 2d8." */
const BY_ITSELF = new RegExp(`\\b(?:extra|additional|bonus) (?:damage|healing|hit points)\\b[^.]*\\bincreases? to ${DICE}`);
/** The larger dice that a feature gives to others, in the form of `growthOfAnother`. */
export function growthFrom (name, line) {
	const first = firstName(name);
	const [, dice] = (first !== lc(name) && BY_ITSELF.exec(line)) || [];
	return [growthOfAnother(line), dice ? {of: first, dice} : null].filter(Boolean);
}

/** The names that another feature can call a feature by: its own and the ones of its parts, such as "Dreadful Strike". */
export function namesIn (node, depth = 0) {
	if (!node || typeof node !== "object" || depth > MAX_DEPTH) return [];
	const own = typeof node.name === "string" ? [lc(stripTags(node.name)).replace(/[.:]$/, "")] : [];
	return [...own, ...Object.values(node).flatMap(child => namesIn(child, depth + 1))];
}

// ---------- The damage in a sentence ----------

/** Somebody else deals the damage. */
const OTHER = "(?:drake|beast|companion|spirit|undead|thralls?|aberration|all(?:y|ies)|fiends?|servant|homunculus|mount|creature that has)\\b";
const OTHERS = new RegExp(`\\b${OTHER}`);
const BY_YOU = new RegExp("\\byou (?:can |also |may )*(?:deal|add|cause|gain)\\b|\\byou(?: can see)? hit\\b"
	+ `|\\byour (?:(?!${OTHER})[a-z']+ ){0,3}(?:attacks?|weapon)\\b`);
const BY_YOU_OR_ALLY = /\byou (?:or|and) (?:an ally|another|your allies)\b/;
/** "The bear's Bite attack deals an extra 1d8 damage" */
const OF_ANIMAL = /^the (?!(?:wielder|wearer|bearer|holder|owner|user|weapon|blade)'s)[a-z]+'s [a-z]+ attacks? deals? $/;
const isByYou = before => (!OTHERS.test(before) && !OF_ANIMAL.test(before)) || BY_YOU.test(before) || BY_YOU_OR_ALLY.test(before);
const PAID_MORE = /^[^.]{0,60}\b(?:for each|per (?!turn\b))/;

const EXTRA_DICE = new RegExp(`\\b(?:an )?(?:extra|additional) ${DICE} (?:points of |magical |as )?${TYPES} ?damage\\b`, "g");
/** "this magic weapon deals an extra 2 fire damage to any target it hits" */
const EXTRA_NUMBER = new RegExp(`\\b(?:an )?(?:extra|additional) (\\d{1,2}) (?:points of |magical )?${TYPES} ?damage\\b`, "g");
const EXTRA_AMOUNT = new RegExp(`\\b(?:extra|additional) ${TYPES} ?damage\\b[^.]*?\\bequal to (?:one of )?(?=[a-z0-9])`);
const DAMAGE_EQUALS = new RegExp(`\\b(?:the|this) extra ${TYPES} ?damage equals `);
/** Not "to the attack and damage rolls", where the ability of the attack changes, and not the rolls of a companion. */
const ADD_TO_DAMAGE = /\badd (?=(?:half |twice )?your\b(?:(?!\battack and damage\b|\battack rolls\b|\binstead\b|\bbeast's\b)[^.])*\bto (?:one|the|that|any|a)\b(?:(?!\battack and\b|\battack rolls\b|\bbeast's\b)[^.])*\bdamage rolls?\b(?! equal))/;
/** "Your Sneak Attack damage against that target increases by 3d6", "your Sneak Attack damage increases by 2d6 damage for the attack" */
const MORE_SNEAK = /\byour sneak attack damage (?:against [^.,]{3,40} )?increases by (\d{1,2}d\d{1,2})\b/;
/**
 * "gain a 1d8 bonus to the attack's damage roll", "gain a +5 bonus to the attack's damage roll". A number for all rolls,
 * such as "a +2 bonus to damage rolls with that weapon", belongs to the attacks.
 */
const BONUS_TO = /\bgain an? (?:(\+\d{1,2}) bonus to the attack's |(\d{1,2}d\d{1,2}) bonus to (?:the |your )?(?:attack's |weapon )?)damage rolls?\b/;
/** "gain a bonus to damage rolls equal to your charisma modifier" */
const BONUS_EQUAL = /\bgain a bonus to (?:the |your )?(?:attack's |weapon )?damage rolls?\b[^.]*? equal to (?!the\b)/;
/** "add 1d6 to one damage roll of the spell" */
const ADD_DICE = /\badd (\d{1,2}d\d{1,2}) to (?:one|the|that|any|a)\b[^.]*\bdamage rolls?\b/;
/**
 * "roll a number of d4s equal to your proficiency bonus, you deal extra necrotic damage",
 * "to determine the extra damage, roll a number of d6s equal to your rage damage bonus"
 */
const DICE_COUNT = "\\broll a number of d(\\d{1,2})s equal to ";
const NUMBER_OF_DICE = [new RegExp(`${DICE_COUNT}(?=.*\\bextra ${TYPES} ?damage\\b)`), new RegExp(`\\bextra damage, ${DICE_COUNT}()`)];
/** "an extra 1d8 force damage to the target, plus another 1d8 per level of the spell slot" */
const PER_SLOT = new RegExp(`\\bextra (\\d{1,2})(d\\d{1,2}) ${TYPES} ?damage\\b[^.]*, plus another (\\d{1,2})\\2 per level of the spell slot\\b`);
/** "a bonus to damage rolls against the target, the bonus equals", "extra necrotic damage to the target, the damage equals" */
const THEN_EQUALS = new RegExp(`\\b(?:bonus to (?:the |its |your )?damage rolls?|extra ${TYPES} ?damage)\\b[^.]*, the (?:bonus|damage) equals `);
const ROLLED = new RegExp(`\\brolls? (?:an? )?(\\d{0,2}d\\d{1,3})\\b[^.]*\\b(?:damage rolls?\\b[^.]*\\bnumber rolled|number rolled\\b[^.]*\\bdamage roll)`);

/** "Strike of the Giants" names six. */
const MAX_ROLLS = 6;
const isDice = value => value.includes("d");
const withCount = dice => (dice.startsWith("d") ? `1${dice}` : dice);
const typesOf = words => (words.match(new RegExp(DAMAGE_TYPE, "g")) || []);
/** The sum that starts at the end of a match, as {value, dice}. */
function sumBehind (match, line, about) {
	const amount = amountIn(line.slice(match.index + match[0].length), about);
	return amount && {value: amount, types: typesOf(match[1] || "")};
}

/** The dice that stand in a sentence as extra damage: [{value, types}]. */
function diceIn (line) {
	return [...line.matchAll(EXTRA_DICE), ...line.matchAll(EXTRA_NUMBER)].filter(({0: found, index}) => {
		const [before, behind] = [line.slice(0, index), line.slice(index + found.length)];
		return isByYou(before) && !PAID_MORE.test(behind) && !/\byou take\b/.test(before);
	}).map(([, value, types]) => ({value: isDice(value) ? value : `+${value}`, types: typesOf(types)}));
}

/** An amount that the sentence describes in words: {value: "1d8" or "+3", types}, or null. */
function amountOf (line, about) {
	const rolled = ROLLED.exec(line);
	if (rolled && isByYou(line.slice(0, rolled.index))) return {value: withCount(rolled[1]), types: []};
	const slots = PER_SLOT.exec(line);
	if (slots) return {value: `${Number(slots[1]) + Number(slots[4]) * about.slotLevel}${slots[2]}`, types: typesOf(slots[3]), isFixed: true};
	const many = NUMBER_OF_DICE.map(form => form.exec(line)).find(Boolean);
	const count = many && amountIn(line.slice(many.index + many[0].length), about);
	if (count) return {value: `${count.slice(1)}d${many[1]}`, types: typesOf(many[2]), isFixed: true};
	const bonus = [BONUS_TO, ADD_DICE, MORE_SNEAK].flatMap(form => (form.exec(line) || []).slice(1)).find(Boolean);
	if (bonus) return {value: bonus, types: []};
	for (const form of [EXTRA_AMOUNT, DAMAGE_EQUALS, THEN_EQUALS, BONUS_EQUAL, ADD_TO_DAMAGE]) {
		const match = form.exec(line);
		if (match && isByYou(line.slice(0, match.index))) return sumBehind(match, line, about);
	}
	return null;
}

const ONCE = /\bonce (?:per turn|on each of (?:your|the [a-z]+'s) turns|during each of your turns|each turn)\b|\bthe first (?:time each turn|creature you hit (?:with it )?(?:on )?each)|\bonly once per turn\b/;

// ---------- The features of a character ----------

/** The level that counts for a feature: the one of its class, or the one of the character. */
export const levelFor = ({owner, classKey}, isTotal) => (isTotal ? null : owner.classes.find(({key}) => key === classKey)?.level) ?? owner.level;

/** A sentence that says how large the damage of the sentence before it is. */
const CONTINUES = /^the (?:bonus|damage) equals |^you (?:gain|deal)\b[^.]*\bequal to the (?:number|total) rolled\b/;
const withNext = lines => lines.slice(1).flatMap((line, i) => (CONTINUES.test(line) ? [`${lines[i].replace(/[.!:]+$/, "")}, ${line}`] : []));

/** All different extra damage of a feature: [{value, types}]. */
function damageOf (lines, about) {
	const read = line => {
		const dice = diceIn(line);
		const amount = dice.length ? null : amountOf(line, about);
		return amount ? [amount] : dice;
	};
	const found = [...lines, ...withNext(lines)].flatMap(read);
	return [...new Map(found.map(one => [`${one.value} ${one.types.join()}`, one])).values()].slice(0, MAX_ROLLS);
}

/**
 * The extra damage of the features: [{id, name, rolls, isOnce}]. A roll is {value, dice, types}: `dice` tells whether `value`
 * is a roll such as "1d8" or a number such as "+3". `named` are the features of named-features.js, and `aboutOf(feature)`
 * gives what text-numbers.js needs, and the level of the pact slots as `slotLevel`. `isKnown(name)`: the sheet has the damage already.
 */
export function hitDamage (named, aboutOf, isKnown) {
	const read = named.map(({name, entries, feature}) => ({name, entries, about: aboutOf(feature), lines: linesOf(entries)}));
	const better = read.flatMap(({name, lines}) => lines.flatMap(line => growthFrom(name, line)));
	const found = new Map();
	for (const {name, entries, about, lines} of read) {
		const [first, ...others] = isKnown(name) ? [] : damageOf(lines, about);
		if (!first) continue;
		const names = [lc(name), ...namesIn(entries)];
		const steps = lines.flatMap(stepsIn).filter(({level, isTotal}) => level <= levelFor(about, isTotal)).sort((a, b) => a.level - b.level);
		const grown = better.findLast(({of}) => names.includes(of))?.dice || steps.at(-1)?.dice;
		const value = isDice(first.value) && !first.isFixed && grown ? grown : first.value;
		const rolls = [{...first, value}, ...others].map(({value: amount, types}) => ({value: amount, types, dice: isDice(amount)}));
		found.set(name, {id: `hit:${slug(name)}`, name, rolls, isOnce: lines.some(line => ONCE.test(line))});
	}
	return [...found.values()];
}

// ---------- Dice with a name ----------

const DIE_NAME = "((?:superiority|psionic energy|[a-z]+ [a-z]+))";
/** "You have four superiority dice, which are d8s.", "Your Arcane Shot Die is a d6." */
const DIE_IS = new RegExp(`\\b(?:your|one|two|three|four|five|six) ${DIE_NAME} (?:dice|die)(?:,? which)? (?:is|are)(?: each)? (?:an? )?d(\\d{1,2})s?\\b`);
/** "Your superiority dice turn into d10s", "Your Superiority Die becomes a d10." */
const DIE_BECOMES = new RegExp(`\\byour ${DIE_NAME} (?:dice|die) (?:turn into|becomes?) (?:an? )?d(\\d{1,2})s?\\b`);
/** "The die becomes a d8 at level 10, a d10 at level 15" */
const DIE_GROWS = new RegExp(`\\ba d(\\d{1,2}) at (?:level )?(\\d{1,2})(?:${ORDINAL} level)?`, "g");

/** "It is represented by your Psionic Energy Dice": a table below says how large they are. */
const DIE_IN_TABLE = new RegExp(`\\brepresented by your ${DIE_NAME} dice\\b`);
/** The faces in a table with the columns "Fighter Level" and "Die Size" at a level, or null. */
function facesInTable (entries, level) {
	const table = entries.find(entry => entry?.type === "table" && Array.isArray(entry.colLabels) && Array.isArray(entry.rows));
	const labels = (table?.colLabels || []).map(label => lc(stripTags(String(label))));
	const [levels, sizes] = [labels.findIndex(label => /\blevel$/.test(label)), labels.indexOf("die size")];
	if (levels < 0 || sizes < 0) return null;
	const row = table.rows.filter(cells => Array.isArray(cells) && parseInt(cells[levels], 10) <= level).at(-1);
	return /^\d?d(\d{1,2})$/.exec(lc(stripTags(String(row?.[sizes]))))?.[1] || null;
}

/** "Superiority Dice" and "Sneak Attack" as the sheet writes a name. */
const withCapitals = words => words.replace(/\b[a-z]/g, letter => letter.toUpperCase());

/** The dice with a name that the features give: [{id, name, value}]. The largest one counts. `aboutOf` as in hitDamage. */
export function namedDice (named, aboutOf) {
	const size = new Map();
	const add = (name, faces) => size.set(name, Math.max(size.get(name) || 0, Number(faces)));
	for (const {entries, feature} of named) {
		const lines = linesOf(entries);
		const level = levelFor(aboutOf(feature), false);
		const own = lines.map(line => DIE_IS.exec(line)).find(Boolean);
		if (own) add(own[1], own[2]);
		const [, ofTable] = lines.map(line => DIE_IN_TABLE.exec(line)).find(Boolean) || [];
		const faces = ofTable ? facesInTable(entries, level) : null;
		if (faces) add(ofTable, faces);
		for (const [, name, grown] of lines.map(line => DIE_BECOMES.exec(line)).filter(Boolean)) add(name, grown);
		if (!own) continue;
		for (const line of lines.filter(text => text.startsWith("the die becomes "))) {
			for (const [, grown, from] of line.matchAll(DIE_GROWS)) if (Number(from) <= level) add(own[1], grown);
		}
	}
	return [...size].map(([name, faces]) => ({id: `die:${slug(name)}`, name: `${withCapitals(name)} Die`, value: `1d${faces}`}));
}

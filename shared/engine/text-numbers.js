// The numbers in the text of a feature that depend on the character: "DC 8 plus your Wisdom modifier and Proficiency
// Bonus", "Hit Points equal to 1d10 plus your Fighter level", "your spell save DC". The words stay, and the number comes
// behind them as the tag {@sheetNumber}. A formula that has a part without a known value gets no number.
import {ABILITIES, lc, stripTags, tagDisplayText} from "../util.js";
import {tokenize} from "../tags.js";
import {ABILITY, abilityOf} from "./ability-words.js";
import {tableValues} from "./class-dice.js";
import {sum} from "./numbers.js";

const MAX_TEXT = 6000;
const MAX_DEPTH = 12;
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const NUMBER = String.raw`\d{1,4}|${NUMBER_WORDS.slice(1).join("|")}`;
const numberOf = word => (/^\d/.test(word) ? Number(word) : NUMBER_WORDS.indexOf(word));
const FACTORS = new Map([["half", 0.5], ["1/2", 0.5], ["½", 0.5], ["twice", 2], ["double", 2], ["triple", 3]]);

// --- What the character gives -----------------------------------------------------------------------

/** All entries of a kind in the entries of a feature. */
function entriesOfType (node, type, depth = 0) {
	if (!node || typeof node !== "object" || depth > MAX_DEPTH) return [];
	const own = node.type === type ? [node] : [];
	return [...own, ...Object.values(node).flatMap(x => entriesOfType(x, type, depth + 1))];
}

/** "Bardic die", "Bardic Inspiration" and "Bardic Inspiration die" are one die. */
const dieName = words => words.replace(/ di(?:e|ce)$/, "").replace(/ inspiration$/, "");

/** The save DCs that the features name, such as the one of "Ki": [{name, abilities}]. */
const namedSaveDcs = features => features.flatMap(f => entriesOfType(f.entries, "abilityDc"))
	.filter(entry => typeof entry.name === "string" && Array.isArray(entry.attributes))
	.map(({name, attributes}) => ({name: lc(name), abilities: attributes.filter(a => ABILITIES.includes(a))}));

/** The stage of each transformation: the highest one that the options of the character need. */
function stagesOf (features) {
	const stages = new Map();
	for (const {transformation} of features) {
		const {name, stage} = transformation || {};
		if (name) stages.set(name, Math.max(stage, stages.get(name) || 0));
	}
	return stages;
}

/** What the formulas need from a character: its sheet, its features, its increases of abilities and its classes with their data. */
export function textOwner (sheet, {features, increases, classes}) {
	const own = sheet.classDice.map(({name, value, dice}) => ({name: lc(name), value, dice}));
	const values = [...own, ...tableValues(classes)];
	return {
		pb: sheet.pb,
		mod: sheet.mod,
		scores: sheet.scores,
		level: sheet.totalLevel,
		hpMax: sheet.hp.max,
		classes: sheet.classes.map(({key, name, level}) => ({key, name: lc(name), level})),
		casters: sheet.spellcasting.classes.filter(c => c.dc !== null)
			.map(({classKey, className, ability, dc}) => ({key: classKey, name: lc(className), casting: sheet.mod[ability], dc})),
		dice: values.filter(x => x.dice).map(({name, value}) => ({name: dieName(name), value})),
		bonuses: values.filter(x => !x.dice).map(({name, value}) => ({name, value: Number(value)})),
		raised: increases.filter(({origin}) => origin?.type === "feat").map(({ability, origin}) => ({feat: lc(origin.name), ability})),
		saveDcs: namedSaveDcs(features),
		stages: stagesOf(features),
	};
}

/** The one value of a list, or null: with two values nobody knows which one the text means. */
const onlyOne = values => (new Set(values).size === 1 ? values[0] : null);

function casterOf ({owner, classKey}, name) {
	if (name) return owner.casters.find(c => c.name === name) || null;
	return owner.casters.find(c => c.key === classKey) || {casting: onlyOne(owner.casters.map(c => c.casting)), dc: onlyOne(owner.casters.map(c => c.dc))};
}

/** The save DC of the spells, or the one that a feature describes, such as "your ki save DC". */
function saveDcOf (about, words) {
	const {owner} = about;
	const name = words.replace(/ ?\bspell ?(?:casting)?$/, "").trim();
	if (name !== words || !words) return casterOf(about, name)?.dc ?? null;
	const own = owner.saveDcs.find(x => x.name === name && x.abilities.length);
	return own ? 8 + owner.pb + Math.max(...own.abilities.map(a => owner.mod[a])) : null;
}

/** "Strength or Dexterity modifier": the better one, but not when the player has chosen one elsewhere. */
function modifierOf ({owner, feat}, words, behind) {
	const abilities = [...words.matchAll(new RegExp(ABILITY_WORD, "g"))].map(([word]) => abilityOf(word));
	const values = abilities.map(a => owner.mod[a]);
	if (new Set(values).size === 1) return values[0];
	const raised = abilities.filter(a => owner.raised.some(x => x.feat === feat && x.ability === a));
	if (raised.length === 1) return owner.mod[raised[0]];
	const isChosen = /^[^.;]{0,30}\b(?:chose|chosen|select|selected|when you|increased)\b/.test(behind);
	return isChosen ? null : Math.max(...values);
}

function levelOf ({owner, classKey}, name) {
	if (!name || name === "character" || name === "total") return owner.level;
	const found = name === "class" ? owner.classes.find(c => c.key === classKey) : owner.classes.find(c => c.name === name);
	return found?.level ?? null;
}

// --- Reading a formula ------------------------------------------------------------------------------

/** "your" stands before the first part. Behind it, "your Dexterity modifier and Monk level" does without. */
const ABILITY_WORD = String.raw`(?:${ABILITY}|str|dex|con|int|wis|cha)\b`;
const ABILITIES_IN_TEXT = String.raw`${ABILITY_WORD}(?: modifier)?(?:(?:, or |, | or )(?:your )?${ABILITY_WORD})*`;
/** [pattern, value(match, about, text behind)]: the value is a number or null. The first pattern that fits counts. */
const UNITS = [
	[String.raw`(your )?hit point maximum\b`, (m, {owner}) => owner.hpMax],
	[String.raw`(your )([a-z]+ damage)(?: bonus)?\b`, (m, {owner}) => owner.bonuses.find(x => x.name === m[2])?.value ?? null],
	[String.raw`(your )?(?:proficiency (?:bonus|modifier)|pb)\b`, (m, {owner}) => owner.pb],
	[String.raw`(your )?(${ABILITIES_IN_TEXT}) (?:ability )?modifier\b`
		+ String.raw`(?: \((?:your choice|whichever is (?:higher|greater))\)(?=,? (?:and|plus|\+) ))?`, (m, about, behind) => modifierOf(about, m[2], behind)],
	[String.raw`(your )?(${ABILITY})(?: ability)? score\b`, (m, {owner}) => owner.scores[abilityOf(m[2])] ?? null],
	[String.raw`(your )?spell ?casting (?:ability )?modifier\b`
		+ String.raw`(?: for (?:the |this )?[a-z' ]{2,30}? (?:spell|feat|trait)\b)?`, (m, about) => casterOf(about)?.casting ?? null],
	[String.raw`(the )(?:ability )?modifier (?:of|for) the (?:ability(?: score)?|score) (?:you )?`
		+ String.raw`(?:increased|chose|chosen) (?:by|with|for|when you (?:chose|selected|took)) this feat\b`,
		(m, {owner, feat}) => {
			const ability = onlyOne(owner.raised.filter(x => x.feat === feat).map(x => x.ability));
			return ability && owner.mod[ability];
		}],
	[String.raw`(your )((?:[a-z][a-z']* ){0,3}?)save dc\b`, (m, about) => saveDcOf(about, m[2].trim())],
	[String.raw`(your )(?:[a-z-]+ )?transformation stage\b`, (m, {owner, transformation}) => owner.stages?.get(transformation) ?? null],
	[String.raw`(your )level in this class\b`, (m, about) => levelOf(about, "class")],
	[String.raw`(your )level in (?:the )?([a-z][a-z' -]{0,30}?)(?: class)?\b(?=[ .,;)]|$)`, (m, about) => levelOf(about, m[2])],
	[String.raw`(your )?((?:[a-z][a-z'-]* ){0,3}?)level\b(?! of\b| in\b| spell\b| or (?:higher|lower)\b)`, (m, about) => levelOf(about, m[2].trim())],
].map(([pattern, value]) => [new RegExp(pattern, "y"), value]);

const FACTOR_RE = new RegExp(String.raw`(?:(${NUMBER}) ?(?:times|[x×*]) |(half|1\/2|½|twice|double|triple) (?:of )?)`, "y");
const DICE_RE = /(\d{0,3})d(\d{1,3})\b/y;
const CLASS_DIE_RE = new RegExp(String.raw`(?:(${NUMBER}|a|an) )?(?:rolls? (?:of|on) )?your ([a-z][a-z' ]{2,30}?) di(?:e|ce)\b`, "y");
/** A roll that the text describes before. */
const ROLL_RE = /the (?:[a-z]+ ){0,3}di(?:e|ce) roll\b|the (?:number|amount|total|result|roll)(?: you)?(?: rolled| of the (?:roll|die)| on the die)?\b/y;
const NUMBER_RE = new RegExp(String.raw`(?:dc )?(${NUMBER})\b(?!d\d)`, "y");
const PLUS_RE = /,? (?:\+|plus) |\+|,? and (?=(?:your )?(?:proficiency|strength|dexterity|constitution|intelligence|wisdom|charisma|spellcasting|[a-z]+ (?:modifier|level)\b))|, (?=plus )/y;
const MINUS_RE = / (?:-|−|–|minus) /y;
const TIMES_RE = new RegExp(String.raw` ?(?:×|x|\*|times|multiplied by) ?(${NUMBER})\b`, "y");
const DIVIDED_RE = new RegExp(String.raw` divided by (${NUMBER})\b`, "y");
const ROUND_RE = /,? ?\(?round(?:ed)? (up|down)\)?/y;

const matchAt = (pattern, text, at) => {
	pattern.lastIndex = at;
	return pattern.exec(text);
};

/** A part with a value of the character: {value, end} or null. `isFirst`: the part must say "your". */
function readUnit (text, at, about, isFirst) {
	for (const [pattern, valueOf] of UNITS) {
		const match = matchAt(pattern, text, at);
		if (!match || (isFirst && !match[1])) continue;
		const end = pattern.lastIndex;
		const value = valueOf(match, about, text.slice(end, end + 80));
		return Number.isFinite(value) ? {value, end, isOfCharacter: true} : null;
	}
	return null;
}

function readClassDie (text, at, {owner}) {
	const match = matchAt(CLASS_DIE_RE, text, at);
	const die = match && owner.dice.find(d => d.name === dieName(match[2]));
	const size = die && /^(\d*)d(\d+)$/.exec(die.value);
	if (!size) return null;
	const count = /^an?$/.test(match[1] || "a") ? 1 : numberOf(match[1]);
	return {value: 0, dice: [{count: count * Number(size[1] || 1), faces: Number(size[2])}], end: CLASS_DIE_RE.lastIndex, isOfCharacter: true};
}

/** A product with the rounding that stands behind it. The rules round down when the text says nothing. */
const rounded = (value, text, end) => (matchAt(ROUND_RE, text, end)?.[1] === "up" ? Math.ceil(value) : Math.floor(value));

/** One part of a sum: {value, end, dice?, hasRoll?, isOfCharacter?} or null. */
function readPart (text, at, about, isFirst) {
	const factor = matchAt(FACTOR_RE, text, at);
	if (factor) {
		const unit = readUnit(text, FACTOR_RE.lastIndex, about, false);
		return unit && {...unit, value: rounded((FACTORS.get(factor[2]) ?? numberOf(factor[1])) * unit.value, text, unit.end), hasFactor: true};
	}
	const dice = matchAt(DICE_RE, text, at);
	if (dice) return {value: 0, dice: [{count: Number(dice[1] || 1), faces: Number(dice[2])}], end: DICE_RE.lastIndex};
	const classDie = readClassDie(text, at, about);
	if (classDie) return classDie;
	const unit = readUnit(text, at, about, isFirst);
	if (unit) {
		const divided = matchAt(DIVIDED_RE, text, unit.end);
		if (divided) {
			const end = DIVIDED_RE.lastIndex;
			return {...unit, value: rounded(unit.value / numberOf(divided[1]), text, end), end, hasFactor: true};
		}
		const times = matchAt(TIMES_RE, text, unit.end);
		return times ? {...unit, value: unit.value * numberOf(times[1]), end: TIMES_RE.lastIndex, hasFactor: true} : unit;
	}
	if (matchAt(ROLL_RE, text, at)) return {value: 0, hasRoll: true, end: ROLL_RE.lastIndex};
	const number = matchAt(NUMBER_RE, text, at);
	return number ? {value: numberOf(number[1]), end: NUMBER_RE.lastIndex} : null;
}

/** Behind the sign: a rounding in parentheses belongs to the part before it. */
function readSign (text, at) {
	const rounding = matchAt(ROUND_RE, text, at);
	const from = rounding ? ROUND_RE.lastIndex : at;
	if (matchAt(PLUS_RE, text, from)) {
		const end = PLUS_RE.lastIndex;
		return {sign: 1, isAnd: text.slice(from, end).includes("and"), end: text.startsWith("plus ", end) ? end + 5 : text[end] === " " ? end + 1 : end};
	}
	return matchAt(MINUS_RE, text, from) ? {sign: -1, end: MINUS_RE.lastIndex} : null;
}

/** The sum that starts at a place: {value, dice, hasRoll, count, end, ...} or null. */
function readSum (text, start, about) {
	const parts = [];
	let sign = {sign: 1, end: start};
	while (sign) {
		const part = readPart(text, sign.end, about, !parts.length);
		if (!part) break;
		if (sign.sign < 0 && part.dice) return null;
		// "8 plus your Dexterity modifier and Proficiency Bonus", but not "increases by 1 and your Wisdom score".
		if (sign.isAnd && parts.length < 2) break;
		parts.push({...part, value: part.value * sign.sign});
		sign = readSign(text, part.end);
	}
	if (!parts.some(part => part.isOfCharacter)) return null;
	return {
		value: sum(parts.map(part => part.value)),
		dice: parts.flatMap(part => part.dice || []),
		hasRoll: parts.some(part => part.hasRoll),
		isSimple: parts.length === 1 && !parts[0].hasFactor,
		end: parts.at(-1).end,
	};
}

// --- Whether a number is right here -----------------------------------------------------------------

/** A sum goes on in words that this module does not know. */
const GOES_ON = new RegExp([
	String.raw`^,? ?(?:\+|plus\b|minus\b|-(?! )|−|×|\*|\/|x \d|times\b|multiplied\b|per\b|for (?:each|every)\b)`,
	String.raw`^ divided\b`,
	String.raw`^ \([^()]{1,40}\),? (?:and|plus|\+) `,
	String.raw`^,? (?:and|or) (?:the (?:number|amount|total|result|roll|modifier)|half\b|twice\b|\d)`,
	String.raw`^,? (?:and|or) your (?:[a-z']+ ){0,4}(?:modifier|bonus|level|score|dc|die)\b`,
	String.raw`^,? (?:and|or) (?:the|its|their) [a-z' ]{0,20}(?:modifier|bonus|level)\b`,
	// The value of then, and not of now.
	String.raw`^ when you (?:gain|gained|take|took|chose|choose|select|selected)\b`,
	String.raw`^ (?:of|die|dice)\b`,
].join("|"));
/** The words before belong to the same sum. */
const STARTED_BEFORE = /(?:\+|\bplus|\bminus|[-−×*/]|\btimes|\bmultiplied by|\bdivided by|\band|\bor|\bper)\s*$/;
/** One value alone, such as "your Wisdom modifier", gets its number where the text uses it as an amount. */
const AN_AMOUNT = /(?:\bequals?(?: to)?|\bis|\bare|[=:]|\bby|\badd(?:ing|s)?|\bup to|\bregains?|\bbonus of)\s*(?:either )?$/;
/** A die of a class alone, such as "your Martial Arts die", gets its size where the text rolls it. */
const A_ROLL = /(?:\broll(?:s|ing)?(?: of)?|\bequal to|\badd(?:ing)?|\bby|\bdeals?) $/;
const ROUND_BRACKET = /^,? ?\(?round(?:ed)? (?:up|down)\)?/;
const MINIMUM = new RegExp(String.raw`^[ ,(]*(?:with |to )?(?:a |an )?minimum(?: [a-z]+){0,3}? \+?(${NUMBER})\b`);
const MAXIMUM = new RegExp(String.raw`^[ ,(]*(?:with |to |up to )?(?:a |an )?maximum(?: [a-z]+){0,3}? \+?(${NUMBER})\b(?! times)`);
const DICE_BEFORE = /\bd(\d{1,3})s? equal to $/;

function limited (value, behind) {
	const least = MINIMUM.exec(behind);
	const most = MAXIMUM.exec(behind);
	return Math.min(most ? numberOf(most[1]) : Infinity, Math.max(least ? numberOf(least[1]) : -Infinity, value));
}

const signed = n => (n < 0 ? ` - ${-n}` : n > 0 ? ` + ${n}` : "");

const DC_BEFORE = /\bdc(?: for [a-z ]{0,80})?(?: ?(?:=|equals?|is equal|is|equal to|of))? ?(?:to )?$/;

/** What the number is, from the words before it: "dc", "temp", "healing", "damage", "reduction" (of damage) or null. */
function kindOf (before, formula) {
	const near = before.slice(-90).replace(/^.*[.;]/, "");
	if (/^dc |save dc$/.test(formula) || DC_BEFORE.test(near)) return "dc";
	if (!/\b(?:equals?(?: to)?|regains?|is|additional|extra|by) $/.test(near)) return null;
	if (/\breduc(?:e|es|ing|tion)\b/.test(near) && /\bdamage\b|\breduction equals? $/.test(near)) return "reduction";
	if (/\btemporary hit points\b[^,]*$/.test(near)) return "temp";
	if (/\b(?:regains?|restores?|heals?)\b[^,]*\bhit points\b[^,]*$/.test(near) || /\bregains? $/.test(near)) return "healing";
	return /\b(?:takes?|deals?|taking|dealing)\b[^,]*\bdamage\b[^,]*$/.test(near) ? "damage" : null;
}

const SAVE_RE = new RegExp(String.raw`\b(${ABILITY}) (?:saving throw|save)`, "g");
/** The ability of the saving throw in the sentence around a place. */
function savedWith (text, start, end) {
	const from = Math.max(text.lastIndexOf(". ", start), 0);
	const stop = text.indexOf(". ", end);
	const found = [...text.slice(from, stop < 0 ? undefined : stop).matchAll(SAVE_RE)].map(m => abilityOf(m[1]));
	return onlyOne(found);
}

/** The numbers in a text without tags: [{start, end, text, kind, ability?}]. `text` is "14", "1d10 + 5" or "+ 3". */
function numbersIn (words, about) {
	const text = words.toLowerCase().replace(/[’‘]/g, "'");
	const out = [];
	const starts = /(?<![a-z\d'-])(?:your |half |½ |twice |double |triple |the |dc |\d|one |two |three |four |five |a roll |a number )/g;
	for (let m = starts.exec(text); m; m = starts.exec(text)) {
		const found = readSum(text, m.index, about);
		if (!found) continue;
		const {value, dice, hasRoll, isSimple, end} = found;
		const before = text.slice(0, m.index);
		const behind = text.slice(end, end + 120);
		starts.lastIndex = end;
		const formula = text.slice(m.index, end);
		const isDc = /save dc$/.test(formula);
		if (GOES_ON.test(behind.replace(ROUND_BRACKET, "")) || STARTED_BEFORE.test(before)) continue;
		if (isSimple && !dice.length && !isDc && !AN_AMOUNT.test(before)) continue;
		if (isSimple && dice.length && !formula.includes("roll") && !A_ROLL.test(before)) continue;
		const pool = DICE_BEFORE.exec(before);
		const amount = dice.length || hasRoll ? value : limited(value, behind);
		const allDice = dice.map(d => `${d.count}d${d.faces}`).join(" + ");
		let shown = String(Math.max(0, amount));
		if (hasRoll) {
			if (dice.length || !value) continue;
			shown = signed(value).trim();
		} else if (allDice) shown = `${allDice}${signed(value)}`;
		else if (pool) shown = `${Math.max(0, amount)}d${pool[1]}`;
		const kind = hasRoll ? null : kindOf(before, formula);
		const ability = kind === "dc" ? savedWith(text, m.index, end) : null;
		out.push({start: m.index, end, text: shown, kind, ...(ability ? {ability} : {})});
	}
	return out;
}

const FIXED_DC = /\b(?:save )?dc(?: (?:of|is|equals?))? (\d{1,2})(?! ?(?:\+|plus\b|-))\b/i;
/** The DC of a saving throw that a sentence gives this character, as "14", or null. */
export function dcIn (text, about) {
	const words = stripTags(text);
	const [found] = numbersIn(words, about).filter(({kind}) => kind === "dc");
	return found?.text || FIXED_DC.exec(words)?.[1] || null;
}

/** The amount at the start of a text in small letters, such as "your wisdom modifier": "2d6 + 5" or "+3", or null. */
export function amountIn (text, about) {
	const found = readSum(text, 0, about);
	if (!found || found.hasRoll) return null;
	const {value, dice, end} = found;
	if (dice.length) return `${dice.map(d => `${d.count}d${d.faces}`).join("+")}${value ? signed(value).replaceAll(" ", "") : ""}`;
	const amount = limited(value, text.slice(end, end + 120));
	return amount > 0 ? `+${amount}` : null;
}

/** A text with tags as {words, places}: `places[i]` is where the character i of the words ends in the text. */
function plainText (text) {
	let words = "";
	const places = [];
	let at = 0;
	for (const token of tokenize(text)) {
		const tag = /^\{@(\w+)\s?([\s\S]*)\}$/.exec(token);
		const shown = tag ? stripTags(tagDisplayText(tag[1], tag[2])) : token;
		for (let i = 0; i < shown.length; ++i) places.push(tag ? at + token.length : at + i + 1);
		words += shown;
		at += token.length;
	}
	return {words, places};
}

const isReadable = text => text.length <= MAX_TEXT && /\b(?:your|modifier)\b/i.test(text);

function inText (text, about) {
	if (!isReadable(text)) return text;
	const {words, places} = plainText(text);
	let out = "";
	let done = 0;
	for (const {end, text: number} of numbersIn(words, about)) {
		const place = places[end - 1];
		out += `${text.slice(done, place)} {@sheetNumber ${number}}`;
		done = place;
	}
	return out + text.slice(done);
}

/** The value of an entry such as "Ki save DC = 8 + ...", or null. */
function entryValue ({type, attributes}, about) {
	if ((type !== "abilityDc" && type !== "abilityAttackMod") || !Array.isArray(attributes)) return null;
	const {owner} = about;
	const mods = attributes.map(a => (a === "spellcasting" ? casterOf(about)?.casting : owner.mod[a])).filter(Number.isFinite);
	if (!mods.length || mods.length !== attributes.length) return null;
	return (type === "abilityDc" ? 8 : 0) + owner.pb + Math.max(...mods);
}

/** The first save DC that the entries have as a field of its own, as "14", or null. */
export function ownDc (entries, about) {
	const [value] = entriesOfType(entries, "abilityDc").map(entry => entryValue(entry, about)).filter(Number.isFinite);
	return value ? String(value) : null;
}

const NO_TEXT = new Set(["type", "style", "name", "source", "href", "path", "by", "from", "roll", "colStyles"]);

/**
 * The entries with the numbers of a character. `about` is {owner, classKey, feat}: the result of `textOwner`, the class
 * that gives the feature, and the feat in small letters.
 */
export function withNumbers (entries, about, depth = 0) {
	if (typeof entries === "string") return inText(entries, about);
	if (!entries || typeof entries !== "object" || depth > MAX_DEPTH) return entries;
	if (Array.isArray(entries)) return entries.map(x => withNumbers(x, about, depth + 1));
	// The numbers of a stat block are not about the character.
	if (/^statblock/.test(entries.type)) return entries;
	const value = entryValue(entries, about);
	const fields = Object.entries(entries).map(([key, x]) => [key, NO_TEXT.has(key) ? x : withNumbers(x, about, depth + 1)]);
	return {...Object.fromEntries(fields), ...(value === null ? {} : {value})};
}

/** What `withNumbers` needs for a feature or for a row of the actions of a sheet. */
export const aboutFeature = ({origin, transformation}, sheet) => ({
	owner: sheet.textOwner,
	classKey: origin?.classKey || origin?.from?.classKey || null,
	feat: origin?.type === "feat" ? lc(origin.name) : null,
	transformation: transformation?.name || null,
});

/** The save DCs, the healing, the temporary hit points, the damage and the reduction of damage in the entries: [{kind, text, ability?}], each once. */
export function numbersOf (entries, about) {
	const found = new Map();
	const walk = (node, depth) => {
		if (typeof node === "string") {
			if (!isReadable(node)) return;
			for (const {kind, text, ability} of numbersIn(plainText(node).words, about)) {
				if (kind) found.set(`${kind} ${ability || ""} ${text}`, {kind, text, ...(ability ? {ability} : {})});
			}
		} else if (node && typeof node === "object" && depth <= MAX_DEPTH && !/^statblock/.test(node.type)) {
			for (const [key, x] of Object.entries(node)) if (!NO_TEXT.has(key)) walk(x, depth + 1);
		}
	};
	walk(entries, 0);
	return [...found.values()];
}

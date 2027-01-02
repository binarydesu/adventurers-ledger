// The hit points and the damage that a text gives at a moment: "When you reduce a hostile creature to 0 hit points, you
// gain temporary hit points equal to your Charisma modifier + your warlock level". The sheet cannot know when that is, so
// it shows the amount of this character as a note with the words that say when it counts. A feature with a row in
// "Actions" has the amounts there. Extra damage of a hit belongs to hit-damage.js, and values to moment-values.js.
import {TYPES} from "./damage-words.js";
import {rolledIn} from "./moment-bonuses.js";
import {levelFor} from "./hit-damage.js";
import {linesIn, plain, timeIn} from "./moment-values.js";
import {inWords} from "./roll-hints.js";
import {amountIn} from "./text-numbers.js";
import {lc} from "../util.js";

const NUMBER = "\\d{1,3}(?:d\\d{1,3})?(?: ?\\+ ?\\d{1,3})?(?![\\d-])";
/** "4d4 + your Wisdom modifier", or only the dice. The group `sum` starts where the amount starts. */
const AMOUNT = `(?<sum>(?:${NUMBER}|half your|twice your|your\\b) ?(?:(?!\\bnumber of\\b)[^,.;]){0,60}?)`;
const TYPE = `(?:(?:${TYPES})(?:,? (?:or|and) (?:${TYPES})|, (?:${TYPES}),? or (?:${TYPES}))?)`;
const WHO = "(?:(?!\\b(?:damage|hit|for|when|if)\\b)[a-z']+ ){0,6}?";
const EQUAL = "(?: to [a-z' ]{2,40}?| [a-z' ]{2,30}?)? equal to (?<formula>.+)";
const YOUR_CHOICE = "(?: \\(your choice\\))?";

/**
 * [kind, form]. The group `sum` or `formula` has the amount, `type` the type of the damage, and `verb` shows where the subject
 * of the sentence ends.
 */
const FORMS = [
	["temp", `\\b(?<verb>gains?|have|has|gets?|grants?|granting|gives?|giving|receives?) ${WHO}(?:an? )?${AMOUNT} ?temporary hit points?(?<behind>.*)`],
	["temp", `\\b(?<verb>gains?|have|has|gets?|grants?|granting|gives?|giving|receives?) ${WHO}(?:a number of )?temporary hit points?${EQUAL}`],
	["temp", "^the (?<verb>total) number of temporary hit points equals (?<formula>.+)"],
	["heal", `\\b(?<verb>regains?|restor(?:es?|ing)|heals?|recovers?) ${WHO}(?:an? (?:additional |extra )?)?${AMOUNT}`
		+ " ?(?:additional |extra )?hit points?(?<behind>.*)"],
	["heal", `\\b(?<verb>regains?|restor(?:es?|ing)|heals?|recovers?) ${WHO}(?:a number of |additional |extra )?hit points?${EQUAL}`],
	["harm", `\\b(?<verb>takes?|taking|deals?|dealing) ${WHO}(?:an? )?(?:extra |additional )?`
		+ `(?<sum>${NUMBER}(?: \\+ your [^,.;]{3,50}?)?) (?:points of |magical )?`
		+ `(?<type>${TYPE} )damage(?<behind>.*)`],
	// "1d8 extra damage when you hit", "3d6 damage of that type": only dice, because a plain number can be anything.
	["harm", `\\b(?<verb>takes?|taking|deals?|dealing) (?!by\\b)${WHO.replace("damage|", "damage|by|")}(?:an? )?(?:extra |additional )?`
		+ `(?<sum>\\d{1,2}d\\d{1,3}(?: ?\\+ ?\\d{1,3}| \\+ your [^,.;]{3,50}?)?) (?:(?:extra|additional) )?(?<type>${TYPE} )?damage(?<behind>.*)`],
	["harm", "\\b(?<verb>takes?|deals?) (?<sum>\\d{1,3}) (?<type>)damage (?<behind>of the (?:same )?type .*)"],
	["harm", `\\b(?<verb>takes?|taking|deals?|dealing) ${WHO}(?:extra |additional )?(?:either )?(?<type>${TYPE} )?damage${YOUR_CHOICE}${EQUAL}`],
	// "You can deal Bludgeoning damage to each creature. The damage equals one roll of your Fisticuffs die plus your Strength modifier."
	["harm", "^the (?<verb>damage) equals (?<formula>.+)"],
	["less", "\\bdamage\\b[^.;]{0,60}? (?:is )?reduced by (?:an amount equal to |a number equal to )?(?<formula>.+)"],
	["less", "\\b(?:reduces?|reducing) [^.;]{0,50}?\\bdamage\\b[^.;]{0,50}? by (?:an amount equal to |a number equal to )?(?<formula>.+)"],
	// "You can reduce the total damage you take, to a minimum of 0. The reduction equals your Constitution modifier plus your level."
	["less", "^the reduction equals (?<formula>.+)"],
].map(([kind, form]) => [kind, new RegExp(form, "i")]);

/** What the note of each kind is about, in the words of sheet/moment-notes.js. */
const TARGETS = {temp: ["hp"], heal: ["hp"], harm: ["damage"], less: ["resist"]};

/** Somebody else acts, or the sentence gives no amount of its own. */
const NOT_OURS = new RegExp("\\b(?:homunculus|companion|familiar|servant|steed|mount|drake|beast|cannon|defender|eidolon)(?:'s)? "
	+ "(?:[a-z]+ )?(?:has|have|gains?|regains?|deals?|takes?)\\b"
	+ "|\\b(?:can't|cannot|don't|doesn't|no longer|would|must have) (?:[a-z]+ )?(?:regain|gain|take|deal|restore|heal)"
	+ "(?! (?:an? |any )?(?:bonus |re)?actions?\\b)(?![^.]*, that creature takes \\d)"
	+ "|\\bits (?:claws?|fangs?|bite|jaws|talons|tail|attacks?) (?:deals?|causes?)\\b"
	+ "|\\binstead of (?:taking|dealing|regaining)\\b|^for example\\b", "i");
/** "Starting at 6th level, when you": the sheet has the feature only from this level on. */
const OPENING = /^(?:(?:starting|beginning) (?:at|when)|at|when you (?:reach|choose)|from|by) [^,]{3,70}(?:level|archetype|origin|path|domain|patron)[^,]{0,20}, (?=[a-z])/i;
/** "taking (6d6) force damage" */
const DICE_IN_BRACKETS = /(?<=\b(?:taking|takes?|deals?|dealing) )\((\d{1,2}d\d{1,2})\)/g;
/** "radiant (if you are good-aligned) or necrotic (if you are evil-aligned) damage" */
const IF_YOU_ARE = / \(if you are [^)]{3,60}\)/gi;
const AVERAGE = /\b\d{1,3} \((\d{1,2}d\d{1,3}(?: ?\+ ?\d{1,3})?)\)/g;
/** "until the creature regains", "if you take": the amount is only a condition. */
const IS_CONDITION = /\b(?:until|unless|if|when|whenever|while|once|after|who|which|time) (?:(?:an?|the|that|this|your|each) )?(?:[a-z'-]+ )?$|\bthat $/i;
const OPEN_END = /(?:^|(?<!\bother than),? )(?:it|its|which|and|or|(?:for )?that creature|you|you can|with|for|tries to wield)$/i;
/** "when you hit with {the name of an item}" */
const DANGLES = /(?:^|(?<=\bhit) )(?:with|for|using)\s*$/i;
/** "if a creature is frightened of you, its speed is reduced to 0 while in the aura, and": the end has a rule of its own. */
const OTHER_RULE = /, its speed is reduced [^,]{3,60}(?:, and)?$|(?:^|, )until [^,]{3,50}, its speed is halved[^,]{0,60}/i;
/** Where the words of an amount end: "the damage dealt, and", "your level until". */
const END = /,|;|\(|\b(?:and (?!half|twice|your|the)|when|whenever|if|until|while|at the (?:start|end)|for (?:the|each|every|\d)|once|as long as|unless|from|against|to)\b/i;
const WHEN = /^[^,.;]{0,40}?,? ?\b((?:when|whenever|if|until|while|at the|for|once|as long as|unless|from|against|on|within|every|after|before)\b.*)$/i;
const ENDS_WITH_ACT = /,? (?:and|but) (?:you|it|the|its|can|is|has|have|must|regain|gain|take)\b.*$/i;
const SAVE_BEFORE = /\b(?:saving throw|save)\b[^.]{0,40}\bor (?:\w+ )?$/i;
const MAX_WORDS = 70;
/** "1d6+2 fire", "(half the damage you take) radiant" */
const withType = (amount, type) => (type ? `${/^[a-z]/i.test(amount) ? `(${amount})` : amount} ${type}` : amount);
const MAX_CONDITION = 200;
/** "deals 1d4 bludgeoning damage and 3d4 thunder damage": the second half. */
const AND_MORE = new RegExp(`^ (?:and|plus) (\\d{1,2}d\\d{1,2} ${TYPE}) damage\\b`, "i");
/** "a melee weapon with the Light property that deals 1d4 damage", "arrows that deal piercing damage equal to" */
const OF_WEAPON = /\b(?:used as an? [^.,]{0,20}weapon[^.,]{0,40}|unarmed strike|arrows) that $/i;
/** A drink "that heals 1d4 hit points" gives them to the one who drinks it. */
const OF_DRINK = /\b(?:potion|drink|tea|brew|tonic|elixir) (?=(?:that |which )(?:heals|restores) $)/i;

/** "the number rolled", "the roll's total", "that total": the dice stand in the words before. */
const ROLLED = /^(?:the (?:number|total|amount|result)(?: you)? (?:rolled|on the (?:die|dice))(?: on the (?:die|dice))?|the (?:roll|die|dice)(?:'s total)?|(?:that|the) (?:total|number|amount|roll))(?= (?:\+|plus)|$|[ ,.;(])/;
const POOL = /\b(?:number of )?d(\d{1,2})s? equal to (?=[a-z])/g;
/** The dice before the amount: "roll a number of d8s equal to your Wisdom modifier", "roll one Psionic Energy Die". `before` has the nearest words first. */
function diceIn (before, about) {
	for (const words of before) {
		const pool = [...words.matchAll(POOL)].at(-1);
		if (!pool) continue;
		const count = amountIn(words.slice(pool.index + pool[0].length), about);
		if (/^\+\d+$/.test(count || "")) return `${count.slice(1)}d${pool[1]}`;
	}
	const die = rolledIn(before, about);
	return /^\d/.test(die || "") ? die : null;
}

/** The player sees these dice on the table: "the roll's total" of Second Wind, "the number rolled on the weapon's damage dice". */
const ON_THE_TABLE = /^the roll's total$|^the number rolled on the weapon's damage (?:die|dice)$/;

/** The number of an amount for this character, or the words when only the player knows it: {value, end}. */
function amountOf (words, before, about) {
	const written = lc(words).trim();
	const dice = ROLLED.test(written) ? diceIn(before, about) : null;
	// Without the dice, "the total" says nothing.
	if (ROLLED.test(written) && !dice) return ON_THE_TABLE.test(written) ? written : null;
	const text = dice ? written.replace(ROLLED, dice) : written;
	const own = amountIn(text, about);
	if (own) return own.replace(/^\+/, "");
	const number = new RegExp(`^${NUMBER}`).exec(text);
	if (number && !/^ ?(?:\+|plus|times|x|×|per\b|for each\b)/.test(text.slice(number[0].length))) return number[0].replaceAll(" ", "");
	const end = text.search(END);
	const said = (end < 0 ? text : text.slice(0, end)).trim();
	return / /.test(said) && said.length <= MAX_WORDS ? said : null;
}

/** "each ally within 10 feet of you": the one who gets the hit points, or null for the character. */
function otherIn (start) {
	const subject = start.split(/, |\band\b/).at(-1).replace(/\b(?:also|then|immediately|can|each time|instead)\b ?/gi, "").trim();
	return /^(?:the|that|each|an?|one|another|any|all) [^,]{2,60}$/i.test(subject) && !/\byou (?:can |may )?$/i.test(start) && !/\byou$/i.test(subject)
		? `for ${inWords(subject)}` : null;
}

function notesOf ({line: written, before}, about) {
	const line = plain(written).replace(AVERAGE, "$1").replace(DICE_IN_BRACKETS, "$1").replace(IF_YOU_ARE, "")
		.replace(/\bthe wielder's\b/gi, "your").replace(OPENING, "");
	if (NOT_OURS.test(line)) return [];
	const notes = [];
	for (const [kind, form] of FORMS) {
		const match = form.exec(line);
		if (!match || notes.some(one => one.kind === kind)) continue;
		const {sum, formula, type = "", behind = ""} = match.groups;
		const amount = amountOf(sum ?? formula, [line.slice(0, match.index), ...before.map(plain)].map(lc), about);
		if (!amount) continue;
		const start = line.slice(0, match.index);
		const isOfWeapon = OF_WEAPON.test(start);
		if (IS_CONDITION.test(start) && !OF_DRINK.test(`${start}${match.groups.verb} `) && !isOfWeapon) continue;
		const rest = formula ? formula.slice(Math.max(0, formula.search(END))) : behind;
		const [, later = ""] = WHEN.exec(rest.replace(ENDS_WITH_ACT, "")) || [];
		const time = isOfWeapon ? null : timeIn(`${start}${/, $/.test(start) ? "" : " "}`, before, later);
		const onSave = kind === "harm" && !later && SAVE_BEFORE.test(start) ? "on a failed save" : null;
		const when = [onSave, inWords(later), time].filter(Boolean);
		const said = parts => parts.filter(Boolean).join(", ").replace(OPEN_END, "").replace(OTHER_RULE, "").replace(DANGLES, "").replace(/^, /, "").trim();
		const whole = said([(kind === "harm" && when.length) || isOfWeapon ? null : otherIn(start), ...when]);
		// The words before the sentence can be a story. The ones of the sentence itself are enough.
		const candidates = [said([onSave, inWords(later), timeIn(start, [], later)]), said([onSave, inWords(later)])];
		const shorter = candidates.find(one => one && one.length <= MAX_CONDITION);
		const condition = whole.length > MAX_CONDITION && shorter ? shorter : whole;
		// Dice without a type and a moment belong to each hit, and hit-damage.js has those.
		if (condition.length > MAX_CONDITION || (kind === "harm" && !type && !formula && !condition)) continue;
		const value = [withType(amount, lc(type).trim()), lc(AND_MORE.exec(behind)?.[1])].filter(Boolean).join(" + ");
		notes.push({targets: TARGETS[kind], kind, value, condition: condition || null});
	}
	return notes;
}

const ORDINAL = "(?:st|nd|rd|th)?";
/** "3d6 at 6th level", "3 when you reach 5th level" and "5th level (2d10)" in a sentence about an increase. */
const GROWS = /\bincreas(?:es?|ing)\b|\bbecomes?\b/i;
const AT_LEVEL = new RegExp(`\\b(\\d{1,2}(?:d\\d{1,2})?) (?:at|when you reach) (?:[a-z]+ )?(?:levels? )?(\\d{1,2})${ORDINAL}\\b`, "gi");
const IN_BRACKETS = new RegExp(`\\b(\\d{1,2})${ORDINAL}(?: level)? \\((\\d{1,2}d\\d{1,2})\\)`, "gi");
const TO_AT = new RegExp(`^(?:at|when you reach|starting at) (?:[a-z]+ )?(?:level )?(\\d{1,2})${ORDINAL}\\b`
	+ `[^.]*\\bincreases to (\\d{1,2}(?:d\\d{1,2})?)\\b(?!-| (?:feet|foot|ft|miles?|hours?|minutes?|rounds?))`, "i");

/** The amount after the last increase that the text gives up to the level of the character, or null. */
function grownIn (lines, about) {
	const steps = lines.filter(line => GROWS.test(line)).flatMap(line => {
		const isTotal = /\bcharacter levels?\b/i.test(line);
		const start = TO_AT.exec(line);
		const found = [
			...[...line.matchAll(AT_LEVEL)].map(([, to, level]) => [level, to]), ...[...line.matchAll(IN_BRACKETS)].map(([, level, to]) => [level, to]),
		];
		return (start ? [[start[1], start[2]]] : found).map(([level, to]) => ({level: Number(level), to, isTotal}));
	});
	return steps.filter(({level, isTotal}) => level <= levelFor(about, isTotal)).sort((a, b) => a.level - b.level).at(-1)?.to || null;
}

/** The notes with the amount of this level: the first amount with the same die grows, or else the first one of the same form. */
function grown (notes, lines, about) {
	const to = notes.length ? grownIn(lines, about) : null;
	const isSameForm = ({value}) => /^\d+d/.test(value) === /d/.test(to) && /^\d/.test(value);
	const die = /d\d+/.exec(to)?.[0];
	const first = to && (notes.find(note => die && isSameForm(note) && die === /d\d+/.exec(note.value)[0]) || notes.find(isSameForm));
	const [before] = first ? first.value.split(" ") : [];
	return notes.map(note => (first && note.value.split(" ")[0] === before ? {...note, value: note.value.replace(before, to)} : note));
}

/** The amounts in the entries of a feature, as notes of the sheet: [{targets, kind, value, condition}]. `about` is the one of text-numbers.js. */
export function momentAmountsIn (entries, about) {
	if (!Array.isArray(entries)) return [];
	const lines = linesIn(entries);
	const notes = grown(lines.flatMap(line => notesOf(line, about)), lines.map(({line}) => line), about);
	return [...new Map(notes.map(note => [`${note.kind} ${note.value} ${lc(note.condition)}`, note])).values()];
}

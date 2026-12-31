// What a text says about the number on the d20 that makes a critical hit, as rules in the form of FLAT_EFFECTS: "Your weapon
// attacks score a critical hit on a roll of 19 or 20", "the number needed for a critical hit is reduced by 1". A sentence with
// another form gives nothing, because it can have a condition that only the player knows.
import {DAMAGE_TYPES, lc} from "../util.js";

const HIT = "(?:criticals?(?: (?:hits?|strikes?))?)";
const SCORES = "(?:(?:can |will |now |also |instead )*(?:scores?|deals?|lands?|makes?)|(?:is|are|counts? as|becomes?)(?: now| considered)?)";
/** Its group is the lowest number: "19 or 20", "18-20", "18, 19, or 20", "19 or higher". */
const NUMBERS = "(?:natural )?(1[0-9]|[2-9])(?:(?: ?(?:[-–—]|to|through|or|and) ?|, (?:1\\d, )*(?:or |and )?)(?:a )?(?:natural )?"
	+ "(?:1\\d|20|higher|above|better|more|greater))+";
/** "on a roll of 19 or 20 on the d20", "at an increased range of 19-20 attack roll results" */
const ON_ROLL = "(?:on (?:an? |any )?(?:(?:d20|attack|unmodified|die|dice|roll) ){0,3}(?:(?:rolls?|results?) (?:of )?)?(?:an? )?"
	+ "|at an (?:increased|expanded) range of )"
	+ `${NUMBERS}(?: on (?:the |a )?(?:d20|die|roll)(?: roll)?| attack roll results)?`;
const REST = "(?:(?: instead| rather)?(?: (?:of|than) (?:only |just )?(?:a |on a )?(?:natural )?20)?)?"
	+ "(?: unless (?:it|the weapon) (?:already )?has a (?:wider|better|larger) range)?"
	+ "(?:, or [^,.]* against [^,.]*)?";

/** Attacks in the words of a text. Its group has the words that `criticalWords` reads. */
const ATTACKS = "((?:all (?:of )?)?(?:your?|the (?:sidekick|character|wearer|wielder|bearer|owner)['’]s) (?:[a-z]+ ){0,4}?(?:attacks|strikes|attack rolls?)"
	+ "(?: (?:with|using|made with|that deals?) [a-z' ,]{3,60}?)?)";
const WITH = "(?:(?: with| using| made with) ([a-z' ,]{3,60}?))?";
/** A name of an item. "Attacks against the target" and "your attacks with a longbow" are none. */
const NAME = "(?:(?!attack|strike|against)[a-z' -]){2,40}";
const ITSELF = `((?:attacks?(?: rolls?)? (?:made |you make )?(?:with|using) )?(?:it|(?:this|the|your) ${NAME}|(?!any|each|all|you)${NAME}))`;
const START = "(?:(?:when(?:ever)? you (?:attack|make an attack(?: roll)?)|when attacking) (?:with|using) ([a-z' ]{3,60}), )?";

const AMOUNT = "(1|2|3|one|two|three)";
const COUNT = {__proto__: null, one: 1, two: 2, three: 3};
const RANGE = "(?:((?:melee |ranged )?(?:weapon |spell )?(?:attack )?)critical (?:hit |threat |strike )?(?:range|threshold)"
	+ "|(?:number|roll|d20 roll|die roll|minimum (?:number|roll)) (?:needed|required|necessary) (?:to (?:score|land|make|get)|for) an? critical(?: hit)?)";
const LOWERS = "(?:increase|expand|extend|widen|improve|reduce|lower|decrease)";
const LESS = `(?:is |are )?${LOWERS}[sd]?(?:ed)?`;

const form = (...parts) => new RegExp(`^${parts.join("")}(?:,? (?:and|but) [^.]*)?$`, "i");

/**
 * [form, groups => rule]. `criticalFrom` is the lowest number, and `criticalLess` how much lower it gets. `criticalFor` has the
 * attacks: {words, type?}, or {isOwn: true} for the item with the text. Without it, all attacks count.
 */
const FORMS = [
	[form(ATTACKS, " ", SCORES, " (?:an? )?", HIT, " ", ON_ROLL, REST), ([words, from]) => ({criticalFrom: Number(from), ...forAttacks(words)})],
	[
		form("(?:an? |attack rolls of |any (?:attack )?roll of )", NUMBERS, "(?: on an attack roll)? (?:is|are|counts?|becomes?) (?:now |also )?",
			"(?:considered |treated )?(?:as )?(?:an? )?", HIT),
		([from]) => ({criticalFrom: Number(from)}),
	],
	[form("an? critical hit (?:now )?occurs ", ON_ROLL), ([from]) => ({criticalFrom: Number(from)})],
	[
		form(START, "you (?:can |now |also )*(?:score|land|deal|make) (?:an? )?", HIT, WITH, " ", ON_ROLL, REST, WITH),
		([before, middle, from, behind]) => ({criticalFrom: Number(from), ...forAttacks(before || middle || behind)}),
	],
	[
		form("(?:the |your )?", RANGE, "(?: (?:for|of|with|on) ([a-z' ,]{3,60}?))? ", LESS, " by ", AMOUNT),
		([kind, words, n]) => ({criticalLess: countOf(n), ...forAttacks(kind || words)}),
	],
	[
		form("you (?:can |now |also )*", LOWERS, " (?:the |your )?", RANGE, " by ", AMOUNT, "(?: (?:for|with|on) ([a-z' ]{3,60}?))?(?:, stacking with [^.]*)?"),
		([kind, n, words]) => ({criticalLess: countOf(n), ...forAttacks(kind || words)}),
	],
	[
		form("(?:the |your )?", RANGE, "(?: (?:for|of|with|on) ([a-z' ,]{3,60}?))? (?:is|becomes|increases to|is increased to) ", NUMBERS),
		([kind, words, from]) => ({criticalFrom: Number(from), ...forAttacks(kind || words)}),
	],
	[form(ITSELF, " ", SCORES, " (?:an? )?", HIT, " ", ON_ROLL, REST), ([, from]) => ({criticalFrom: Number(from), criticalFor: {isOwn: true}})],
];

const countOf = n => COUNT[lc(n)] || Number(n);
const OWN = /\b(?:this|it)\b|\bthat (?!deals?\b)|\bthe (?!same)/i;
const TYPE = new RegExp(`\\b(${DAMAGE_TYPES.join("|")})\\b`, "i");
/** Words for attacks that the app knows. With another word, such as "a longbow", nobody knows which attacks count. */
const KNOWN = /\b(?:all|of|your?|the|a|an|any|and|or|with|using|made|that|deals?|damage|attacks?|rolls?|weapons?|melee|ranged|unarmed|strikes?|spells?|[a-z]+['’]s)\b/gi;

/** {criticalFor} for the words of a text, or an empty object for all attacks. `isUnclear` when a word is not known. */
function forAttacks (words = "") {
	if (!words) return {};
	if (OWN.test(words) && !/['’]s\b/.test(words)) return {criticalFor: {isOwn: true}};
	const type = TYPE.exec(words)?.[1];
	const left = words.replace(TYPE, "").replace(KNOWN, "").replace(/[\s,'’-]/g, "");
	if (left) return {isUnclear: true};
	const isLimited = /\b(?:weapons?|melee|ranged|unarmed|spells?)\b/i.test(words) || type;
	return isLimited ? {criticalFor: {words: lc(words).trim(), ...(type ? {type: lc(type)} : {})}} : {};
}

const NEXT = "(?:, (?:and |or )?| (?:and|or) )(?:an? )?(?:natural )?";
const LIST = new RegExp(`(?<![-–—\\d])\\b1?\\d(?:${NEXT}1\\d){0,8}${NEXT}20\\b`);
/** "On a roll of 7 or 20" names two numbers and not all from 7 on. */
function hasGap (sentence) {
	const numbers = LIST.exec(sentence)?.[0].match(/\d+/g).map(Number) || [];
	return numbers.some((n, i) => i > 0 && n !== numbers[i - 1] + 1);
}

/** "You gain a +3 bonus to attack rolls made with this weapon, and " before the part about critical hits. */
const BEFORE = /^(?:(?!\bcritical)[^.])*,? and (?=(?:your|it|this|attack|attacks|scores?)\b(?:(?! and ).)*\bcritical)/i;
/** A part before with a condition or a time makes the number depend on it. */
const HAS_LIMIT = /\b(?:if|when|while|until|unless|against|during|for|once|after|before|next)\b/i;
/** The sentence from the part about critical hits. "This weapon deals 1d12 damage and scores ..." keeps its subject. */
function rangePart (sentence) {
	const [before] = BEFORE.exec(sentence) || [];
	if (!before || HAS_LIMIT.test(before)) return sentence;
	const rest = sentence.slice(before.length);
	// "a bonus to attack rolls made with this magic weapon and your attacks score ..." speaks of the weapon.
	const isOfWeapon = /^your\b/i.test(rest) && /\bwith this [a-z ]*?(?:weapon|item)\b/i.test(before);
	if (isOfWeapon) return rest.replace(/^your attacks(?= (?:score|are|count))/i, "attacks with this weapon");
	if (!/^scores?\b/i.test(rest)) return rest;
	const subject = /^(?:your attacks? with this [a-z]+|(?:this|the|it)(?: [a-z'-]+){0,3}?(?= (?:is|are|deals?|has|gains?)\b))/i.exec(before)?.[0];
	return subject ? `${subject} ${rest}` : sentence;
}

/** The rule of one sentence without its period, or null. */
export function criticalRangeOf (text) {
	const sentence = rangePart(text);
	const [expr, read] = FORMS.find(([one]) => one.test(sentence)) || [];
	if (expr && hasGap(sentence)) return null;
	const {isUnclear, ...rule} = expr ? read(expr.exec(sentence).slice(1).map(group => group && lc(group))) : {isUnclear: true};
	return isUnclear || (rule.criticalFrom && rule.criticalFrom < 2) ? null : rule;
}

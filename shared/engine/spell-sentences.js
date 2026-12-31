// The sentences about a creature under a spell that the texts of features do not have: "you add 1d4 to your attack rolls",
// "your speed is halved", "your weapon attacks deal an extra 1d6 fire damage". spell-values.js puts the texts into these
// words first. The result has the form of the values in text-states.js. A sentence with another form gives nothing.
import {ABILITY, abilityOf} from "./ability-words.js";
import {TYPES} from "./damage-words.js";
import {advantageOf, rollTargets} from "./text-rolls.js";
import {lc} from "../util.js";

const TYPE = `(?:(${TYPES}) )?`;
/** Dice that an effect can have. */
const DICE = "\\d{0,2}d(?:4|6|8|10|12)";
const SAME_TYPE = "(?: of (?:the same type|(?:the|your) (?:weapon|attack)'s (?:damage )?type)(?: (?:as|dealt by) (?:the|your) (?:weapon|attack))?)?";
const ON_HIT = "(?: (?:on a hit|on hit|when (?:they|it|you) hits?|to (?:any|each|the) (?:target|creature) (?:you|they) hit|if (?:they|it) hits?))?";
const EACH_ROLL = "(?:all (?:of )?|any |each )?(?:of )?(?:your )?";

/** "attack rolls", "AC", "weapon attack rolls": the targets of a number, besides the rolls that text-rolls.js knows. */
const NUMBERS = {
	__proto__: null,
	ac: ["ac"], "armor class": ["ac"],
	"damage rolls": ["damage"], damage: ["damage"], "weapon damage rolls": ["damage"], "damage rolls with weapons": ["damage"],
	attack: ["attack", "spellAttack"], attacks: ["attack", "spellAttack"],
	"weapon attack rolls": ["attack"], "weapon attacks": ["attack"], "spell attack rolls": ["spellAttack"], "spell attacks": ["spellAttack"],
	"spell save dc": ["spellDc"], initiative: ["initiative"], saves: ["save"],
};
/** The sheet has no place for a number on the checks with one ability. */
const canHaveNumber = target => !/^(?:check|attack)\./.test(target) && target !== "deathSave";

/** The targets of "AC, attack rolls, and saving throws", or null when one of them is unknown. */
function targetsOf (text) {
	const parts = lc(text).split(/,? and (?:to )?|, (?:to )?/).map(part => part.replace(/^(?:all (?:of )?|any |the )?(?:your |its |their )?/, ""));
	const found = parts.map(part => NUMBERS[part] || rollTargets(part));
	const all = found.every(Boolean) ? found.flat() : rollTargets(text);
	return all && [...new Set(all)];
}

/** "A bonus to the attack roll" is for one roll only. */
const ONE_ROLL = /^(?:the|that|its|one|an?) [a-z ]*(?:roll|throw|check)$/i;

function changesOf (text, change) {
	if (ONE_ROLL.test(text)) return null;
	const targets = targetsOf(text);
	const isNumber = Number.isInteger(change.value);
	if (!targets || (isNumber ? !targets.every(canHaveNumber) : targets.some(target => target === "ac" || target === "spellDc"))) return null;
	return {changes: targets.map(target => ({target, ...change}))};
}

const form = (...parts) => new RegExp(`^${parts.join("")}$`, "i");
const dice = (count, sides) => `${count || 1}d${sides}`;

/** One more damage roll for melee or ranged attacks, or for all of them. `more` is {note}, see roll-mods.js. */
function moreDamage (kind, text, type, more = {}) {
	const isKind = ["melee", "ranged"].includes(kind);
	return isKind ? {rules: [{attackBoost: {on: {kind}, dice: text, type: type || ""}}]} : {changes: [{target: "damage", dice: text, ...more}]};
}

const COVER = {__proto__: null, half: 2, "three-quarters": 5};

const NAMES = `(?:(?:${ABILITY})(?:-|-based)?(?:,? and |,? or )?)+`;
const ATTACKS_WITH = new RegExp(`^(?:an? )?(?:melee |ranged )?(${NAMES}) attack rolls?$`, "i");
/** "Strength-based attack rolls", or what `rollTargets` knows. */
function rollsOf (text) {
	const [, names] = ATTACKS_WITH.exec(text) || [];
	return names ? names.match(new RegExp(ABILITY, "gi")).map(name => `attack.${abilityOf(lc(name))}`) : rollTargets(text);
}

/** [form of a sentence, groups => values]. The groups are in lower case. */
const FORMS = [
	[
		form("you (?:can |must |also )*(?:roll (?:an? )?(\\d*)d(4|6|8|10|12) and )?",
			"add (?:the (?:number|result) (?:rolled )?|(?:an? )?(\\d*)d(4|6|8|10|12) )to (.{4,120})"),
		([n, sides, count, die, what]) => ((die || sides) ? changesOf(what, {dice: die ? dice(count, die) : dice(n, sides)}) : null),
	],
	[
		form("you (?:must |also )*subtract (?:an? )?(\\d*)d(4|6|8|10|12) from (.{4,120})"),
		([count, die, what]) => changesOf(what, {dice: `-${dice(count, die)}`}),
	],
	[
		form("you (?:gain|have|take|suffer) an? ([+-]\\d{1,2}) (?:bonus|penalty) (?:to|on) (.{2,120})"),
		([value, what]) => changesOf(what, {value: Number(value)}),
	],
	[
		form(EACH_ROLL, "(?:(melee|ranged) )?(?:weapon )?attacks?(?: rolls?)?(?: that you make| you make)? (?:also )?deals? an (?:extra|additional) ",
			`(${DICE}) `, TYPE, "damage", SAME_TYPE, ON_HIT),
		([kind, text, type]) => moreDamage(kind, text, type),
	],
	[
		form("you (?:also )?deal an (?:extra|additional) ", `(${DICE}) `, TYPE,
			"damage (to (?:the|your) (?:target|creature|quarry) )?when(?:ever)? you hit (it )?with an? (?:(melee|ranged) )?(?:weapon )?attack(?: roll)?"),
		([text, type, toTarget, hitsIt, kind]) => moreDamage(kind, text, type, toTarget || hitsIt ? {note: "marked"} : {}),
	],
	[
		form("you make (?:all )?(?:your )?(.{4,80}) (?:with|at) ((?:dis)?advantage)"),
		([what, mode]) => {
			const targets = rollsOf(what);
			return targets && {changes: targets.map(target => ({target, mode}))};
		},
	],
	[form("your (?:walking )?speed is (?:halved|reduced by half)"), () => ({rules: [{speedTimes: 0.5}]})],
	[
		form("your (?:walking )?speed is reduced by (\\d+) feet(?: \\(?to a minimum of \\d+(?: feet)?\\)?)?"),
		([feet]) => ({changes: [{target: "speed", value: 0 - feet}]}),
	],
	[form("your hit point maximum (?:and current hit points )?increases? by (\\d+)"), ([more]) => ({changes: [{target: "hp", value: Number(more)}]})],
	[
		form("you (?:gain|have) (?:the benefits? of )?(half|three-quarters) cover"),
		([cover]) => ({changes: ["ac", "save.dex"].map(target => ({target, value: COVER[cover]}))}),
	],
];

/** "A creature has disadvantage on attack rolls against you": the roll is one of the enemies. */
const AT_PROTECTED = /^(?:made )?against (?:you|targets|the|that|it|him|her|them|affected|warded|creatures (?:in|within|inside))\b/i;
/** Such words behind a condition are about something else. */
const BEHIND = /,? and (?:it|they|when|you|its|your|the)\b.*$| (?:until|for) (?:the|this) (?:spell|duration)\b.*$/i;

/** "attack rolls you make" are all of them. */
const OWN_ROLL = /^(?:that )?(?:you|it|they) makes?$/i;

/** What the player has to know at a roll, or a mode that always counts: "you have advantage on saving throws against spells" */
function noteOf (part) {
	const {mode, targets, condition} = advantageOf(part) || {};
	if (!condition) return null;
	if (OWN_ROLL.test(condition)) return {changes: targets.map(target => ({target, mode}))};
	const isOfEnemies = targets.includes("attack") && AT_PROTECTED.test(condition);
	return isOfEnemies ? null : {notes: [{targets, kind: mode, condition: condition.replace(BEHIND, "")}]};
}

/** The values of one part of a sentence about a creature under a spell, or null. */
export function spellSentence (part) {
	const text = part.replace(/\.$/, "").replace(/[−–]/g, "-");
	for (const [expr, read] of FORMS) {
		const match = expr.exec(text);
		if (match) return read(match.slice(1).map(group => group && lc(group)));
	}
	return noteOf(text);
}

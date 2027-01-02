// How the dice of a spell grow, when only the text says it: "The damage increases by 1d6 for each spell slot level above 1."
// Most spells of the books have a tag for it ({@scaledamage 8d6|3-9|1d6}), and casting.js reads the tag first. Partner
// content and homebrew often have only the words. Words that do not say which dice grow give nothing: the dialog then shows
// the text, and no number is better than a wrong one.
import {DAMAGE_TYPES, lc, stripTags} from "../util.js";
import {sentences} from "./feature-text.js";
import {numberOf} from "./number-words.js";

const DICE = "(\\d{0,2}d\\d{1,3})";
const TYPE = `(?:${DAMAGE_TYPES.join("|")})`;
const TYPES = `${TYPE}(?: damage)?(?:(?:,|,? and|,? or) (?:the )?${TYPE}(?: damage)?){0,3}`;
const LAST_SLOT = 9;

/** What grows: "the damage", "both the initial and later damage", "the amount of fire damage dealt". */
const DAMAGE = new RegExp("^(?:the |its |this |all )?(?:spell's |base |total |overall |amount of )*(?:the )?"
	+ `(?:(?<first>initial|starting|first|primary) )?(?:(?<extra>extra|additional|bonus) )?(?:(?<types>${TYPES}) ?)?(?:damage)?(?: rolls?)?`
	+ "(?: (?:dealt|it deals|the spell deals|of the spell|dealt by (?:the|this) spell|of this spell))?(?<choice> \\(your choice\\))?$");
const LATER = "initial and (?:the )?(?:later|subsequent|additional|secondary|ongoing|recurring)";
const ALL_DAMAGE = new RegExp(`^(?:both |all )(?:of )?(?:the )?(?:spell's )?(?:damage(?: rolls?| types?)?|${LATER} damage)$`
	+ `|^(?:the )?damage \\((?:both )?${LATER}\\)$|^(?:the )?${LATER} damage$|^(?:the )?base damage and (?:the )?maximum damage$`);
/** "the damage you take and the extra damage your spells deal": clear when the spell has two kinds of damage. */
const TWO_DAMAGES = /^(?:the )?(?:[a-z]+ )?damage [a-z' ]{3,40} and the (?:[a-z]+ )?damage [a-z' ]{3,40}$/;
/** "the damage at the start of each of its turns" */
const DAMAGE_AT_TURN = /^(?:the )?damage (?:dealt |taken )?at the (?:start|end) of [a-z' ]{3,50}$/;
/** "the damage reduction", "the amount of damage the airbag absorbs" */
const REDUCTION = /^(?:the )?(?:(?:amount of )?damage reduction|amount of damage [a-z' ]{3,30} absorbs|reduction)$/;
const DAMAGE_OR_REDUCTION = /^(?:the )?(?:(?:extra|additional) )?damage or (?:the )?reduction in damage$/;
/** "the aegis's hit points" */
const POOL = /^(?:the )?[a-z]+'s? hit points$/;
/** "the damage dealt by the blade": other words are clear when the spell has one damage only. */
const ANY_DAMAGE = /^(?:the |its )?[a-z' ]{0,40}\bdamage\b[a-z' ]{0,60}$/;
const OTHER_DAMAGE = /\b(?:reduc|absorb|block|prevent|resist|redirect|negat|you take|radius|size|slam|minion|(?:its|their|his|'s|weapon|creature|s') attacks\b|maximum)/;
const HEALING = /^(?:the )?(?:amount of |additional |extra )*(?:healing(?: done)?|hit points (?:regained|recovered|restored|healed)|(?:number of )?hit points (?:you|it|they|the target|a creature|each creature|creatures) (?:regains?|recovers?))$/;
const BOTH = /^(?:the |both (?:the )?)?(?:damage and healing|healing and damage|damage and hit points regained|hit points regained (?:or|and) damage dealt)$/;

const TEMPORARY = /^(?:the )?(?:(?:amount|number) of )?temporary hit points(?: (?:gained|granted|you gain(?: from this spell)?|it gains|the target gains))?$/;

const MORE = `(?:an? )?(?:additional |extra )?${DICE}(?: (?:extra |additional )?(${TYPE}))?(?: damage)?(?: each)?`;
/** "the damage you take and the extra damage your spells deal both increase by 1d6" */
const BOTH_GROW = new RegExp(`(?:^|, )(the damage [^.,:]{3,90}?) both increase by ${MORE}`);
/** "the fire damage increases by 1d6" */
const GROWS_BY = new RegExp("(?:^|, (?:and )?| and |: )(both [^.,:]{3,80}?|(?:all )?(?:(?!, | and (?:the|its) [a-z ]{3,40} increases?)[^.:]){3,90}?)"
	+ ` (?:(?:both|each|also) )?increases? by ${MORE}`, "g");
/** "the target gains an additional 1d10 temporary hit points", "gains 1d10 additional temporary hit points" */
const GAINS_MORE = new RegExp(`\\bgains? (?:an (?:additional|extra) ${DICE}|${DICE} additional) temporary hit points\\b`);
/** "the spell deals an additional 1d8 fire damage for each slot level", "the target regains an additional 1d8 hit points" */
const DEALS_MORE = new RegExp("\\b(?:(?:the (?:spell|bolt|attack)|it|you) deals?|(?:each |the |a )?(?:creature|target)s? takes?)"
	+ ` an (?:additional|extra) ${DICE} (?:(${TYPE}) )?damage\\b`);
const HEALS_MORE = new RegExp(`\\b(?:regains?|restores?) (?:an (?:additional|extra) ${DICE}|${DICE} additional) hit points\\b`);
/** "increase the lightning and force damage by 1d8", "You increase the size by 20 feet, and the damage by 2d8" */
const YOU_INCREASE = new RegExp(`\\bincrease (?:[^.:]{1,90}, and )?(the [^.,:]{3,60}?) by ${MORE}`);
const EACH_LEVEL = new RegExp("\\b(?:for (?:each|every)|foreach|per) (?:(two|three|2|3) )?(?:spell )?(?:slots?(?: levels?)?|levels?)(?: you use)?"
	+ " (?:above|beyond|higher than)"
	+ " (?:level )?(\\d)(?:st|nd|rd|th)?\\b");

/** "using a 5th- or 6th-level spell slot", "using a spell slot of 7th level or higher", "a level 5-6 spell slot" */
const SLOTS = [
	/\b(\d)(?:st|nd|rd|th)?(?:-| )?(?:level)?(?:,? or |-| to )(\d)(?:st|nd|rd|th)?(?:-| )level (?:spell )?slot\b/,
	/\blevel (\d)(?:-| or | to )(\d) (?:spell )?slot\b/,
	/\b(?:spell )?slot of (?:level )?(\d)(?:st|nd|rd|th)?(?: level)?( or higher)?\b/,
	/\blevel (\d)(\+) (?:spell )?slot\b/,
	/\b(\d)(?:st|nd|rd|th)(?:-| )level( or higher)? (?:spell )?slot\b/,
];
const INCREASES_TO = new RegExp(`(?:^|, (?:and )?| and )((?:the |its |this |all )?[a-z' ]{3,50}?) increases? to ${DICE}\\b`);

const plain = text => lc(stripTags(text)).replace(/[’‘]/g, "'").replace(/[‑–]/g, "-").replace(/[.!]+$/, "");
const full = dice => (dice.startsWith("d") ? `1${dice}` : dice);
const facesOf = dice => /d(\d+)/.exec(dice)?.[1];

/** A check for the rolls that the words name, or null: rolls => the ones that grow. */
function rollsNamed (words, more) {
	// "If you roll a 6 on a d6" names a die and no damage.
	const isDamage = ({kind, expression, isGrowth}) => kind === "damage" && !isGrowth && !expression.startsWith("d");
	const isHealing = ({kind}) => kind === "heal";
	if (HEALING.test(words)) return rolls => rolls.filter(isHealing);
	if (REDUCTION.test(words)) return rolls => rolls.filter(({isReduction}) => isReduction);
	if (DAMAGE_OR_REDUCTION.test(words)) return rolls => rolls.filter(roll => isDamage(roll) || roll.isReduction);
	if (POOL.test(words)) return rolls => rolls.filter(({kind, isPool}) => kind === "other" && isPool);
	if (DAMAGE_AT_TURN.test(words)) return rolls => rolls.filter(roll => isDamage(roll) && roll.isLater);
	if (TWO_DAMAGES.test(words)) return rolls => (rolls.filter(isDamage).length === 2 ? rolls.filter(isDamage) : []);
	if (BOTH.test(words)) return rolls => [...rolls.filter(isDamage), ...rolls.filter(isHealing)];
	if (ALL_DAMAGE.test(words)) return rolls => rolls.filter(isDamage);
	if (TEMPORARY.test(words)) return rolls => rolls.filter(({kind}) => kind === "temporary");
	const found = DAMAGE.exec(words)?.groups;
	if (!found || !(/damage/.test(words) || found.types)) {
		if (!ANY_DAMAGE.test(words) || OTHER_DAMAGE.test(words)) return null;
		return rolls => (rolls.filter(isDamage).length === 1 ? rolls.filter(isDamage) : []);
	}
	const types = found.types?.match(new RegExp(TYPE, "g"));
	return rolls => {
		const all = rolls.filter(roll => isDamage(roll) && (!types || types.includes(roll.type)) && (!found.extra || roll.isExtra));
		if (found.first) return all.slice(0, 1);
		// "The damage" of a spell that only heals is a slip of the book.
		if (!all.length && !types && !found.extra && !rolls.some(isDamage)) return rolls.filter(isHealing).length === 1 ? rolls.filter(isHealing) : [];
		if (types || all.length < 2) return all;
		// "The damage" of a spell with more than one damage is clear only when one of them has such a die.
		const alike = all.filter(({expression}) => facesOf(expression) === facesOf(more));
		if (new Set(alike.map(({expression, type}) => `${expression} ${type}`)).size === 1) return alike;
		// The player picks one of the effects in a list, so the damage of each one grows. The damage outside of the list is the main one.
		const main = alike.filter(({isOption}) => !isOption);
		if (!main.length) return alike;
		return main.length === 1 ? main : [];
	};
}

/** The slot levels that a step of the growth needs. */
function levelsOf ([, step, above]) {
	const size = numberOf(step) || 1;
	return Array.from({length: Math.floor((LAST_SLOT - above) / size)}, (_, i) => Number(above) + (size * (i + 1)));
}

/** The levels of "using a 5th- or 6th-level spell slot", or null. */
function slotsOf (line) {
	const found = SLOTS.map(form => form.exec(line)).find(Boolean);
	if (!found) return null;
	const [, from, to] = found;
	return {from: Number(from), until: /^\d$/.test(to) ? Number(to) : to ? LAST_SLOT : Number(from)};
}

function rulesOfLine (line) {
	const each = EACH_LEVEL.exec(line);
	if (each) {
		const levels = levelsOf(each);
		const rules = [...line.matchAll(GROWS_BY)].map(([, words, more, type]) => {
			const subject = words.replace(/^.*\b(?:or higher|slot),? /, "").replace(/^(the damage) and (?:the )?(?:radius|range|size|area)\b.*$/, "$1");
			const named = type && /\bdamage$/.test(subject) && !new RegExp(TYPE).test(subject) ? subject.replace(/damage$/, `${type} damage`) : subject;
			return {levels, more: full(more), pick: rollsNamed(named, more), either: /\(your choice\)/.test(words)};
		});
		const [, two, byBoth] = BOTH_GROW.exec(line) || [];
		if (byBoth && TWO_DAMAGES.test(two)) return [{levels, more: full(byBoth), pick: rollsNamed(two, byBoth)}];
		const [, grows, by] = YOU_INCREASE.exec(line) || [];
		if (by) rules.push({levels, more: full(by), pick: rollsNamed(grows, by)});
		const deals = DEALS_MORE.exec(line);
		if (deals) rules.push({levels, more: full(deals[1]), pick: rollsNamed(`the ${deals[2] ? `${deals[2]} ` : ""}damage`, deals[1])});
		const [, heals, healsToo] = HEALS_MORE.exec(line) || [];
		const [, gains, gainsToo] = GAINS_MORE.exec(line) || [];
		if (gains || gainsToo) rules.push({levels, more: full(gains || gainsToo), pick: rollsNamed("temporary hit points")});
		if (heals || healsToo) rules.push({levels, more: full(heals || healsToo), pick: rollsNamed("the healing")});
		return rules.filter(({pick}) => pick);
	}
	const slots = slotsOf(line);
	const [, words, to] = (slots && INCREASES_TO.exec(line)) || [];
	const pick = words && rollsNamed(words, to);
	return pick ? [{...slots, becomes: full(to), pick}] : [];
}

const isTagged = text => /\{@scale(?:damage|dice) /.test(text);

/**
 * What the sentences about a higher slot say, without the ones that have a tag: {levels, more, pick, either} for dice that
 * come on top at each of the `levels`, or {from, until, becomes, pick} for new dice. `pick` gives the rolls that grow.
 */
export function growthInText (texts) {
	return texts.flatMap(text => sentences(text)).filter(line => !isTagged(line)).flatMap(line => rulesOfLine(plain(line)));
}

// ---------- Cantrips ----------

const STEP = new RegExp(`\\b(?:(\\d{1,2})(?:st|nd|rd|th) level|(?<=\\blevels? (?:[^.]{0,40} )?)(\\d{1,2})) \\(${DICE}(?:, ${DICE})?(?: each)?\\)`, "g");
const OF_CANTRIP = /^(?:(?:at higher levels[:.]? )?)((?:the|this|its|both) (?:(?! increases? )[^.,:]){3,70}?)(?: each)? increases?(?: by\b| when you reach)/;
/** "the attack deals extra fire damage when you reach levels 5 (1d6)" */
const EXTRA_LATER = new RegExp(`\\bdeals (?:an )?extra ((?:${TYPE} )?damage) when you reach\\b`);

/**
 * The dice of a cantrip for the levels of a character: "The damage increases by 1d6 when you reach 5th level (2d6), ...".
 * {steps, second?, pick}, and `second` has the dice of the second roll: "(2d8, 2d4)". `pick` gives the
 * rolls that grow. {steps, label} for damage that only starts at a later level.
 */
export function cantripGrowth (texts) {
	for (const line of texts.flatMap(text => sentences(text)).map(plain)) {
		const found = [...line.matchAll(STEP)].map(([, ordinal, number, ...dice]) => [Number(ordinal || number), dice.filter(Boolean).map(full)]);
		if (found.length < 2) continue;
		const stepsOf = n => Object.fromEntries(found.map(([level, dice]) => [level, dice[n]]));
		const steps = stepsOf(0);
		if (found.every(([, dice]) => dice.length === 2)) return {steps, second: stepsOf(1), pick: rolls => cantripRolls("both", rolls)};
		const [, later] = EXTRA_LATER.exec(line) || [];
		if (later) return {steps, label: `extra ${later}`};
		const [, words] = OF_CANTRIP.exec(line) || [];
		if (words) return {steps, pick: rolls => cantripRolls(words, rolls)};
	}
	return null;
}

/** The rolls of a cantrip that grow. "Both" are all of them, other words mean the first one. */
function cantripRolls (words, rolls) {
	const ofKind = kind => rolls.filter(roll => roll.kind === kind);
	if (/\btemporary hit points\b/.test(words)) return ofKind("temporary").slice(0, 1);
	if (/^both\b/.test(words)) return ofKind("damage");
	return /\b(?:damage|healing)\b/.test(words) ? rolls.filter(({kind}) => kind === "damage" || kind === "heal").slice(0, 1) : [];
}

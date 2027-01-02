// The bonus that a text gives only for a moment or for some rolls: "When you fail an ability check, you can roll 1d10 and
// add the number rolled to the check", "You gain a +2 bonus to AC against that attack". The sheet cannot know when that
// is, so it shows the bonus with its number as a note, and the player decides. Bonuses that always count, or that a switch
// turns on, belong to text-effects.js and text-states.js, and this module leaves them out.
import {MAX_DEPTH, allTexts, sentences} from "./feature-text.js";
import {NEXT, WHEN, inWords, rollsIn} from "./roll-hints.js";
import {sentenceValues} from "./sentence-values.js";
import {plain} from "./state-words.js";
import {amountIn} from "./text-numbers.js";
import {rollsOf} from "./text-rolls.js";
import {lc} from "../util.js";

/** Somebody else has the bonus, or the sentence is about a DC. */
const HELPER = "(?:beast|drake|homunculus|companion|servant|spirit|defender|mount|familiar|cannon|steed)";
const OF_OTHERS = new RegExp(`\\byour (?:[a-z]+ ){0,2}${HELPER} (?:also )?(?:gains?|has|adds?|can add)\\b|`
	+ "\\b(?:its|their|the (?:target|creature|ally|beast|drake|homunculus|companion|servant|spirit)(?:'s)?) "
	+ "(?:ac|armor class|speed|attack|roll|check|sav)"
	+ "|\\b(?:the|that|each|an?) (?:target|creature|ally|beast|companion|willing creature)"
	+ "[^,.]{0,40} (?:gains?|has|can add|adds|can roll|rolls)\\b|\\b(?:they|it) (?:can |also )?(?:gains?|have|has|adds?|rolls?)\\b"
	+ "|\\b(?:an?|another|the|that|each|one) (?:[a-z]+ ){0,3}(?:creature|ally|target|enemy)\\b[^.,]{0,60} (?:makes|fails|is about to make|would make) "
	+ "|\\b(?:beast|companion|drake|servant|homunculus|defender|cannon)'s\\b|^(?:the drinker|for example|each|undead)\\b|\\bcreatures? of your choice\\b");
/** Another ability for an attack, or the skills of a choice, such as "either of the chosen proficiencies". The builder has both. */
const READ_ELSEWHERE = new RegExp("\\binstead of (?:your )?(?:strength|dexterity)\\b|\\bmodifier to the attack and damage rolls\\b[^.]*\\bas normal\\b"
	+ "|\\bdoubled? [^.]*\\b(?:uses? (?:either|any|both) of|with (?:it|them|that skill|either)|those (?:skills|proficiencies)|chosen|uses [a-z]+$)"
	+ "|\\bexpertise\\b");
/** Without such words, the bonus lasts, and another module reads it or misses it. */
const MOMENT = new RegExp("\\b(?:when|whenever|if|until|once|after|before|against|reaction|expend|spend|roll|rolled|during|next|unless"
	+ "|made|make|that|to|while|bonus action|for \\w+ (?:minutes?|hours?|rounds?))\\b");

// ---------- The amount ----------

const ROLLED = new RegExp("^(?:the (?:number|amount|total|result)s?(?: (?:you )?(?:rolled|roll))?(?: on the (?:die|dice|d\\d+))?"
	+ "(?: of (?:the|that|your) (?:roll|die))?|the roll|its (?:result|number)|that number|it|(?:both|the|that) (?:dice|die))(?= |$)");
const DICE = /\b(\d{0,2}d\d{1,3})\b/g;
const withCount = dice => (dice.startsWith("d") ? `1${dice}` : dice);

/** The one die with a name that the words have, such as "one Superiority Die" or "use of Bardic Inspiration". */
function dieOf (words, {owner}) {
	const found = owner.dice.filter(({name}) => [`${name} die`, `${name} dice`, `${name} inspiration`].some(text => words.includes(text)));
	if (new Set(found.map(({value}) => value)).size !== 1) return null;
	// "a roll of your Fisticuffs die" is all of 2d6, and "one Sneak Attack die" is one of them.
	const isWhole = found.some(({name}) => words.includes(`your ${name} die`));
	return isWhole ? withCount(found[0].value) : found[0].value.replace(/^\d+(?=d)/, "1");
}

const NAMED_DIE = /\b((?:one|an?|your|the) (?!damage\b|hit\b)[a-z']+(?: [a-z']+)? die)\b/;
/**
 * The roll that "the number rolled" means: the last one that the words before it name. A die without a known size is the
 * one in its words.
 */
export function rolledIn (before, about) {
	for (const words of before) {
		const dice = [...words.matchAll(DICE)].filter(([, roll]) => roll !== "d20").at(-1)?.[1];
		const found = dice ? withCount(dice) : dieOf(words, about);
		if (found) return found;
	}
	return before.map(words => NAMED_DIE.exec(words)?.[1]).find(Boolean) || null;
}

/** An amount that only the player knows, such as "your shield's AC bonus" or "the Piercing damage dealt". */
const IN_WORDS = /^((?:your|the|half|twice|one|an?|\d+) [a-z' -]{3,50}?)(?= to |[,.;:(]|$)/;
const inItsWords = words => {
	const [, amount] = IN_WORDS.exec(words) || [];
	return amount && !/\b(?:bonus|number|die|dice|roll|rolled|result)$/.test(amount.replace(/\b(?:ac|damage) bonus$/, "")) ? amount : null;
};

/** The amount at the start of the words: "+3", "1d8", or null. `before` are the words before it, the nearest first. */
function amountOf (words, before, about) {
	const shown = /^the number on the (d\d{1,3})\b/.exec(words);
	if (shown && shown[1] !== "d20") return withCount(shown[1]);
	if (ROLLED.test(words)) return rolledIn(before, about);
	const number = /^\+?(\d{1,2})(?= |$)/.exec(words);
	if (number) return `+${number[1]}`;
	const dice = /^(?:an? |one |the )?(?:roll of (?:an? )?)?(\d{0,2}d\d{1,3})(?= |$)/.exec(words);
	if (dice) return withCount(dice[1]);
	const die = /^(?:an?|one|the|your|that)(?: [a-z']+){1,3} (?:die|dice)\b(?: roll)?/.exec(words);
	return (die && dieOf(die[0], about)) || (die ? null : amountIn(words, about)) || inItsWords(words);
}

// ---------- What gets the bonus ----------

/** "the check", "that roll", "it": the sentence says before which roll it is. */
const THE_ROLL = /^(?:the|that|this|your)?(?: (?:triggering|failed|ability|d20|total|same))*(?: (?:check|roll|save|saving throw|attack roll|attack|d20 test|total|result|test|d20))(?:'s (?:roll|total|result))?$|^it$/;
const MADE_ROLL = "\\b(?:make|making|made|fail|failed|failing|roll|rolling|miss|miss with|succeed on|for|on|to|with|by)(?: on)? (?:an?|your|any|one) "
	+ "([^.;]{0,160}?(?:checks?|saving throws?|saves?|attack rolls?|attacks?(?! rolls?\\b)|d20 tests?|initiative rolls?))\\b(?! or an? )";
/** The whole list of rolls first, then its first one. */
const MADE = [new RegExp(`${MADE_ROLL}(?!, [a-z ]{5,30}, or |,? or (?:ability|saving))`, "g"), new RegExp(MADE_ROLL, "g")];
const AC = /^(?:your |its )?(?:ac|armor class)\b/;
const SPEED = /^(?:your )?(?:walking |base )?(?:movement )?speed\b/;
const REACH = /^(?:your )?reach\b/;
const INITIATIVE = /^(?:your |the )?initiative(?: (?:rolls?|checks?))?$/;

/** "Intelligence (History) check or a Wisdom (Insight) check" as a list with one "check" at its end. */
const asList = rolls => rolls.replace(/ (?:checks?|saving throws?) or an? (?=[^,]*(?:check|saving throw)s?$)/g, " or ")
	.replace(/,? or an? /g, " or ").replace(/, an? /g, ", ");

const AND_WHENEVER = /\bwhenever\b.* and whenever\b/;

const rollsMade = (words, form) => [...words.matchAll(form)].reverse()
	.map(([, roll]) => rollsIn(asList(roll).replace(/\b(?:melee |ranged |weapon )*attacks?$/, "attack roll"))).filter(Boolean);

/** The rolls that the words before name: "when you make a Charisma check". */
function madeIn (before) {
	for (const words of before) {
		if (/\broll(?:ing)?(?: for)? initiative\b/.test(words)) return {targets: ["initiative"]};
		const made = MADE.map(form => rollsMade(words, form)).find(rolls => rolls.length) || [];
		// "Whenever you make a saving throw and whenever you make an ability check, add 1d6" counts for both.
		if (made.length > 1 && AND_WHENEVER.test(words)) return {targets: [...new Set(made.flatMap(({targets}) => targets))].reverse()};
		if (made.length) return made[0];
		if (/\b(?:miss|missed)\b[^.]*\battack\b|\battack\b[^.]*\bmiss(?:es)?\b/.test(words)) return {targets: ["attack", "spellAttack"]};
	}
	return null;
}

const GENERIC = [[/\bcheck$/, ["check"]], [/\bsav(?:e|ing throw)$/, ["save"]], [/\battack(?: roll)?$/, ["attack", "spellAttack"]]];

/** {targets, kindOf?} of the words, or null. */
function targetOf (written, before) {
	const words = written.replace(/^(?:both|one|each of|any of|all of) /, "").replace(/^(?:an?|any) (?=next\b)/, "").trim();
	if (AC.test(words)) {
		const [, others] = /^,? and (?:your )?(.+)$/.exec(words.replace(AC, "")) || [];
		const more = others ? targetOf(others, before) : null;
		return {targets: ["ac", ...(more?.targets || [])], isWhole: words.replace(AC, "") === "" || Boolean(more?.isWhole)};
	}
	if (SPEED.test(words)) return {targets: ["speed"], isWhole: words.replace(SPEED, "") === ""};
	if (INITIATIVE.test(words)) return {targets: ["initiative"], isWhole: true};
	if (THE_ROLL.test(words)) {
		const targets = madeIn(before)?.targets || GENERIC.find(([form]) => form.test(words))?.[1];
		return targets ? {targets, isWhole: true} : null;
	}
	const rolls = rollsIn(words) || rollsIn(words.replace(/^(?:the|that|this|your) /, ""));
	return rolls ? {...rolls, isWhole: true} : null;
}

/** The longest start of the words that names what gets the bonus: {targets, kindOf, behind}, or null. */
function longestTarget (words, before) {
	const ends = [...words.matchAll(WHEN)].map(({index}) => index);
	const joins = [...words.matchAll(/,? (?:and|or|but|equal|up|by|potentially|possibly|as well|as an?|without)\b|,|;/g)].map(({index}) => index);
	for (const end of [...new Set([words.length, ...ends, ...joins])].sort((a, b) => b - a)) {
		const found = targetOf(words.slice(0, end), before);
		if (found?.isWhole) return {...found, behind: words.slice(end)};
	}
	return null;
}

// ---------- The sentences ----------

/** [form, which group has the amount, which one has the target]. The amount of the first one can stand behind the target. */
const BONUS = /\b(?:an? |the )?(?:additional |extra )?(?:(\+\d{1,2}|\d{0,2}d\d{1,3}) )?(?:cumulative )?bonus (?:of (\+?\d{1,2}|\d{0,2}d\d{1,3}) )?(?:to|on) (.+)$/;
const ADD = /\badd(?:ing)? (.{1,120}?) to (.+)$/;
const GROWS = /\b(?:your|(?=increase your)increase your) ((?:walking |base )?speed|ac|armor class|reach)(?: with (?:your )?[a-z ]{3,30}?)?(?:(?: also| is)? increase[sd]?|(?<=\bincrease your (?:walking speed|speed|ac|armor class|reach))) by (?:an additional )?(.+)$/;
const REACH_GREATER = /\byour reach is (\d+) feet greater\b(.*)$/;
/** "equal to your Charisma modifier until the start of your next turn" */
const AFTER_AMOUNT = / (?:until|while|when|if|as long as|against|for (?:the next|\w+) (?:minutes?|hours?|rounds?|turn))\b.*$/;
const EQUAL = /,? (?:that is |which is )?(?:equal to|equaling|equals) (.+)$/;

/** The amount and the target of a sentence: {value, targets, kindOf, behind, start}, or null. */
function bonusIn (line, before, about) {
	const from = index => [line.slice(0, index), ...before];
	const reach = REACH_GREATER.exec(line);
	if (reach) return {value: `+${reach[1]}`, targets: ["reach"], behind: reach[2], start: line.slice(0, reach.index)};
	const grows = GROWS.exec(line);
	if (grows) {
		const value = amountOf(grows[2].replace(/^(?:an amount|a number)(?: of feet)? equal to /, ""), from(grows.index), about);
		const targets = [SPEED.test(grows[1]) ? "speed" : REACH.test(grows[1]) ? "reach" : "ac"];
		const behind = grows[2].replace(/^\+?\d*(?:d?\d+)(?: (?:feet|foot|ft\.?))?/, "");
		return value && {value, targets, behind: /^\+?\d/.test(grows[2]) ? behind : "", start: line.slice(0, grows.index)};
	}
	const bonus = BONUS.exec(line);
	const [, first, second, words = ""] = bonus || [];
	const equal = EQUAL.exec(words);
	const amount = first || second;
	if (amount || equal) {
		const rest = equal && !amount ? words.slice(0, equal.index) : words;
		const target = longestTarget(rest, from(bonus.index));
		const value = target && (amount ? amountOf(amount, [], about) : equal && amountOf(equal[1], from(bonus.index), about));
		const [until = ""] = (!amount && AFTER_AMOUNT.exec(equal[1])) || [];
		return value ? {value, ...target, behind: target.behind + until, start: line.slice(0, bonus.index)} : null;
	}
	const added = ADD.exec(line);
	if (!added) return null;
	const target = longestTarget(added[2], from(added.index));
	const value = target && amountOf(added[1], from(added.index), about);
	return value ? {value, ...target, start: line.slice(0, added.index)} : null;
}

/** The words in front of the sentence that say when it counts. A comma can also stand in a list: "a Strength, Dexterity, or Wisdom check". */
const LEAD = "^(?:(?:starting|beginning) at [^,]{3,20}, |(?:in addition|additionally|also|finally|moreover|furthermore), |[^.]{3,120}: )?";
const CLAUSE = "((?:if|when|whenever|while|once|for|during|until|as long as|on a|immediately after|after|against|within|at the (?:start|end) of|on your)\\b"
	+ "(?:\\([^)]*\\)|[^(]){4,}?),?";
const GOES_ON_WITH_YOU = "(?<!\\b(?:creature|enemy|ally|target|attacker|one|object|effect)) you (?:can|may|immediately|gain|have a)\\b";
const WHEN_FIRST = [
	new RegExp(`${LEAD}${CLAUSE} *(?=, (?:you|your|roll|add|gain|spend|expend)\\b|${GOES_ON_WITH_YOU})`),
	new RegExp(`${LEAD}${CLAUSE} *(?=,(?! (?:an?|or|and) )|$)`),
];
/** "When you do so" is about the sentence before it. */
const SAYS_NOTHING = new RegExp("^(?:when|if|once) you do(?: so| this)?$|^for example\\b"
	+ "|^(?:when|once) you (?:choose|reach|gain|take|select|learn|adopt)\\b.*\\b(?:archetype|creed|levels?|feature|feat|subclass|tradition"
	+ "|oath|college|maneuver)\\b");
/** Such a sentence says something new, so the clause of the sentence before it does not count for it. */
const SAYS_MORE = /^(?:in addition|additionally|also|finally|moreover|furthermore|further)\b/;
function clauseIn (words) {
	const clause = WHEN_FIRST.map(form => form.exec(words)?.[1]).find(Boolean);
	return clause && !SAYS_NOTHING.test(clause) ? clause : null;
}

/** Words of a text in small letters as the text has them, with a small letter at the start. */
function asWritten (words, texts) {
	const text = texts.find(one => lc(one).includes(words));
	if (!words || !text) return words;
	const at = lc(text).indexOf(words);
	return inWords(text.slice(at, at + words.length));
}

/** Behind such words, the sentence gives something else. */
const NEXT_RULE = new RegExp("^ and (?!damage\\b).*$|, and (?![a-z-]+ properties\\b).*$|, (?:you )?(?:have|has|gain)\\b.*$|,? but\\b.*$"
	+ "|,? and (?:have|has|proficiency|resistance|advantage|disadvantage|opportunity)\\b.*$");

/** Words behind the roll that do not say when the bonus counts. */
const SAYS_NO_TIME = /^you (?:make|made)$|^instead of your normal proficiency bonus$|^than normal(?:, )?|^of (?:the|your) check(?:, )?|,$/g;

/** "You can add 1d4 to one roll, and you can do so after seeing the d20 roll but before the effects of the roll are resolved" */
const DO_SO = /, and you can do so ((?:after|before) .+)$/;

/** "You can reference the book whenever you make an Intelligence check to recall lore. When you do so, ..." */
const AFTER_ACT = /^you can [^,.]{3,60} (whenever you [^.]{5,160})$/;

/** The words of the condition: what stands behind the roll, then the clause of the sentence or of the one before it. */
function conditionOf ({kindOf, behind, start}, before, texts) {
	const tail = behind.replace(EQUAL, "").replace(NEXT_RULE, "").replace(/,? (?:potentially|possibly)\b.*$|, which\b.*$/, "").replace(NEXT, "")
		.replace(/^[, ]+/, "").replace(SAYS_NO_TIME, "").trim();
	const own = clauseIn(start) || DO_SO.exec(behind)?.[1] || null;
	const named = /^(?:when|if) you do(?: so)?,/.test(start) ? AFTER_ACT.exec(before[0])?.[1] : null;
	const first = own || named || (SAYS_MORE.test(start) ? null : before.slice(0, 2).map(clauseIn).find(Boolean)) || "";
	return [[kindOf, asWritten(tail, texts)].filter(Boolean).join(" "), asWritten(first, texts)].filter(Boolean).join(", ");
}

/** The sentences say the same as another module already reads. */
const isLasting = line => Boolean(sentenceValues(line)) || Boolean(rollsOf(plain(line)));

/** "a +2 bonus to your AC or a +4 bonus to that saving throw" has two of them. */
const ONE_MORE = /,? (?:and|or) (?=an? (?:\+\d{1,2}|\d{0,2}d\d{1,3}) bonus )/;
/** "The bonus equals your Intelligence modifier" goes on with the sentence before it. */
const CONTINUES = /^(?:the|this) bonus (?:equals|is equal to) /;
const SPEED_FOR_NOW = /\byou (?:also )?(?:have|gain) (an? (?:flying|fly|climbing|climb|swimming|swim|burrowing|burrow) speed (?:of \d+ feet|equal to (?:twice |half )?your (?:walking |current )?speed))(?= |$|,)(.*)$/;

/** "Your proficiency bonus is doubled for any Persuasion check you make", "... is doubled if it applies to the check" */
const DOUBLED = /\bproficiency bonus is (?:now |instead |also )?doubled (?:for|on|with) (.+)$|\bdouble your proficiency bonus (?:when (?:you make|making)|for|on|to) (.+)$/;
const DOUBLED_FOR_IT = /\bproficiency bonus is doubled if it applies to (?:the|that) (?:check|roll)$/;

/** "+2 bonus to the saving throws of your twin" */
const OF_SOMEONE = /^ ?of (?:your|an?|another|each|any|all|the|that) (?!choice\b)/;

const noteOf = (found, condition) => ({...found, condition: condition || null, ...(condition ? {} : {isOpen: true})});

/** "You can expend one use of your Channel Divinity and give that roll a +10 bonus" */
const GIVES_ROLL = /\bgive (?:that|the) roll an? (\+\d{1,2}|\d?d\d{1,2}) bonus\b/g;
/** "When you or a creature within 30 feet of you misses with an attack roll": the character has it too. */
const YOU_OR_OTHERS = /\byou or (?:an?|another|one) (?:ally|creature)[^,.]{0,40}? (miss|fail|make)(?:s|es)?\b/g;

/** "You take a -5 penalty to Dexterity (Stealth) checks". A lower attack roll for more damage is a switch of attack-boosts.js. */
const PENALTY = /(?<!\bchoose to )\b(?:take|suffer|have|gain) an? [-\u2013\u2212](\d{1,2}) penalty (?:to|on) /;
const WITH_PENALTY = /\byou (?:also )?(?:take|suffer|have|gain) an? [-\u2013\u2212]\d|, and (?:also )?(?:take|suffer|have) an? [-\u2013\u2212]\d/;

/** The notes of one sentence. `before` are the sentences before it, the nearest first. */
function notesOf (written, earlier, next, about) {
	if (PENALTY.test(lc(written))) {
		if (!WITH_PENALTY.test(lc(written))) return [];
		// The same words with a bonus. Another bonus of the sentence does not count, because nobody can say which one is the penalty.
		const asBonus = notesOf(lc(written).replace(PENALTY, "gain a +$1 bonus to "), earlier, null, about).filter(({kind}) => kind === "bonus");
		return asBonus.length === 1 ? [{...asBonus[0], kind: "penalty"}] : [];
	}
	const clean = text => lc(text).replace(/[’‘]/g, "'").replace(/[.!]+$/, "")
		.replace(/(?<=\+\d{1,2}) to (?=(?:your )?(?:ac|armor class|speed)\b)/g, " bonus to ")
		.replace(GIVES_ROLL, "gain a $1 bonus to the roll").replace(YOU_OR_OTHERS, "you $1");
	const line = clean(written);
	if (!/\byour?\b|\badd\b/.test(line) || OF_OTHERS.test(line) || !MOMENT.test(line) || READ_ELSEWHERE.test(line) || isLasting(written)) return [];
	const before = earlier.map(clean);
	const texts = [written, ...earlier].map(text => text.replace(/[’‘]/g, "'"));
	const speed = SPEED_FOR_NOW.exec(line);
	if (speed) {
		const condition = conditionOf({behind: speed[2], start: line.slice(0, speed.index)}, before, texts);
		return [noteOf({targets: ["speed"], kind: "gets", value: asWritten(speed[1], texts)}, condition)];
	}
	const doubled = DOUBLED.exec(line) || DOUBLED_FOR_IT.exec(line);
	const rolls = doubled && (longestTarget(doubled[1] || doubled[2] || "the check", [line, ...before]));
	if (rolls) return [noteOf({targets: rolls.targets, kind: "doubled"}, conditionOf({...rolls, start: line.slice(0, doubled.index)}, before, texts))];
	const [first, ...others] = line.split(ONE_MORE);
	const goesOn = next && CONTINUES.test(clean(next));
	const whole = goesOn ? `${first} equal to ${clean(next).replace(CONTINUES, "")}` : first;
	const read = part => {
		const bonus = bonusIn(part, [line, ...before], about);
		if (!bonus || (OF_SOMEONE.test(bonus.behind || "") && !bonus.targets.some(target => /attack|damage/i.test(target)))) return null;
		const condition = conditionOf(part === whole ? bonus : {...bonus, start: first}, before, texts);
		const isNumber = /^\+?\d/.test(bonus.value);
		const value = isNumber ? bonus.value.replace(/^\+/, "") : asWritten(bonus.value, [...texts, next || ""]);
		return noteOf({targets: bonus.targets, kind: isNumber ? "bonus" : "add", value}, condition);
	};
	return [whole, ...others].map(read).filter(note => note && note.value !== "0");
}

/** A table has what a roll on it can give. */
function withoutTables (node, depth = 0) {
	if (!Array.isArray(node) || depth > MAX_DEPTH) return node;
	return node.filter(entry => entry?.type !== "table")
		.map(entry => (Array.isArray(entry?.entries) ? {...entry, entries: withoutTables(entry.entries, depth + 1)} : entry));
}

/** The bonuses of a text for a moment, as notes for rolls: [{targets, kind, value, condition, isOpen?}]. `value` is "3", "1d8" or words. */
export function momentBonusesIn (entries, about) {
	const found = allTexts(withoutTables(entries || [])).map(sentences).flatMap(lines => (
		lines.flatMap((line, i) => notesOf(line, lines.slice(Math.max(0, i - 3), i).reverse(), lines[i + 1], about))
	));
	return [...new Map(found.map(note => [`${note.targets} ${note.value}`, note])).values()];
}

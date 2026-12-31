// The dice of an attack that grow with the level of the character or with empty hands, as a text says it.

/** "d6" is "1d6". */
export const fullDie = die => (/^d/i.test(die) ? `1${die}` : die);

/** A die that grows with the level: "The die becomes 1d8 at 5th level and 1d10 at 11th level." */
const GROWS = /\b(?:increases?|increasing|becomes?|grows?|changes?)\b/i;
/** "The d6 becomes a d8", "their d6 damage die becomes a d8": the first die is the old one. */
const OLD_DIE = /\b(?:the|this|their|its|your) \d{0,2}d\d{1,3} (?:damage die )?(?=increases?|becomes?|grows?|changes?)/gi;
/** "If your heart is dark, the die increases to a 1d8", "When both hands are free, …" This is no growth with the level. */
const HAS_CONDITION = /^(?:if|when)\b/i;
/** "The die increases to a d6, or a d8 when both hands are free": the second die has a condition. */
const OR_WHEN = /,? or (?:an? )?\d{0,2}d\d{1,3} (?:when|if|while)\b.*/i;
const OF_MORE_DAMAGE = /\b(?:extra|additional|bonus|poison)\b/i;
/** "The damage increases by 1d6" adds the die. */
const ADDED_DIE = /\bby (?:an? )?(?:additional |extra )?(?<die>\d{0,2}d\d{1,3})\b/i;
/** "The damage increases by 1d6 for each slot level above 1st" is about a spell slot. */
const OF_A_SLOT = /\bslots?\b|\bfor (?:each|every)\b/i;
const DICE = /\b(\d{0,2}d\d{1,3})\b/gi;

/** "When you reach 11th level, you can roll 1d8 in place of the normal damage" also gives a later level its die. */
const IN_PLACE = /\bin place of the normal damage\b/i;

/** The levels in a sentence: "at 5th, 11th and 17th level", "when you reach levels 5 (2d8) and 11 (3d8)" */
function levelsIn (line) {
	const [, behind = ""] = line.split(/\blevels?\b(.*)/i);
	const ordinals = /\blevels?\b/i.test(line) ? [...line.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi)] : [];
	const numbers = ordinals.length ? ordinals : [...behind.replace(DICE, "").matchAll(/\b(\d{1,2})\b(?! feet)/g)];
	return numbers.map(([, level]) => Number(level));
}

/** "The damage increases by 1d6 at 5th and 11th level": the dice for a weapon with `base`, or null for a die of another size. */
function addedDice (base, added, levels) {
	const [[count, faces], [more, sameFaces]] = [base, added].map(die => die.split("d").map(Number));
	return faces === sameFaces ? levels.map((level, i) => ({level, die: `${count + (more * (i + 1))}d${faces}`})) : null;
}

/** The dice that one sentence gives to later levels: [{level, die}], or null when its words are not clear. */
function growthIn (sentence, base, isHit) {
	const line = sentence.replace(OR_WHEN, "");
	const rest = line.replace(ADDED_DIE, "");
	const levels = levelsIn(line);
	const isAbout = GROWS.test(line) || (levels.length && IN_PLACE.test(line));
	if (!isAbout || OF_MORE_DAMAGE.test(rest) || OF_A_SLOT.test(line)) return [];
	const dice = [...rest.replace(OLD_DIE, "").matchAll(DICE)].map(m => fullDie(m[1]));
	const added = ADDED_DIE.exec(line)?.groups.die;
	if (added && !dice.length && levels.length) return base && addedDice(base, fullDie(added), levels);
	// "Your head becomes a natural weapon that deals 1d8 piercing damage" is the damage itself.
	const isNoGrowth = !dice.length || (!levels.length && (HAS_CONDITION.test(line) || (isHit && dice.length === 1)));
	if (isNoGrowth) return [];
	return dice.length === levels.length ? dice.map((die, i) => ({die, level: levels[i]})) : null;
}

/**
 * The dice of the later levels in the sentences from the damage on: [{level, die}]. `base` is the first die, if it is
 * known. Null when a die grows in words that have no known form, because the die of the first level would then be wrong.
 */
export function laterDice (lines, base = null) {
	const found = [];
	for (const [i, line] of lines.entries()) {
		// "At 11th level it increases by 1d8. At 17th level it increases by another 1d8": the second one adds to the first.
		const growth = growthIn(line, found.at(-1)?.die || base, i === 0);
		if (!growth) return null;
		found.push(...growth);
	}
	return found;
}

/** A sentence about the damage of the weapon in a later paragraph, such as "This increases to 1d6 at 5th level". */
const OF_THE_DAMAGE = new RegExp([
	"\\b(?:this|the|your) (?:unarmed strike )?(?:damage|die|d\\d{1,3})\\b", "\\bdamage die\\b",
	"\\bthe damage your unarmed strikes (?:do|deal)\\b", "^, increasing to\\b",
	"\\b(?:this|it) (?:increases|becomes|changes) (?:to )?(?:an? )?\\d{0,2}d\\d", IN_PLACE.source,
].join("|"), "i");
/** What shows that a paragraph is about another thing. */
const OF_ANOTHER_THING = /\b(?:saving throws?|breath|extra|additional)\b/i;

/** The dice of later levels in the paragraphs behind the weapon, up to the first one that is about another thing. */
export function laterParagraphs (lines) {
	const end = lines.findIndex(line => OF_ANOTHER_THING.test(line));
	const about = end < 0 ? lines : lines.slice(0, end);
	return laterDice(about.filter(line => OF_THE_DAMAGE.test(line))) || [];
}

/** The die of [{level, die}] that a character of this level has reached, or null. */
export function dieAtLevel (later, level) {
	const [reached] = later.filter(l => l.level <= level).sort((a, b) => b.level - a.level);
	return reached ? reached.die : null;
}

const EMPTY_HANDS = new RegExp([
	// "If you aren't wielding any weapons or a shield when you make the attack roll, the d6 becomes a d8."
	"^(?:if|when) you (?:(?:aren't|are not) (?:holding|wielding) any weapons or a shield when you make the attack roll",
	// "If you strike with two free hands, the d6 becomes a d8", "If you have two free hands, the d4 damage die becomes a d6"
	"|(?:strike with|have) two free hands(?: when making an unarmed strike)?), "
	+ "(?:the|their|its|your|this) 1?d\\d{1,3} (?:damage die )?becomes an? (?<die>d\\d{1,3})\\b",
].join(""), "i");

/** "At 6th level, the die increases to a d6, or a d8 when you aren't wielding any weapons or a shield" */
const OR_EMPTY_HANDS = /\bor (?:an? )?(?<die>\d{0,2}d\d{1,3}) (?:when|if) you (?:aren't|are not) (?:holding|wielding) any weapons(?: or a shield)?\b/i;

/** The words behind a damage without "or a d10 if you aren't wielding any weapons or a shield", because this is no limit of the damage. */
export const withoutEmptyHands = words => words.replace(OR_EMPTY_HANDS, "");

/** The larger die of a strike with empty hands at a level, or null. */
export function emptyHandsDie (lines, level) {
	const isReached = line => levelsIn(line).every(from => from <= level);
	const dice = lines.map(line => EMPTY_HANDS.exec(line) || (isReached(line) ? OR_EMPTY_HANDS.exec(line) : null));
	const die = dice.find(Boolean)?.groups.die;
	return die ? fullDie(die) : null;
}

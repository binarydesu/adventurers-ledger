// The values of one sentence: resistances, immunities, senses, speeds, hit points and the armor class. What the sentence
// depends on is the question of its caller, fixed-values.js or text-states.js. A sentence with another form gives nothing.
import {bindsNothing, clausesOf} from "./value-clauses.js";
import {effectOf} from "./text-effects.js";
import {usualWords} from "./value-wording.js";
import {CONDITIONS, DAMAGE_TYPES, lc} from "../util.js";

const DAMAGE = new Set(DAMAGE_TYPES);
const IMMUNITIES = new Set([...CONDITIONS, "disease"]);
/** What makes a second clause a condition of the first one. */
const LIMITED_CLAUSE = /\b(?:while|until|(?<!\bas )if|unless|during|only|for (?:the next |up to )?(?:\d+|one|an?) (?:minute|hour|round|turn|day)s?)\b/i;

const RANGE = "(darkvision|blindsight|tremorsense|truesight) (?:with a range of|out to(?: a range of)?|to a range of|of|within(?: a range of)?) (\\d+) feet";
const SENSES = new RegExp(`^you (?:have|gain) ${RANGE}(?: and ${RANGE})?$`, "i");
const TWO_SENSES = /^you (?:have|gain) (darkvision|blindsight|tremorsense|truesight) and (darkvision|blindsight|tremorsense|truesight), both with a range of (\d+) feet$/i;
/** "You gain darkvision out to 60 feet, or an additional 60 feet of darkvision if you already have that sense" */
const SENSE_OR_MORE = new RegExp(`^you (?:have|gain) ${RANGE.replace("with a range of", "with a (?:range|radius) of")}, or (?:to )?an additional (\\d+) feet`
	+ "(?: of \\1)? if you already have that sense$", "i");
const GRANTED_SENSE = new RegExp(`^your [a-z' ]{1,80} grants? you ${RANGE}$`, "i");
const WIDER_SENSE = new RegExp("^if you already have (darkvision|blindsight|tremorsense|truesight)"
	+ "(?: when you gain this feature| from another source|( from your (?:race|species)))?, (?:(?:its|the) range (?:increases|is extended)"
	+ "|(?:this effect|the [a-z]+|(?:wearing|holding|being attuned to) [a-z' ]{2,40}) increases "
	+ "(?:its range|the range of your \\1|your \\1's range)) by (\\d+) feet(?: instead)?$", "i");
/** "The range of your darkvision increases to 90 feet", "Your darkvision increases by 30 feet": only for a character that has it. */
const WIDER = /^(?:the (?:range|radius) of )?your (darkvision|blindsight|tremorsense|truesight)(?:['’]s)?(?: range| radius)? (?:increases|becomes) (?:(to )|(by ))?(?:an additional )?(\d+) feet$/i;
const RESISTANCE = /^you (?:have|gain) resistance (?:to|against) ([a-z, ]{1,120}) damage$/i;
/** "You have vulnerability to fire damage", "you are vulnerable to cold damage" */
const VULNERABILITY = new RegExp("^you (?:also )?(?:(?:have|gain) vulnerability|(?:are|become) (?:also )?vulnerable) to ([a-z, ]{1,120}?) damage"
	+ "(?:,? (?:but|and) (?:(?:are )?resistant|(?:have )?resistance) to ([a-z, ]{1,120}) damage"
	+ "|,? (?:but|and) (?:cannot|can't|take|have disadvantage)\\b.*)?$", "i");
/** "You have resistance to all damage except psychic damage" */
const RESISTS_ALL = /^you (?:have|gain) resistance to (?:all (?:types of )?damage|every damage type)(?:,? (?:except(?: for)?|but|other than|excluding) ([a-z, ]{4,80}?)(?: damage)?)?$/i;
/** "You have vulnerability to bludgeoning damage from silvered weapons" */
const LIMITED_VULNERABILITY = /^you (?:have|gain) vulnerability to ([a-z, ]{1,120}) damage (?:from|caused by) ((?:silvered|magic) weapons)$/i;
/** "from nonmagical attacks" is less than a resistance to the type, so the sheet shows the words. */
const LIMITED_RESISTANCE = /^you (?:have|gain) resistance (?:to|against) ([a-z, ]{1,120}) damage (?:from|caused by) (nonmagical (?:attacks|weapons)(?: that aren't silvered)?|falling)$/i;
const SPELL_RESISTANCE = /^you (?:have|gain) resistance (?:to|against) (?:the )?damage of spells$/i;
const DAMAGE_FROM = "(?:from|dealt by|caused by|(?:that )?you take from)";
/** "resistance to nonmagical damage", "resistance to all damage dealt by ranged weapon attacks": the sheet shows the words. */
const RESISTS_SOME = new RegExp(`^you (?:have|gain) resistance (?:to|against) (?:(nonmagical damage)|(?:all |any |the )*damage ${DAMAGE_FROM} `
	+ "(ranged weapon attacks|weapon attacks|opportunity attacks|nonmagical weapons|other creatures|spells|traps|falling))$", "i");
const CANNOT_BE = /^you (?:can['’]t|cannot|can not) be (?!.* by )([a-z, ]{1,60})$/i;
const LIMITED_IMMUNITY = /^you (?:are immune|(?:have|gain) immunity) to ([a-z, ]{1,120}) damage (?:from|caused by) (nonmagical (?:attacks|weapons))$/i;
/** "You have immunity to snow-blindness": no damage and no condition, so the sheet shows the words. */
const IMMUNE_IN_WORDS = /^you (?:are immune|(?:have|gain) immunity) to ((?!(?:this|that|these|those|its?|the|his|her|their|your|all|both)\b)(?!.*\b(?:for|until|while|by|if|when|chosen|damage|conditions?|from|unless|during)\b)[a-z' -]{4,70})$/i;
/** "You can't be petrified against your will" */
const NOT_AGAINST_WILL = /^you (?:can['’]t|cannot) be (?:subjected to the )?([a-z]+)(?: condition)? against your will$/i;
/** "If you already have resistance to necrotic damage, you gain immunity instead", behind the sentence with the resistance. */
const IMMUNE_INSTEAD = /^if you already have (?:this |that )?resistance(?: to [a-z ]{3,30})?, you (?:instead )?(?:gain|have) immunity(?: to (?:it|[a-z]+ damage|that damage(?: type)?))?(?: instead)?$/i;
/** "You are immune to all damage except psychic damage" */
const IMMUNE_ALL = new RegExp("^you (?:are (?:also )?immune|(?:also )?(?:have|gain) immunity) to (?:all (?:types of )?damage|every damage type)"
	+ "(?:,? (?:except(?: for)?|but|other than|excluding) ([a-z, ]{4,80}?)(?: damage)?)?$", "i");
const IMMUNITY = /^(?:you (?:are |become )?|(?:your|the) [a-z' ]{1,80} (?:flowing|that flows) through you makes you )(?:immune|(?:have|gain) immunity) to ([a-z, ]{1,160})$/i;
/** What only some attackers cannot do is no immunity, and breathing is no value, but both do not bind the rest of the sentence. */
const PROTECTED = /^you can(?:['’]t be [a-z ]{1,40} by [a-z ]{1,60}| breathe (?:air and water|underwater))$/i;
/** "You no longer need to eat, drink, or sleep": the player sees it in the text. It does not bind the value behind it. */
const NO_NEED = /^you (?:no longer|don['’]t|do not) (?:need|require|age)\b[^.]{0,80}$/i;
const NOT_SURPRISED = /^you (?:can['’]t|cannot) be surprised(?: (?:while|as long as) you(?: are|['’]re) (?:conscious|not incapacitated))?$/i;
/** The player sees this advantage in the text. It does not bind the value behind it. */
const ALWAYS_ADVANTAGE = /^you (?:have|gain) advantage on [a-z ]*(?:saving throws|saves|checks|initiative)(?: [a-z ,]{1,90})?$/i;
const MODE = "(climb|swim|fly|burrow)(?:m?ing)?";
const TIMES = new Map([["half", 0.5], ["twice", 2]]);
const HOW_FAST = "(?:equal to (half |twice )?your walking speed|of (\\d+) feet)";
const SPEEDS = new RegExp(`^you (?:have|gain) an? (?:magical )?${MODE} speed(?: and an? ${MODE} speed)?(?: and an? ${MODE} speed)? ${HOW_FAST}`
	+ "(?: and (?:you )?can (?:hover|breathe? (?:normally )?(?:underwater|air and water|in water)))?$", "i");
/** "Your flying speed increases to 60 feet": only for a character that has this speed. */
const FASTER = new RegExp(`^your ${MODE} speed (?:increases|becomes) (?:to )?(\\d+) feet$`, "i");
const WALK = /^your (?:walking )?speed increases by (-?\d+)(?: feet)?$/i;

const NAMED_LEVEL = "(?:an?|another) ([a-z' -]{2,30}) level|a level in the ([a-z' -]{2,30}) (?:class|calling)";
/** "Your hit point maximum increases by 3, and it increases by 1 again whenever you gain a level in this class" */
const HIT_POINTS = new RegExp("^your hit points? maximum (?:also )?increases by (\\d+)(?: points?)?,? and "
	+ `(?:it )?increases by (?:an additional )?(\\d+) (?:again )?`
	+ `(?:whenever|each time|every time) you gain (?:a level( in this class)?|${NAMED_LEVEL})$`, "i");
/** "Your hit point maximum increases by 1 per mystic level" */
const HIT_POINTS_PER_LEVEL = /^your hit points? maximum increases by (\d+) (?:per|for (?:each|every)) (?:([a-z' -]{2,30}) )?level$/i;
/** The levels behind it count with the sentence, or with the next one: "Whenever you gain a level thereafter, ..." */
const HIT_POINTS_OF_LEVEL = new RegExp("^your hit points? maximum increases by an amount equal to (twice )?your (?:([a-z' -]{2,30}?) )?level"
	+ "(?: when you gain this (?:feat|feature|trait|virtue)"
	+ "|,? and (?:it )?increases by (?:an additional )?1 (?:every|each) time you gain a (?:\\2 )?level)?$", "i");
/** "increases by an amount equal to 10 + your level", "increases by 1 for each level you have attained" */
const HIT_POINTS_OF_ITEM = /^your hit points? maximum increases by (?:an amount equal to (\d+) (?:\+|plus) your level|(\d+) for each level you have attained)$/i;
/** "You gain a Hit Die, a d6, and your hit points maximum increases by 1d6 (or 4) + your Constitution modifier": the average counts. */
const HIT_DIE = /^you gain an? (?:extra |additional )?hit (?:point )?die, an? d(\d+)$/i;
/** "You have a Swim Speed equal to any Fly Speed you have." */
const LIKE_OTHER_SPEED = /^you (?:have|gain) an? (climb|swim|fly|burrow)(?:ing|ming)? speed equal to (?:any|your) (climb|swim|fly|burrow)(?:ing|ming)? speed(?: you have)?$/i;
const HIT_POINTS_AND_CON = /^your hit points? maximum increases by (\d+) (?:\+|plus) your constitution modifier$/i;
const HIT_POINTS_OF_DIE = /^your hit points? maximum increases by 1d\d+ \(or (\d+)\) (?:\+|plus) your constitution modifier$/i;
/** "Your Blindsight is increased to 90 feet" */
const SENSE_BECOMES = /^your (darkvision|blindsight|tremorsense|truesight)(?: range)? (?:is increased|increases) to (\d+) feet$/i;
const ABILITY = "(strength|dexterity|constitution|intelligence|wisdom|charisma)";
const NO_ARMOR = "(?:(?:while|when|if) )?(?:you (?:aren['’]t|are not) wearing (?:any )?armou?r|you(?: are wearing| wear) no armou?r|unarmou?red)";
const NO_SHIELD = "( (?:and|or) (?:(?:not )?(?:(?:wielding|using|carrying) )?a|wield no) shield)?";
/** "While you aren't wearing armor, your base Armor Class equals 10 plus your Dexterity and Charisma modifiers" */
const CLASS_IS = "(?:your (?:base )?(?:ac|armor class) (?:is equal to|is|equals|becomes)|you can calculate your (?:ac|armor class) as)";
const ARMOR_CLASS = new RegExp(`^${NO_ARMOR}${NO_SHIELD}, ${CLASS_IS} (\\d+)(?: (?:\\+|plus) `
	+ `your ${ABILITY}(?: modifier)?(?: (?:and|\\+ your|plus your) ${ABILITY})?(?: modifiers?)?(?: \\((?:a )?maximum (?:of )?\\+?(\\d)\\))?)?$`, "i");
/** The same without "while you aren't wearing armor". Two modifiers never count in armor. */
const ARMOR_CLASS_OF_TWO = new RegExp(`^${CLASS_IS} (\\d+) (?:\\+|plus) your ${ABILITY}(?: modifier)? (?:and|\\+|plus)(?: your)? ${ABILITY} modifiers?$`, "i");

/** The types of a list such as "fire, cold, and acid", or null when one of the words is no type. */
export function damageTypes (text) {
	const types = lc(text).split(/,\s*(?:(?:and|or) )?|\s+(?:and|or)\s+/).map(x => x.replace(/ damage$/, "").trim());
	return types.every(x => DAMAGE.has(x)) ? types : null;
}

/** "disease, poison damage, and the poisoned condition" as {immune, conditionImmune}, or null. "Poison" alone is both. */
function immunities (text) {
	const out = {immune: [], conditionImmune: []};
	for (const part of lc(text).split(/,\s*(?:(?:and|or) )?|\s+(?:and|or)\s+/)) {
		const word = part.replace(/^(?:the|being) /, "").replace(/^knocked (?=prone$)/, "").replace(/ (?:damage|conditions?)$/, "").trim();
		if (DAMAGE.has(word)) out.immune.push(word);
		else if (IMMUNITIES.has(word)) out.conditionImmune.push(word);
		else return null;
		if (word === "poison" && !/\bdamage\b/i.test(text)) out.conditionImmune.push("poisoned");
	}
	return out;
}

/** "all damage except psychic" as the sheet shows it, or null when a word is no type. */
function allDamageBut (text) {
	const types = text ? damageTypes(text) : [];
	if (!types) return null;
	return types.length ? `all damage except ${types.join(", ")}` : "all damage";
}

/** [form of a clause, (match, out, clause) => false when the clause gives nothing after all]. The first form that fits counts. */
const VALUES = [
	[RESISTS_ALL, (m, out) => {
		const words = allDamageBut(m[1]);
		if (words) out.resist.push(words);
		return Boolean(words);
	}],
	[RESISTS_SOME, (m, out) => {
		out.resist.push(m[1] ? lc(m[1]) : `damage from ${lc(m[2])}`);
		return true;
	}],
	[RESISTANCE, (m, out) => {
		const types = damageTypes(m[1]);
		if (types) out.resist.push(...types);
		return Boolean(types);
	}],
	[VULNERABILITY, (m, out) => {
		const types = damageTypes(m[1]);
		const resisted = m[2] ? damageTypes(m[2]) : [];
		if (!types || !resisted) return false;
		out.vulnerable.push(...types);
		out.resist.push(...resisted);
		return true;
	}],
	[LIMITED_VULNERABILITY, (m, out) => {
		const types = damageTypes(m[1]);
		if (types) out.vulnerable.push(`${types.join(", ")} from ${lc(m[2])}`);
		return Boolean(types);
	}],
	[LIMITED_RESISTANCE, (m, out) => {
		const types = damageTypes(m[1]);
		if (types) out.resist.push(`${types.join(", ")} from ${lc(m[2])}`);
		return Boolean(types);
	}],
	[SPELL_RESISTANCE, (m, out) => {
		out.resist.push("damage from spells");
		return true;
	}],
	[LIMITED_IMMUNITY, (m, out) => {
		const types = damageTypes(m[1]);
		if (types) out.immune.push(`${types.join(", ")} from ${lc(m[2])}`);
		return Boolean(types);
	}],
	[IMMUNE_ALL, (m, out) => {
		const words = allDamageBut(m[1]);
		if (words) out.immune.push(words);
		return Boolean(words);
	}],
	[IMMUNITY, (m, out, clause) => readImmunity(m, out) || readWords(IMMUNE_IN_WORDS.exec(clause), out)],
	[NOT_AGAINST_WILL, readImmunity],
	[IMMUNE_INSTEAD, (m, out) => {
		out.isRaised = true;
		return true;
	}],
	[CANNOT_BE, readImmunity],
	[SENSE_OR_MORE, (m, out) => {
		out.senses.push({sense: lc(m[1]), feet: Number(m[2]), more: Number(m[3])});
		return true;
	}],
	[SENSES, readSenses],
	[TWO_SENSES, (m, out) => {
		for (const sense of [m[1], m[2]]) out.senses.push({sense: lc(sense), feet: Number(m[3])});
		return true;
	}],
	[GRANTED_SENSE, readSenses],
	[WIDER, (m, out) => {
		const [, sense, , by, feet] = m;
		out.senses.push({sense: lc(sense), ...(by ? {feet: 0, more: Number(feet)} : {feet: Number(feet)}), isRaise: true});
		return true;
	}],
	[WIDER_SENSE, (m, out) => {
		const same = out.senses.find(s => s.sense === lc(m[1]));
		if (!same) return false;
		same.more = Number(m[3]);
		same.ofSpecies = Boolean(m[2]);
		return true;
	}],
	[SPEEDS, (m, out) => {
		const [, first, second, third, part, feet] = m;
		const times = part && {times: TIMES.get(lc(part).trim())};
		for (const mode of [first, second, third].filter(Boolean)) out.speeds.push({mode: lc(mode), feet: Number(feet) || null, ...times});
		return true;
	}],
	[LIKE_OTHER_SPEED, (m, out) => {
		out.speeds.push({mode: lc(m[1]), feet: null, like: lc(m[2])});
		return true;
	}],
	[FASTER, (m, out) => {
		out.speeds.push({mode: lc(m[1]), feet: Number(m[2]), isRaise: true});
		return true;
	}],
	[WALK, (m, out) => {
		out.walk += Number(m[1]);
		return true;
	}],
	[HIT_POINTS, (m, out) => {
		const [, first, more, ofThisClass, ...names] = m;
		return addHitPoints(out, {more: Number(more), first: Number(first), className: ofThisClass ? out.of.className : names.find(Boolean)});
	}],
	[HIT_POINTS_PER_LEVEL, (m, out) => addHitPoints(out, {more: Number(m[1]), className: m[2]})],
	[HIT_POINTS_OF_LEVEL, (m, out) => addHitPoints(out, {more: m[1] ? 2 : 1, className: m[2]})],
	[HIT_DIE, (m, out) => {
		out.rules.push({hitDie: Number(m[1])});
		return true;
	}],
	[HIT_POINTS_AND_CON, (m, out) => {
		out.rules.push({hpFlat: Number(m[1]), hpOfLevels: 1});
		return true;
	}],
	[HIT_POINTS_OF_DIE, (m, out) => {
		out.rules.push({hpFlat: Number(m[1]), hpOfLevels: 1});
		return true;
	}],
	[SENSE_BECOMES, readSenses],
	[HIT_POINTS_OF_ITEM, (m, out) => {
		out.rules.push(m[1] ? {hpPerLevel: 1, hpFlat: Number(m[1])} : {hpPerLevel: Number(m[2])});
		return true;
	}],
	[ARMOR_CLASS_OF_TWO, (m, out) => {
		const [, base, ...abilities] = m;
		out.armorClass = {base: Number(base), abilities: abilities.map(name => lc(name).slice(0, 3)), shield: true};
		return true;
	}],
	[ARMOR_CLASS, (m, out) => {
		const [, noShield, base, one, other, most] = m;
		const abilities = [one, other].filter(Boolean).map(name => lc(name).slice(0, 3));
		out.armorClass = {base: Number(base), abilities, shield: !noShield, ...(most ? {most: Number(most)} : {})};
		return true;
	}],
];

/**
 * Adds `more` hit points for each level. `first` is the number for the level of the feature, when the text names it. False
 * for the level of another class, and for the level of the character in a class feature: nobody knows when it came.
 */
function addHitPoints (out, {more, first, className = "character"}) {
	const isOfClass = Boolean(out.of.className) && lc(className) === out.of.className;
	if (!isOfClass && (lc(className) !== "character" || (out.of.className && first !== undefined))) return false;
	const flat = first === undefined ? 0 : first - more * out.of.level;
	out.rules.push({[isOfClass ? "hpPerClassLevel" : "hpPerLevel"]: more, ...(flat ? {hpFlat: flat} : {})});
	return true;
}

function readWords (m, out) {
	if (m) out.immune.push(lc(m[1]));
	return Boolean(m);
}

function readImmunity (m, out) {
	const found = immunities(m[1]);
	if (!found) return false;
	out.immune.push(...found.immune);
	out.conditionImmune.push(...found.conditionImmune);
	return true;
}

/** The senses of a match: a name and a range, one or two times. */
function readSenses (m, out, clause) {
	if (/\b(?:while|when|if)\b/i.test(clause)) return false;
	for (let i = 1; i < m.length; i += 2) if (m[i]) out.senses.push({sense: lc(m[i]), feet: Number(m[i + 1])});
	return true;
}

function readEffect (sentence, out) {
	const effect = effectOf(sentence);
	if (effect) out.rules.push(effect);
	return Boolean(effect);
}

const isHarmless = text => [PROTECTED, ALWAYS_ADVANTAGE, NO_NEED, NOT_SURPRISED].some(form => form.test(text));

/** Reads a sentence with several values. Nothing counts when one of its parts can bind the others. */
function readClauses (text, out) {
	const clauses = clausesOf(text);
	const isRead = clauses.map(clause => readForm(clause, {...noValues(), of: out.of}));
	if (!clauses.every((clause, i) => isRead[i] || isHarmless(clause) || bindsNothing(clause))) return false;
	clauses.filter((_, i) => isRead[i]).forEach(clause => readForm(clause, out));
	return isRead.some(Boolean);
}

/** Reads a sentence with one value. */
function readForm (text, out) {
	const [form, read] = VALUES.find(([expr]) => expr.test(text)) || [];
	return form ? read(form.exec(text), out, text) : readEffect(text, out);
}

/** Reads "you have ..., and you gain ...". True when the sentence gives a value. */
export function readValue (written, out) {
	const text = usualWords(written);
	const cut = text.search(/, and (?:you|your|when|whenever)\b/i);
	const head = (cut < 0 ? text : text.slice(0, cut)).replace(/^you (?:also|now) /i, "you ");
	const tail = cut < 0 ? "" : text.slice(cut + 6);
	const hasOwnTail = /^your?\b/i.test(tail);
	if (hasOwnTail && LIMITED_CLAUSE.test(tail)) return false;
	const isValue = readForm(head, out) || (hasOwnTail && isHarmless(head));
	if (!isValue) return readClauses(text, out);
	if (hasOwnTail) readValue(tail, out);
	return true;
}

/** Empty values in the form of `fixedValues`. */
export const noValues = () => ({resist: [], immune: [], vulnerable: [], conditionImmune: [], senses: [], speeds: [], walk: 0, rules: [], armorClass: null});

/**
 * The values of one sentence in the form of `fixedValues`, or null. It does not ask what the sentence depends on: the
 * caller knows it.
 */
export function sentenceValues (sentence) {
	const out = {...noValues(), of: {className: "", level: 1}};
	if (!readValue(sentence.replace(/\.$/, ""), out)) return null;
	delete out.of;
	return out;
}

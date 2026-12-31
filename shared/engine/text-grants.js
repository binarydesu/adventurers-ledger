// What a feature gives only in its text. 5etools has fields for proficiencies, resistances and senses, but homebrew often
// leaves them empty and writes "You have proficiency in the Stealth skill", and the books do the same in the features of
// classes. This module reads a small set of fixed sentences. A sentence with another form gives nothing: a missing bonus
// is better than a wrong one. `textGrants` reads optional features, `fixedValues` the features of classes and subclasses.
import {ABILITY as ABILITY_NAMES, abilityOf} from "./ability-words.js";
import {allTexts, MAX_SENTENCE, sentences} from "./feature-text.js";
import {OPENS_PARTS, PICKED_ONCE, PICKS_SOME} from "./pick-words.js";
import {effectOf} from "./text-effects.js";
import {ABILITIES, CONDITIONS, DAMAGE_TYPES, SKILLS, lc} from "../util.js";

const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const NUMBERS = new Map(NUMBER_WORDS.map((w, i) => [w, i + 1]));
const DAMAGE = new Set(DAMAGE_TYPES);
const IMMUNITIES = new Set([...CONDITIONS, "disease"]);

/** "eight" or "8" as a number. An unknown word gives 0. */
export const numberOf = word => NUMBERS.get(lc(word)) || (/^\d+$/.test(word || "") ? Number(word) : 0);

/** "If you take this trait twice, ..." stands before the effect of a second pick. */
const AGAIN = /^if you (?:take|choose|select|gain) this (?:trait|feature|option|boon) (twice|again|a second time|multiple times|more than once), /i;

const TOOL = "((?:[a-z][a-z']*s?['’]?s? )(?:tools|supplies|utensils|kit))";
/** [sentence, (match, out) => void]. Every expression starts at the start of a sentence. */
const RULES = [
	[/^you (?:have|gain) proficiency (?:in|with) the ([a-z ]+?) skill\.$/i, (m, out) => {
		if (SKILLS[lc(m[1])]) add(out, "skillProficiencies", {[lc(m[1])]: true});
	}],
	[new RegExp(`^you (?:have|gain) proficiency with ${TOOL}(?:\\.|, and you )`, "i"), (m, out) => {
		add(out, "toolProficiencies", {[lc(m[1]).replace("’", "'")]: true});
	}],
	[/^choose an? artisan's tools?\.$/i, (m, out) => {
		out.artisan = true;
	}],
	[/^you (?:have|gain) proficiency with that tool\.$/i, (m, out) => {
		if (out.artisan) add(out, "toolProficiencies", {anyArtisansTool: 1});
	}],
	[/^you (?:have|gain) proficiency with (?:(\w+) )?(?:new )?(?:musical )?instruments?(?: of your choice| each time)\.$/i, (m, out) => {
		add(out, "toolProficiencies", {anyMusicalInstrument: numberOf(m[1]) || 1});
	}],
	[/^you (?:have|gain) proficiency with (\w+) (?:new )?weapons(?: of your choice| each time)\.$/i, (m, out) => {
		if (numberOf(m[1])) add(out, "weaponProficiencies", {choose: {fromFilter: "type=simple weapon;martial weapon", count: numberOf(m[1])}});
	}],
	[/^you learn (\w+) (?:new )?languages?(?: of your choice| each time)\.$/i, (m, out) => {
		if (numberOf(m[1])) add(out, "languageProficiencies", {any: numberOf(m[1])});
	}],
	[/^you (?:have|gain) (?:training|proficiency) with (light|medium|heavy) armor(?: and (?:with )?(shields))?\.$/i, (m, out) => {
		add(out, "armorProficiencies", {[lc(m[1])]: true, ...(m[2] ? {shield: true} : {})});
	}],
	[/^you have resistance to ([a-z]+) damage\.$/i, (m, out) => {
		if (DAMAGE.has(lc(m[1]))) (out.resist ||= []).push(lc(m[1]));
	}],
	[/^you have resistance to one of the following damage types of your choice: ([a-z, ]+)\.$/i, (m, out) => {
		const from = lc(m[1]).split(/,\s*(?:or )?|\s+or\s+/).map(x => x.trim()).filter(Boolean);
		if (from.length > 1 && from.every(x => DAMAGE.has(x))) (out.resist ||= []).push({choose: {from}});
	}],
	[/^you can see in dim light within (\d+) feet of you as if it were bright light, and in darkness/i, (m, out) => {
		out.darkvision = Number(m[1]);
	}],
	[/^you have darkvision (?:out to|with a range of|to) (?:a range of )?(\d+) feet\.$/i, (m, out) => {
		out.darkvision = Number(m[1]);
	}],
	[/^(?:the range of )?your darkvision increases to (\d+) feet\.$/i, (m, out) => {
		out.darkvision = Number(m[1]);
	}],
	[/^you have a (climb|swim|fly|burrow) speed equal to your speed\.$/i, (m, out) => (out.speeds ||= []).push(lc(m[1]))],
	[/^your speed increases by (?:another )?(\d+) feet(?:\.|, for a total increase of \d+ feet\.)$/i, (m, out) => rule(out, {speed: Number(m[1])})],
	[/^your hit points? maximum increases by (\d+), and it increases by \1 each time you gain a level\.$/i, (m, out) => rule(out, {hpPerLevel: Number(m[1])})],
	[/^your hit points? maximum increases by (\d+) instead of (\d+), and it increases by \1 each time you gain a level\.$/i, (m, out) => rule(out, {hpPerLevel: Number(m[1]) - Number(m[2])})],
	[/^you add your proficiency(?: bonus)? to your initiative rolls\.$/i, (m, out) => rule(out, {initiative: c => c.pb})],
	[/^(?:when|while) you (?:are not|aren't) wearing (?:any )?armor, your (?:ac|armor class|base armor class|base ac) (?:is equal to|is|equals) (\d+) (?:\+|plus) your (strength|dexterity|constitution) modifier\.$/i, (m, out) => {
		out.armorClass = {base: Number(m[1]), abilities: [lc(m[2]).slice(0, 3)], shield: true};
	}],
	[/^your unarmed strikes? deals? damage equal to (\d+d\d+) (?:\+|plus) your strength (or dexterity )?modifier\.$/i, (m, out) => {
		out.unarmed = {die: m[1], dex: Boolean(m[2])};
	}],
	[/^you have expertise on ability checks made using the chosen proficiency\.$/i, (m, out) => add(out, "expertise", {anyProficientSkill: 1})],
	[/^you learn one cantrip of your choice from any spell list\b/i, (m, out) => {
		out.listSpell = {levels: "0"};
	}],
	[/^you select a different cantrip each time, or you can select a level 1 spell from the same list as a cantrip you have previously chosen\.$/i, (m, out) => {
		out.listSpell = {levels: "0;1"};
	}],
];

function add (out, field, grant) {
	(out[field] ||= [{}])[0] = {...out[field][0], ...grant};
}
const rule = (out, r) => (out.rules ||= []).push(r);

function read (lines) {
	const out = {};
	for (const line of lines) {
		for (const [expr, apply] of RULES) {
			const m = expr.exec(line);
			if (m) apply(m, out);
		}
	}
	delete out.artisan;
	return out;
}

/** Adds the bonuses and the speeds that `fixedValues` reads. It knows whether they depend on a time or a choice. */
function withFixedValues (first, ent) {
	const {rules, speeds} = fixedValues(ent);
	const hasInitiative = first.rules?.some(({initiative}) => initiative);
	const bonuses = rules.filter(({initiative, saveBonus, ac}) => (initiative && !hasInitiative) || saveBonus || ac);
	const likeWalking = speeds.filter(({mode, feet}) => feet === null && !first.speeds?.includes(mode)).map(({mode}) => mode);
	if (bonuses.length) first.rules = [...(first.rules || []), ...bonuses];
	if (likeWalking.length) first.speeds = [...(first.speeds || []), ...likeWalking];
	return first;
}

const cache = new WeakMap();
/**
 * {first, again, times}: what the first pick gives, what each further pick adds, and how often a player can take the
 * entry. `first` and `again` have the fields of 5etools, and `rules`, `speeds`, `armorClass`, `unarmed` and `listSpell`
 * (a spell from the list of any class, which also sets the spellcasting ability).
 */
export function textGrants (ent) {
	if (!ent || typeof ent !== "object") return {first: {}, again: {}, times: 1};
	let hit = cache.get(ent);
	if (hit) return hit;
	const own = [];
	const more = [];
	let times = 1;
	for (const e of ent.entries || []) {
		if (typeof e === "string") own.push(...sentences(e));
		const inner = Array.isArray(e?.entries) && typeof e.entries[0] === "string" ? sentences(e.entries[0]) : [];
		const m = AGAIN.exec(inner[0] || "");
		if (!m) continue;
		const rest = inner[0].slice(m[0].length);
		more.push(rest.charAt(0).toUpperCase() + rest.slice(1), ...inner.slice(1));
		times = /multiple|more/i.test(m[1]) ? 8 : 2;
	}
	const first = withFixedValues(read(own), ent);
	const again = read(more);
	// "a new tool each time", "its benefit for a new skill proficiency each time": the same as the first pick.
	if (/\beach time\b/i.test(more[0] || "") && !Object.keys(again).length) Object.assign(again, first);
	hit = {first, again, times};
	cache.set(ent, hit);
	return hit;
}

/* Features of classes and subclasses: resistances, immunities, senses and speeds that are always on */

/** "At 6th level, " before a value. The number must not be higher than the level of the feature. */
const AT_LEVEL = /^(?:(?:starting|beginning) (?:at|from)|at|by|from|when you reach) (\d+)(?:st|nd|rd|th) level, /i;
/** "The spores in your body alter you: you can't be blinded" */
const HOW_IT_CHANGES = /^(?:the|your) [a-z' -]{3,60} (?:alters?|changes?|protects?|transforms?) you: (?=you\b)/i;
/** "While wearing or carrying an object that bears this rune": the character always has its object with it. */
const HAS_ITS_OBJECT = /^while (?:wearing or carrying|carrying or wearing) an object (?:inscribed with|that bears) this [a-z]{3,20}, (?=you\b)/i;
/** "You have no eyes, and cannot be blinded" */
const HAS_NO_PART = /^you have no [a-z]{3,12},? and (?=(?:can['’]t|cannot|are immune)\b)/i;
/** "all damage dealt by other creatures (their attacks, spells, and other effects)" */
const WHO_DEALS = /(?<=\bdealt by other creatures) \([^()]{3,80}\)/i;
/** The player sees this in the text. It limits nothing that stands before it. */
const CRITICAL_IS_NORMAL = /, and any critical hit against you (?:counts as|becomes) a normal hit(?: instead)?(?:,? unless you(?:['’]re| are) incapacitated)?(?=\.$)/i;
/** "You are immune to poison and disease, no longer need food or water, ...": the player sees the rest in the text. */
const NEEDS_NO_FOOD = /(?<=^you are immune to [a-z, ]{4,40}), no longer need (?:food|to eat)\b[^.]*/i;
const JOINED = /^(?:in addition|additionally|also|moreover|furthermore), /i;
/** Not a state of the character: "you don't choose a separate species", how the feature starts, and a limit that belongs to its own sentence only. */
const HARMLESS = /\byou (?:do not|don['’]t) (?:choose|select)\b[^.]*|\beven (?:when|while|if)\b[^.]*|\bwhen you (?:choose|select|join|adopt|take|reach)\b[^,.]*\blevel\b|(?<=\S )while you (?:aren['’]t|are not) (?:wearing|wielding)\b[^.]*|\bwhile you (?:aren['’]t|are not) incapacitated\b|\bif you already have\b[^.]*/gi;
/** A sentence that starts something: what follows it can depend on an action, a time or a state. */
const STARTS = /\b(?:while|when|whenever|if|until|during|once|(?:re)?actions?|duration|lasts?|active|activated?|expend|spend|for (?:the next |up to )?(?:\d+|one|an?|ten) (?:minute|hour|round|turn|day)s?)\b/i;
/** The only condition is that the character wears no armor. */
const UNARMORED = /^(?:while|when) you (?:aren['’]t|are not) (?:wearing|wielding)\b[^,.]*, you (?:gain|have) the following benefits?:?$/i;
const CHOICE = /\b(?:choose|chosen|choice|chooses|one of|two of|either|your current|random(?:ly)?)\b/i;
/** A sentence that limits what stands before it: "This benefit lasts for 1 hour", "To use this speed, ...". */
const LIMITS = /^(?:it|they|to use (?:this|these|it))\b[^.]*\b(?:lasts?|ends?|wear(?:ing)?)\b|\b(?:this|these|that)(?: \w+){0,3} (?:benefits?|effects?|resistances?|immunit(?:y|ies)|senses?|darkvision|blindsight|speeds?|increases?|bonus|features?)\b[^.]*\b(?:lasts?|ends?|until|while|when|if|unless|only|wearing)\b|\bto use (?:this|these)\b|\byou lose (?:this|these|it)\b/i;
export {LIMITS};
/** What makes a second clause a condition of the first one. */
const LIMITED_CLAUSE = /\b(?:while|until|if|unless|during|only|for (?:the next |up to )?(?:\d+|one|an?) (?:minute|hour|round|turn|day)s?)\b/i;

const RANGE = "(darkvision|blindsight|tremorsense|truesight) (?:with a range of|out to(?: a range of)?|to a range of|of|within(?: a range of)?) (\\d+) feet";
const SENSES = new RegExp(`^you (?:have|gain) ${RANGE}(?: and ${RANGE})?$`, "i");
const TWO_SENSES = /^you (?:have|gain) (darkvision|blindsight|tremorsense|truesight) and (darkvision|blindsight|tremorsense|truesight), both with a range of (\d+) feet$/i;
/** "You gain darkvision out to 60 feet, or an additional 60 feet of darkvision if you already have that sense" */
const SENSE_OR_MORE = new RegExp(`^you (?:have|gain) ${RANGE.replace("with a range of", "with a (?:range|radius) of")}, or (?:to )?an additional (\\d+) feet`
	+ "(?: of \\1)? if you already have that sense$", "i");
const GRANTED_SENSE = new RegExp(`^your [a-z' ]{1,80} grants? you ${RANGE}$`, "i");
const WIDER_SENSE = /^if you already have (darkvision|blindsight|tremorsense|truesight)(?: when you gain this feature|( from your (?:race|species)))?, (?:its range increases|(?:wearing|holding) [a-z' ]{2,40} increases its range) by (\d+) feet$/i;
const RESISTANCE = /^you (?:have|gain) resistance (?:to|against) ([a-z, ]{1,120}) damage$/i;
/** "You have vulnerability to fire damage", "you are vulnerable to cold damage" */
const VULNERABILITY = new RegExp("^you (?:also )?(?:(?:have|gain) vulnerability|(?:are|become) (?:also )?vulnerable) to ([a-z, ]{1,120}?) damage"
	+ "(?:,? (?:but|and) (?:(?:are )?resistant|(?:have )?resistance) to ([a-z, ]{1,120}) damage"
	+ "|,? (?:but|and) (?:cannot|can't|take|have disadvantage)\\b.*)?$", "i");
/** What the player takes for a time or learns: "Side effect: You gain ...", "when you meet its prerequisites" */
const BREWS = /^(?:side effect:|as a side effect, )/i;
const LEARNED = /\byou can learn\b[^.]*\bmeet (?:its|their) prerequisites?\b/i;
/** Whether the sentences are about something that the player takes for a time or learns. */
export const isBrew = lines => lines.some(line => BREWS.test(line) || LEARNED.test(line));
/** "You have resistance to all damage except psychic damage" */
const RESISTS_ALL = /^you (?:have|gain) resistance to (?:all (?:types of )?damage|every damage type)(?:,? (?:except(?: for)?|but|other than|excluding) ([a-z, ]{4,80}?)(?: damage)?)?$/i;
/** "from nonmagical attacks" is less than a resistance to the type, so the sheet shows the words. */
const LIMITED_RESISTANCE = /^you (?:have|gain) resistance (?:to|against) ([a-z, ]{1,120}) damage (?:from|caused by) (nonmagical (?:attacks|weapons))$/i;
const SPELL_RESISTANCE = /^you (?:have|gain) resistance (?:to|against) (?:the )?damage (?:from|of|dealt by) spells$/i;
/** "resistance to nonmagical damage", "resistance to all damage dealt by ranged weapon attacks": the sheet shows the words. */
const RESISTS_SOME = /^you (?:have|gain) resistance (?:to|against) (?:(nonmagical damage)|(?:all )?damage (?:from|dealt by) (ranged weapon attacks|nonmagical weapons|other creatures))$/i;
const CANNOT_BE = /^you (?:can['’]t|cannot|can not) be (?!.* by )([a-z, ]{1,60})$/i;
const IMMUNITY = /^(?:you (?:are |become )?|(?:your|the) [a-z' ]{1,80} (?:flowing|that flows) through you makes you )(?:immune|(?:have|gain) immunity) to ([a-z, ]{1,160})$/i;
/** What only some attackers cannot do is no immunity, and breathing is no value, but both do not bind the rest of the sentence. */
const PROTECTED = /^you can(?:['’]t be [a-z ]{1,40} by [a-z ]{1,60}| breathe (?:air and water|underwater))$/i;
/** The player sees this advantage in the text. It does not bind the value behind it. */
const ALWAYS_ADVANTAGE = /^you have advantage on [a-z ]*saving throws(?: against [a-z ,]{1,60})?$/i;
const MODE = "(climb|swim|fly|burrow)(?:m?ing)?";
const HOW_FAST = "(?:equal to your (?:current |base )?(?:walking |movement )?speed|of (\\d+) feet)";
const SPEEDS = new RegExp(`^you (?:have|gain) an? (?:magical )?${MODE} speed(?: and an? ${MODE} speed)? ${HOW_FAST}(?: and can hover)?$`, "i");
const WALK = /^your (?:walking )?speed increases by (\d+)(?: feet)?$/i;

const NAMED_LEVEL = "(?:an?|another) ([a-z' -]{2,30}) level|a level in the ([a-z' -]{2,30}) class";
/** "Your hit point maximum increases by 3, and it increases by 1 again whenever you gain a level in this class" */
const HIT_POINTS = new RegExp(`^your hit points? maximum (?:also )?increases by (\\d+)(?: points?)?,? and (?:it )?increases by (\\d+) (?:again )?`
	+ `(?:whenever|each time|every time) you gain (?:a level( in this class)?|${NAMED_LEVEL})$`, "i");
/** "Your hit point maximum increases by 1 per mystic level" */
const HIT_POINTS_PER_LEVEL = /^your hit points? maximum increases by (\d+) (?:per|for (?:each|every)) (?:([a-z' -]{2,30}) )?level$/i;
const HIT_POINTS_OF_LEVEL = /^your hit points? maximum increases by an amount equal to (twice )?your (?:([a-z' -]{2,30}) )?level$/i;
/** "increases by an amount equal to 10 + your level", "increases by 1 for each level you have attained" */
const HIT_POINTS_OF_ITEM = /^your hit points? maximum increases by (?:an amount equal to (\d+) (?:\+|plus) your level|(\d+) for each level you have attained)$/i;
const ABILITY = "(strength|dexterity|constitution|intelligence|wisdom|charisma)";
const NO_ARMOR = "(?:(?:while|when|if) )?(?:you (?:aren['’]t|are not) wearing (?:any )?armou?r|you(?: are wearing| wear) no armou?r|unarmou?red)";
const NO_SHIELD = "( (?:and|or) (?:(?:not )?(?:wielding|using) a|wield no) shield)?";
/** "While you aren't wearing armor, your base Armor Class equals 10 plus your Dexterity and Charisma modifiers" */
const CLASS_IS = "(?:your (?:base )?(?:ac|armor class) (?:is equal to|is|equals|becomes)|you can calculate your (?:ac|armor class) as)";
const ARMOR_CLASS = new RegExp(`^${NO_ARMOR}${NO_SHIELD}, ${CLASS_IS} (\\d+) (?:\\+|plus) `
	+ `your ${ABILITY}(?: modifier)?(?: (?:and|\\+ your|plus your) ${ABILITY})?(?: modifiers?)?$`, "i");

/** "You can't use a shield and gain this benefit", behind the sentence with the armor class. */
const SHIELD_ENDS_IT = /^you (?:can['’]t|cannot) (?:use|wield) a shield and (?:still )?(?:gain|have) (?:the|this|these) benefits?\b/i;

/** The character is always in its own aura, so a value for "you and your allies" is one for the character. */
const AURA = new RegExp("^(?:[^.;]{1,200}; )?you and (?:your allies (.+) while in (?:your|the) aura(?: of [a-z]+)?"
	+ "|(?:(?:any )?friendly creatures|(?:your )?allies) within \\d+ feet of you (.+?)(?: while (?:you are|you['’]re) conscious)?)$", "i");
/** What happens to somebody else in the aura is no limit for the character. */
const ENDS_FOR_ONE = /\b(?:neither benefit|this benefit doesn't) works? against that creature\b/i;
const ALLY_ENTERS = /^if an? (?:[a-z]+ )?(?:ally|creature) enters the aura\b/i;

/** The types of a list such as "fire, cold, and acid", or null when one of the words is no type. */
function damageTypes (text) {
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
	[LIMITED_RESISTANCE, (m, out) => {
		const types = damageTypes(m[1]);
		if (types) out.resist.push(`${types.join(", ")} from ${lc(m[2])}`);
		return Boolean(types);
	}],
	[SPELL_RESISTANCE, (m, out) => {
		out.resist.push("damage from spells");
		return true;
	}],
	[IMMUNITY, readImmunity],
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
	[WIDER_SENSE, (m, out) => {
		const same = out.senses.find(s => s.sense === lc(m[1]));
		if (!same) return false;
		same.more = Number(m[3]);
		same.ofSpecies = Boolean(m[2]);
		return true;
	}],
	[SPEEDS, (m, out) => {
		for (const mode of [m[1], m[2]].filter(Boolean)) out.speeds.push({mode: lc(mode), feet: Number(m[3]) || null});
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
	[HIT_POINTS_OF_ITEM, (m, out) => {
		out.rules.push(m[1] ? {hpPerLevel: 1, hpFlat: Number(m[1])} : {hpPerLevel: Number(m[2])});
		return true;
	}],
	[ARMOR_CLASS, (m, out) => {
		const [, noShield, base, ...abilities] = m;
		out.armorClass = {base: Number(base), abilities: abilities.filter(Boolean).map(name => lc(name).slice(0, 3)), shield: !noShield};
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

/** Reads "you have ..., and you gain ...". True when the sentence gives a value. */
function readValue (text, out) {
	const cut = text.search(/, and (?:you|your|when|whenever)\b/i);
	const head = (cut < 0 ? text : text.slice(0, cut)).replace(/^you (?:also|now) /i, "you ");
	const tail = cut < 0 ? "" : text.slice(cut + 6);
	const hasOwnTail = /^your?\b/i.test(tail);
	if (hasOwnTail && LIMITED_CLAUSE.test(tail)) return false;
	const [form, read] = VALUES.find(([expr]) => expr.test(head)) || [];
	const isValue = form ? read(form.exec(head), out, head) : readEffect(head, out) || (hasOwnTail && (PROTECTED.test(head) || ALWAYS_ADVANTAGE.test(head)));
	if (isValue && hasOwnTail) readValue(tail, out);
	return isValue;
}

/** Some books speak of the character by its class: "the paladin gains". */
function addressed (body, className) {
	const gains = `the ${className} gains `;
	return className && lc(body).startsWith(gains) ? `you gain ${body.slice(gains.length)}` : body;
}

/** A sentence without the words before its value, such as "At 6th level, in addition, ". It speaks to the character. */
function bodyOf (line, isOnlyEntry, className) {
	const at = AT_LEVEL.exec(line);
	const words = line.slice(at?.[0].length || 0).replace(WHO_DEALS, "").replace(HOW_IT_CHANGES, "").replace(HAS_NO_PART, "you ").replace(HAS_ITS_OBJECT, "")
		.replace(NEEDS_NO_FOOD, "").replace(CRITICAL_IS_NORMAL, "");
	const body = words.replace(JOINED, "").replace(isOnlyEntry ? /[.,]$/ : /\.$/, "");
	const [, ofAllies, ofCreatures] = AURA.exec(body) || [];
	const value = ofAllies || ofCreatures;
	return {body: value ? `you ${value}` : addressed(body, className), fromLevel: at ? Number(at[1]) : 0};
}

const ARMOR_KINDS = "((?:light|medium|heavy)(?:(?:, |,? or )(?:light|medium|heavy))*)";
/** "While wearing heavy armor, you have", also behind a first part: "Your weapons are magic weapons, and while you are ..." */
const IN_ARMOR = new RegExp(`^(?:[^,]{3,60}, and )?while (?:you(?: are|'re) )?wearing ${ARMOR_KINDS} armor, (?=you (?:have|gain) )`, "i");
/**
 * The defenses that a feature gives only to a character that wears such armor: [{kinds: ["heavy"], values}]. It reads the
 * text and the lists without names. A named block can be an option.
 */
export function defensesInArmor ({entries}) {
	const lists = (Array.isArray(entries) ? entries : []).flatMap(entry => (entry?.type === "list" ? entry.items || [] : [entry]));
	return lists.filter(text => typeof text === "string").flatMap(sentences).flatMap(line => {
		const [start, kinds] = IN_ARMOR.exec(line) || [];
		const values = start && sentenceValues(line.slice(start.length));
		return values ? [{kinds: lc(kinds).split(/,? or |, /), values}] : [];
	});
}

/** What a sentence without a value starts. It changes `state`, which counts for all that comes after it. */
function readState (line, body, state) {
	const rest = line.slice(0, MAX_SENTENCE).replace(HARMLESS, "");
	if (PICKS_SOME.test(rest)) state.pick = true;
	if (UNARMORED.test(body)) {
		state.unarmored = true;
		return;
	}
	if (STARTS.test(rest)) state.time = true;
	if (CHOICE.test(rest) || PICKED_ONCE.test(rest) || OPENS_PARTS.test(rest)) state.choice = true;
}

/** What a value or a feature depends on, or null: an action or a state, a choice, or no armor. */
function limitOf ({time, choice, unarmored}) {
	if (time) return "time";
	if (choice) return "choice";
	return unarmored ? "unarmored" : null;
}

/** The feature that a reference names, or null for another entry. */
function refOf (entry) {
	if (entry.type === "refClassFeature") return entry.classFeature;
	return entry.type === "refSubclassFeature" ? entry.subclassFeature : null;
}

/**
 * `state` tells what the text before this entry started: `time` for an action or a state, `choice` for a choice,
 * `unarmored`, and `pick` when the player takes only some of the features.
 */
function readEntries (entries, state, out, level, depth) {
	const now = {...state};
	const texts = entries.map(e => (typeof e === "string" ? sentences(e) : []));
	// A very long sentence has no known form, and it can say anything.
	if (texts.flat().some(line => line.length > MAX_SENTENCE || (LIMITS.test(line) && !ALLY_ENTERS.test(line) && !ENDS_FOR_ONE.test(line)))) now.time = true;
	if (texts.flat().some(line => BREWS.test(line))) now.time = true;
	if (texts.flat().some(line => LEARNED.test(line))) now.choice = true;
	entries.forEach((e, i) => {
		for (const line of texts[i]) {
			// A named part with a price is one that the player buys.
			if (depth && /^cost: /i.test(line)) now.choice = true;
			const {body, fromLevel} = bodyOf(line, entries.length === 1, out.of.className);
			if (out.armorClass && SHIELD_ENDS_IT.test(body)) out.armorClass.shield = false;
			const isValue = !limitOf(now) && fromLevel <= level && readValue(body, out);
			if (!isValue) readState(line, body, now);
		}
		if (!e || typeof e !== "object" || depth > 6) return;
		const ref = refOf(e);
		if (ref) {
			if (limitOf(now)) out.bound.set(String(ref), limitOf(now));
			if (now.pick) out.picks.add(String(ref));
			return;
		}
		if (![undefined, "entries", "section", "options", "list", "item"].includes(e.type)) return;
		const inner = {...now, choice: now.choice || e.type === "options"};
		// The points of a list do not depend on each other.
		if (Array.isArray(e.items)) for (const item of e.items) readEntries([item], inner, out, level, depth + 1);
		if (Array.isArray(e.entries)) readEntries(e.entries, inner, out, level, depth + 1);
		if (typeof e.entry === "string") readEntries([e.entry], inner, out, level, depth + 1);
	});
}

/** "You now have resistance to a damage type determined by your patron's kind: bludgeoning (dao), thunder (djinni), ..." */
const BY_KIND = /^you (?:now )?have resistance to a damage type determined by your patron's (?:genie )?kind: ((?:(?:, |,? or )?[a-z]+ \([a-z]+\))+)\.$/i;
/** The resistance for each kind of patron that a feature names: Map of the kind to its damage type. Most features have none. */
export function resistanceByKind ({entries}) {
	const lines = (Array.isArray(entries) ? entries : []).flatMap(entry => (typeof entry === "string" ? sentences(entry) : []));
	const list = lines.map(line => BY_KIND.exec(line)?.[1]).find(Boolean) || "";
	const rows = [...lc(list).matchAll(/([a-z]+) \(([a-z]+)\)/g)];
	return new Map(rows.filter(([, type]) => DAMAGE.has(type)).map(([, type, kind]) => [kind, type]));
}

const CHOOSES_TYPE = /^(?:you )?choose one of (?:the following|those|these)(?: damage)? types(?: of damage)?: ([a-z, ]{5,120})\.$/i;
const HAS_CHOSEN_TYPE = /^you (?:have|gain) resistance to (?:that|the chosen) (?:damage type|type of damage)(?:\.|, and when(?:ever)? )/i;
/** The player can choose another type later, or the choice depends on something. */
const CAN_CHANGE = /\b(?:changes?|different|another|replaces?|whenever|finish|until|start of)\b/i;

/** The damage types of which the player chooses one for good, as a list, or null. The next sentence gives the resistance. */
function chosenResistance (entries) {
	const lines = entries.flatMap(e => (typeof e === "string" ? sentences(e) : []));
	const at = lines.findIndex(line => CHOOSES_TYPE.test(line));
	if (at < 0 || !HAS_CHOSEN_TYPE.test(lines[at + 1] || "") || lines.some(line => CAN_CHANGE.test(line))) return null;
	if (lines.slice(0, at).some(line => STARTS.test(line.replace(HARMLESS, "")))) return null;
	return damageTypes(CHOOSES_TYPE.exec(lines[at])[1]);
}

/** Empty values in the form of `fixedValues`. */
const noValues = () => ({resist: [], immune: [], vulnerable: [], conditionImmune: [], senses: [], speeds: [], walk: 0, rules: [], armorClass: null});

/**
 * The values of one sentence in the form of `fixedValues`, or null. It does not ask what the sentence depends on: the
 * caller knows it, see text-states.js.
 */
export function sentenceValues (sentence) {
	const out = {...noValues(), of: {className: "", level: 1}};
	if (!readValue(sentence.replace(/\.$/, ""), out)) return null;
	delete out.of;
	return out;
}

const fixedCache = new WeakMap();
/**
 * What a feature of a class or a subclass always gives: {resist, immune, vulnerable, conditionImmune, senses: [{sense, feet, more?,
 * ofSpecies?}], speeds: [{mode, feet}], walk, rules, armorClass, bound, picks}. `rules` are hit points and the bonuses of
 * text-effects.js in the form of FLAT_EFFECTS, and `armorClass` is {base, abilities, shield} for a character without
 * armor. `more` counts instead of `feet` for a character that has the sense already. `feet` null is a speed equal to the
 * walking speed. `walk` is added to it. A value that depends on an action, a time, a state or a choice gives nothing.
 * `bound` has the features that the text names after such words, with "time", "choice" or "unarmored" (no armor is the
 * only condition). `picks` has the ones of which the player takes only some. `resistOneOf` are the damage types of which
 * the player chooses one for good, or null.
 */
export function fixedValues (ent) {
	let hit = fixedCache.get(ent);
	if (hit) return hit;
	hit = {...noValues(), bound: new Map(), picks: new Set()};
	// `of` is only for the forms that need the class or the level of the feature.
	hit.of = {className: lc(ent.className), level: Number(ent.level) || 1};
	hit.resistOneOf = null;
	if (Array.isArray(ent.entries)) {
		readEntries(ent.entries, {}, hit, Number(ent.level) || 0, 0);
		hit.resistOneOf = chosenResistance(ent.entries);
	}
	delete hit.of;
	fixedCache.set(ent, hit);
	return hit;
}

const LEVEL_OF = "(?:(?:(?:starting|beginning) )?at (\\d+)(?:st|nd|rd|th) level,? )?";
const SCORES = `your ((?:${ABILITY_NAMES})(?:(?:, | and |, and )(?:${ABILITY_NAMES}))*)(?: ability)? scores?(?: each| both)? increases? by (\\w+)`;
const NEW_MAXIMUM = "your maximum for (?:(?:this|that|those|these)(?: ability)? scores?|[a-z]+) is now (\\d+)";
/** "Your Strength and Constitution scores increase by 4, to a maximum of 25.", also with the maximum behind it. */
const SCORES_AND_MAXIMUM = new RegExp(`^${LEVEL_OF}${SCORES}(?:,? (?:up )?to a maximum of (\\d+)|[,;]? and ${NEW_MAXIMUM})\\.$`, "i");
const SCORES_ONLY = new RegExp(`^${LEVEL_OF}${SCORES}\\.$`, "i");
const MAXIMUM_ONLY = new RegExp(`^${NEW_MAXIMUM.replace("your", "(?:your|the)")}\\.$`, "i");

/**
 * The increases of ability scores that a feature of a class gives for good in its own text, as [{amounts: {str: 4}, max}].
 * An increase counts only with its maximum, and only outside of named blocks: those can be options, or end after a time.
 */
export function scoreIncreases ({ability, level, entries}) {
	if (ability || !Array.isArray(entries)) return [];
	return entries.filter(entry => typeof entry === "string").flatMap(text => {
		const lines = sentences(text);
		return lines.flatMap((line, i) => {
			const whole = SCORES_AND_MAXIMUM.exec(line);
			const [, from, names, number] = whole || SCORES_ONLY.exec(line) || [];
			const max = Number(whole ? whole[4] || whole[5] : MAXIMUM_ONLY.exec(lines[i + 1] || "")?.[1]);
			const amount = numberOf(number);
			if (!amount || !max || (from && Number(from) !== level)) return [];
			const named = names.match(new RegExp(ABILITY_NAMES, "gi")).map(abilityOf);
			return [{amounts: Object.fromEntries(named.map(one => [one, amount])), max}];
		});
	});
}

const ABILITY_BONUS = /^(?:(?:while|when) [^,]{1,100}, )?your (strength|dexterity|constitution|intelligence|wisdom|charisma)(?: score)? increases by (\w+), to a maximum of (\d+)(?=[.,]| while |$)/i;
/** "Your Strength score increases by 4 and can exceed 20, but not 30": it counts on top of the fixed score of a belt. */
const OVER_FIXED_SCORE = /\byour (?:strength|dexterity|constitution|intelligence|wisdom|charisma) score increases by \w+ and can exceed 20, but not (\d+)/i;
/** The maximum of a bonus to an ability score that counts after the fixed scores of other items, or 0. */
export function maximumOverFixed (entries) {
	const line = allTexts(entries).flatMap(sentences).find(text => OVER_FIXED_SCORE.test(text));
	return line ? Number(OVER_FIXED_SCORE.exec(line)[1]) : 0;
}

/**
 * The maximum that the text of an item names for its bonus to an ability score, for example "Your Strength score
 * increases by 2, to a maximum of 20." The data has no field for it. Infinity when no sentence has this form.
 */
export function abilityMaximum (entries, ability, amount) {
	const found = [];
	const readLine = line => {
		const [, name, bonus, maximum] = ABILITY_BONUS.exec(line) || [];
		if (name && ABILITIES.find(ab => lc(name).startsWith(ab)) === ability && numberOf(bonus) === amount) found.push(Number(maximum));
	};
	allTexts(entries).flatMap(sentences).forEach(readLine);
	return found.length ? Math.max(...found) : Infinity;
}

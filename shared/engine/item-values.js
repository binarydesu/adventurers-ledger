// What an item gives only in its text while it is in use: "While wearing these goggles, you have darkvision out to a range
// of 60 feet." The books often leave the fields of the data empty, and homebrew does it even more. The module brings the
// sentences of an item into the form of a feature, and the readers of features then find the values. A value that has a
// field in the data does not count again.
import {lc, stripTags} from "../util.js";
import {allTexts, sentences} from "./feature-text.js";
import {DEFENSE_KINDS} from "./own-defenses.js";
import {fixedValues, LIMITS} from "./fixed-values.js";
import {readLasting} from "./text-states.js";
import {textProficiencies} from "./text-proficiencies.js";

// ---------- From the words of an item to the words of a feature ----------

const USING = "(?:wear(?:ing)?|hold(?:ing)?|carry(?:ing)?|wield(?:ing)?|grasp(?:ing)?|attuned to|bonded (?:to|with))";
/** The item itself: "this armor", "it", "Snicker-Snack". Any other word can be a condition: "while wearing no armor". */
const OTHER_STATE = "\\b(?:and|no|not|without|within|against|until|sunlight|light|darkness|underwater|awakened|exalted|expanded|indoors|outdoors"
	+ "|hood (?:up|down)|(?:this|that) (?:state|form))\\b";
const ITSELF = `(?:this|these|the|it|them|either|both|your|[A-Z])(?:(?!${OTHER_STATE})[^,.:;]){0,70}?`;
const IN_USE = `(?:[Ww]hile|[Ww]hen|[Ii]f|[Aa]s long as) (?:(?:you(?:'re| are)? |the wearer is )?(?:${USING}(?: (?:or|and) )?){1,2} ${ITSELF}`
	+ "(?: and (?:are )?attuned to it)?|worn|(?:this|the) [a-z', -]{2,60} (?:orbits your head|is on your (?:skin|person|body)))";
const JOINED = "(?:(?:[Ii]n addition|[Aa]dditionally|[Aa]lso|[Ff]urther(?:more)?|[Mm]oreover), )?";
/** "While you wear this cloak, " */
const BEFORE = new RegExp(`^${JOINED}${IN_USE}(?:, | (?=you (?:have|gain|add|can)\\b))`);
const ADDED = new RegExp(`^${JOINED}`);
/** " while you wear this cloak", also in "Whenever you roll Initiative while the bow is on your person, you can roll 1d10" */
const BEHIND = new RegExp(`,? ${IN_USE}(?=[.:]?$|(?<=^[Ww]hen(?:ever)? you roll [Ii]nitiative .*), you )`);
/** "The cloak grants you", "it grants a +2 bonus": the item gives it. */
const GIVES = /^(?:it|they|(?:this|these|the|its|[A-Z])[A-Za-z' -]{1,60}?)(?: also)? (?:grants?|gives?|provides?) (?:(?:you|(?:its|the) (?:wearer|wielder|bearer|holder|owner|user)) )?(?=an? |\+\d|resistance|immunity|darkvision|proficiency|advantage|the following)/i;
/** "A flute of extraordinary quality that grants +2 to Performance checks" */
const THAT_GIVES = /^an? [a-z][a-z' -]{3,80} that (?:grants?|gives?) (?:you )?(?=an? \+\d|\+\d)/i;
const WEARER = new RegExp("^(?:(?:the|its) (?:wearer|wielder|bearer|holder)|a (?:creature|character) (?:attuned to (?:it|(?:this|the) [a-z' -]{3,40}?)"
	+ "|(?:with|holding|carrying|looking through) the [a-z' -]{3,40}?(?: in its possession)?)) (?:also )?(gains?|receives?|has|is|can)\\b", "i");
/** Behind "While wearing this helmet,": the creature is the wearer. */
const SOME_CREATURE = /^a creature (gains|has|is|can)\b/i;
/** "To its intended wearer, the armor grants advantage": the species stands in the attunement. */
const INTENDED = /^to its intended wearer, (?=the\b)/i;
/** "This battleaxe floats on water, and grants its bearer advantage on": what stands before it is no value. */
const ALSO_GRANTS = /^(?:this|the) [^.;:]{3,80},? and (?:grants?|gives?) (?:its (?:bearer|wearer|wielder)|you) (?=advantage\b)/i;
/** "Using a crowbar grants advantage to Strength checks" */
const USING_IT = /^using an? [a-z' -]{3,30} (?:grants|gives you) advantage (?:to|on) /i;
/** "You and your allies gain the following benefits: Each subject has Advantage on its Initiative rolls." */
const EACH_SUBJECT = /^each subject has (advantage on) its (?=initiative rolls\.?$)/i;
const VERBS = {__proto__: null, gain: "gain", gains: "gain", receive: "gain", receives: "gain", has: "have", is: "are", can: "can"};
/** A sentence with several values: "you know Aquan, you gain a swim speed of 60 feet, and it grants you ...". */
const NEXT_VALUE = /,? and (?=(?:have|gain|are immune|add|can (?:speak|understand))\b|your (?:walking )?speed increases\b)|(?:, and |, |,? and |,? but (?=you (?:have|are)\b))(?=(?:you(?: also)? (?:have|gain|are|can|know|add|always)|it(?: also)? (?:grants?|gives?))\b)/;
/** Words that can belong to all values of a sentence, so it stays as it is. */
const CONDITION = /\b(?:while|when|whenever|until|unless|if|during|for (?:the next |up to )?(?:\d+|one|an?|ten) (?:minute|hour|round|turn|day)s?|for the next (?:minute|hour|day)|as an? (?:[a-z]+ )?(?:action|reaction))\b/i;
/** "a +2 bonus to damage rolls made with such weapons": the weapons stand before it. */
const SUCH_WEAPONS = /\bproficiency with (?:the )?([a-z -]{3,60}), and\b(.*) made with such weapons\b/i;
/** What says nothing about a value: nobody plays an incapacitated character, and the weight is not on the sheet. */
const HARMLESS = /(?: as long as| if| unless|,? provided) (?:you|the (?:wearer|bearer|wielder)) (?:aren't|isn't|are not|is not|are|is) incapacitated(?=\.?$)|, and your (?:walking )?speed isn't reduced\b[^.]*|(?<=\bto produce a critical hit) when hitting its target(?=\.?$)/gi;
/** What the sheet does not have, because only the DM knows it: the cover of a target and its distance. */
const AIMING = /(?<=^you )ignore half cover when making a ranged weapon attack roll,(?: and)? you (?=gain\b)|, and using a ranged weapon at long range doesn't impose disadvantage on your attack rolls?(?: with it)?(?=\.?$)/gi;
/** "The shield whispers warnings, granting a +2 bonus to initiative" */
const GRANTING = /^(?:the|this|your) [^.;:]{1,100}, granting (?:you |its (?:wearer|bearer|wielder) )?(?=an? \+\d)/i;

/** Words beside a value that the sheet has in another place, or that only explain it. */
const SAYS_LITTLE = new RegExp(" determined by the [a-z' -]{3,40} rarity\\b|,? and you can use the following properties(?=[.:]?$)"
	+ "|(?<=^you )can use (?:it|this [a-z]+|the [a-z]+) as a spellcasting focus for your spells,(?: and)? you (?=gain\\b)"
	+ "|(?<=^you )can stand on and move across [^,]{3,60}, (?:you can hold your breath [^,]{3,50}, )?and you (?=gain\\b)"
	+ "|^you are always under the effect of the [^,]{3,60} spell, (?=your\\b)|,? and it can be used as an? [^.]{3,90}(?=\\.?$)", "gi");
/** What is a sentence of its own: "a +5 bonus to AC and gain 5 temporary hit points", "+1 to AC, and it can be used as a weapon that deals 1d4 damage". */
const OWN_SENTENCE = [
	[/(?<=\bbonus to (?:ac|armor class)) and (?=gain \d+ temporary hit points\b)/gi, ". You "],
	[/,? and (?=it can be used as an? [^.]{3,60}weapon[^.]{3,60} damage\b)/gi, ". Also, "],
];
const inOwnSentences = line => OWN_SENTENCE.reduce((words, [form, start]) => words.replace(form, start), line).split(/(?<=\.) (?=(?:You|Also,) )/);

/** "a passive +5 to Charisma (Persuasion) checks" */
const PASSIVE = /\ba passive (\+\d{1,2}) to (?=[^.]{3,60} checks?\b)/i;
/** "Your proficiency bonus to Arcana and History checks is doubled" */
const DOUBLED = /^your proficiency bonus (?:to|for|on) ([^.]{3,80}) checks is doubled(?=\.?$)/i;

/** "You double your Proficiency Bonus if it applies to an Intelligence check" */
const DOUBLES = /^you double your proficiency bonus if it applies to (an? [a-z() ]{5,60} check)(?=\.?$)/i;

/** "checks you make while wearing the hood", when the words about the use are gone */
const MADE_WITH_IT = /(?<=\b(?:checks?|throws?|rolls?)) (?:you make|made)(?=\.?$)/i;

/** The sentence as one of a feature, without the words that say that the item is in use. */
function toFeature (sentence) {
	const ownWords = sentence.replace(BEFORE, "");
	const isUsed = ownWords !== sentence;
	const inUse = (isUsed ? ownWords.replace(SOME_CREATURE, (_, verb) => `you ${VERBS[lc(verb)]}`) : ownWords)
		.replace(INTENDED, "").replace(USING_IT, "you have advantage on ").replace(EACH_SUBJECT, "you have $1 ")
		.replace(ADDED, "").replace(BEHIND, "").replace(HARMLESS, "").replace(MADE_WITH_IT, "").replace(AIMING, "")
		.replace(SAYS_LITTLE, "")
		.replace(PASSIVE, "a $1 bonus to ")
		.replace(DOUBLED, "Your proficiency bonus is doubled for any ability check you make that uses $1")
		.replace(DOUBLES, "Whenever you make $1, your proficiency bonus is doubled if it applies to the check");
	const plain = [GIVES, THAT_GIVES, GRANTING, ALSO_GRANTS].reduce((words, gives) => words.replace(gives, "you gain "), inUse)
		.replace(WEARER, (_, verb) => `you ${VERBS[lc(verb)]}`);
	return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** "You gain a +1 bonus to AC, and if you have temporary hit points, you also have resistance to nonmagical damage." */
const VALUE_AND_CASE = /^(you (?:gain|have) an? \+\d+ bonus to [^,.]{2,60}), and (?=(?:if|when|while) you\b)/i;

/** The parts of a sentence that each give a value to the character. */
function partsOf (line) {
	const [both, value] = VALUE_AND_CASE.exec(line) || [];
	if (value) return [...partsOf(`${value}.`), toFeature(line.slice(both.length))];
	if (CONDITION.test(line) || !/^your?\b/i.test(line)) return [line];
	const parts = line.replace(/\.$/, "").split(NEXT_VALUE);
	return parts.map(part => `${toFeature(/^(?:have|gain|are|add|can (?:speak|understand))\b/i.test(part) ? `you ${part}` : part)}.`);
}

/** "In addition, attuned to the rapier, you have": a word is missing. */
const ATTUNED = /^(in addition, )?(?=attuned to (?:the|this) [a-z' -]{3,40}, you\b)/i;
/** "When the circlet reaches an exalted state, you gain": the data has this text only in the item of such a state. */
const REACHED = /^when the [^,.:]{3,60} reaches an? (?:awakened|exalted) state, (?=you\b)/i;
/** The sentences of one text: {text, isOwn}. `isOwn` says that the sentence names the use of the item as its condition. */
function linesOf (text) {
	return sentences(text).flatMap(inOwnSentences).map(line => line.replace(ATTUNED, "$1while ")).flatMap(sentence => {
		const isOwn = BEFORE.test(sentence) || BEHIND.test(sentence) || REACHED.test(sentence);
		const line = toFeature(sentence.replace(REACHED, ""))
			.replace(SUCH_WEAPONS, (_, names, middle) => `proficiency with ${names}, and${middle} made with ${names}`);
		return partsOf(line).map(part => ({text: part, isOwn}));
	});
}

const STATE_NAME = /\b(?:dormant|awakened|exalted|stirring|ascendant|slumbering|rank|level|form|cursed?|random)\b|\d/i;
/** "You gain the following benefits:", when the words about the use are gone. */
const LISTS_BENEFITS = /^(?:at (?:this|the) [^,.:]{3,60}, )?you (?:also )?(?:gain|have) (?:all )?the following (?:additional )?benefits?[:.]+$/i;

/** The player or the hour picks one of the parts: "choose one of the following options". */
const ONE_OF_PARTS = /\b(?:choose|choice|one of the following|depending on|based on|transforms? into)\b/i;
/** "fire or lightning damage (your choice)", "up to 6 creatures of your choice": this picks no part. */
const SMALL_CHOICE = / ?\((?:of )?your choice\)|(?<=\b(?:creatures?|targets?|all(?:y|ies)|points?|objects?)) of your choice\b/gi;
const picksPart = entry => typeof entry === "string" && ONE_OF_PARTS.test(entry.replace(SMALL_CHOICE, ""));
/** "Strange Sight (Rare+)": the data has this part only in the items of such a rarity, so it is there with the item. */
const OF_RARITY = /\((?:uncommon|rare|very rare|legendary)\+?\)$/i;
/** A named part that says what the item does. One such as "Awakened" is a state of the item. */
const isNamedPart = ({type, name}) => [undefined, "entries"].includes(type) && Boolean(name) && !STATE_NAME.test(name);

const BY_ACTION = /\byou can (?:use|take|spend) (?:an?|your) (?:bonus |magic )?action\b/i;

/** Whether a sentence binds its part to an action, a time or a choice. */
const isBound = entry => typeof entry === "string" && (CONDITION.test(entry) || picksPart(entry));

/**
 * The entries in the words of a feature: {own, apart, rest}. `apart` are named parts of their own. A sentence with its
 * own condition does not depend on the ones before it. The same goes for a list behind it: "While you hold the pick, you
 * gain the following benefits:".
 */
function splitOwn (entries, onlyOwn, depth) {
	const [own, apart, rest] = [[], [], []];
	if (!Array.isArray(entries) || depth > 6) return {own, apart, rest};
	const lasting = [];
	const isOneOf = entries.some(picksPart);
	let isOwnList = false;
	for (const entry of entries) {
		const isBehindOwn = isOwnList;
		isOwnList = false;
		if (typeof entry === "string") {
			const lines = linesOf(entry);
			// "While wearing the cloak, you can use an action to speak its word. The wings give you ...": the action stays in front of
			// what it gives.
			const isFree = ({isOwn, text}) => isOwn && !LIMITS.test(text) && (onlyOwn || !BY_ACTION.test(text));
			const ownLines = lines.filter(isFree).map(line => line.text);
			// What only the use of the item limits is no part of an effect before it, and a time after it is not for it.
			const isLasting = text => !isBound(text) && !LISTS_BENEFITS.test(text) && !text.endsWith(":");
			lasting.push(...ownLines.filter(isLasting));
			own.push(...ownLines.filter(text => !isLasting(text)));
			isOwnList = Boolean(lines.at(-1)?.isOwn) && LISTS_BENEFITS.test(lines.at(-1).text);
			if (!onlyOwn) rest.push(lines.filter(line => !isFree(line)).map(line => line.text).join(" "));
			continue;
		}
		if (!entry || typeof entry !== "object") {
			rest.push(entry);
			continue;
		}
		const inner = {...entry};
		if (Array.isArray(entry.entries)) {
			const parts = splitOwn(entry.entries, onlyOwn, depth + 1);
			// A part that says itself when its values count does not depend on the text before it.
			const isApart = isNamedPart(entry) && !isOneOf && parts.own.length > 0 && !parts.own.some(isBound);
			if (OF_RARITY.test(entry.name || "") && !isOneOf) {
				apart.push(...parts.apart, {...entry, entries: [...parts.own, ...parts.rest]});
				continue;
			}
			// The item is in this state, so the part is no state to switch on.
			if (REACHED.test(entry.entries[0]) && !isOneOf) {
				apart.push(...parts.apart, {type: "entries", entries: [...parts.own, ...parts.rest]});
				continue;
			}
			if (isApart) apart.push({...entry, entries: parts.own});
			// What stands in one of several options counts only after the choice.
			if (!isOneOf) apart.push(...parts.apart);
			inner.entries = [...(isOneOf ? parts.apart : []), ...(isApart ? [] : parts.own), ...parts.rest];
		}
		if (Array.isArray(entry.items)) inner.items = asFeature(entry.items, onlyOwn, depth + 1);
		if (typeof entry.entry === "string") [inner.entry] = asFeature([entry.entry], onlyOwn, depth + 1).filter(text => typeof text === "string");
		(isBehindOwn && entry.type === "list" ? own : rest).push(inner);
	}
	if (!lasting.length || !(own.length || rest.length)) own.unshift(...lasting);
	else apart.unshift({type: "entries", entries: lasting});
	return {own, apart, rest: rest.filter(entry => entry !== "")};
}

/** The entries in the words of a feature, first what does not depend on the text before it. */
export function asFeature (entries, onlyOwn, depth = 0) {
	const {own, apart, rest} = splitOwn(entries, onlyOwn, depth);
	return apart.length ? [...apart, {type: "entries", entries: [...own, ...rest]}] : [...own, ...rest];
}

// ---------- Forms that only items have ----------

const TYPE = "([a-z]+)";
/** "If you already have resistance to fire damage from another source, you instead have immunity to fire damage." */
const RESISTS_TWICE = new RegExp(`^if you already have (?:damage )?resistance to ${TYPE}(?: damage)?(?: from another source)?, `
	+ `you (?:instead )?(?:have|gain) immunity to \\1(?: damage)?(?: instead)?\\.$`, "i");
/** "You gain proficiency in the History skill, or a +1 bonus to checks with that skill if already proficient." */
const SKILL_OR_BONUS = /^(you (?:gain|have) proficiency (?:in|with) the ([a-z ]+) skill), or a \+(\d+) bonus to checks with that skill if (?:you are |you're )?already proficient\.$/i;
/** "You are considered proficient with this armor even if you lack ..." */
const CAN_USE_IT = /^you (?:are (?:considered )?(?:proficient|trained)|(?:have|gain) proficiency) (?:with|in) (?:it|(?:this|the)(?: [a-z]+){1,3}?)(?: even if\b.*| once attuned to it)?\.$/i;

/** "If you aren't a dwarf, you gain the following additional benefits while wearing the belt:" */
const FOR_OTHER_SPECIES = /^if you (?:aren't|are not) an? ([a-z-]{3,30})(?: or (?:an? )?([a-z-]{3,30}))?, you (?:also )?(?:gain|have) the following (?:additional )?benefits?\b/i;

/** The lists for characters who are not of a species: [{species: names, entries}]. */
function forOtherSpecies (entries, depth = 0) {
	if (!Array.isArray(entries) || depth > 6) return [];
	return entries.flatMap((entry, i) => {
		if (typeof entry !== "string") return [...forOtherSpecies(entry?.entries, depth + 1), ...forOtherSpecies(entry?.items, depth + 1)];
		const [, ...species] = FOR_OTHER_SPECIES.exec(stripTags(entry)) || [];
		const list = entries[i + 1];
		return species.length && list?.type === "list" ? [{species: species.filter(Boolean).map(lc), entries: list.items}] : [];
	});
}

/** Takes the sentences of these forms out of the texts: {texts, twice, knownSkills, canUse}. */
function ownForms (entries) {
	const found = {twice: [], knownSkills: [], canUse: false};
	const read = line => {
		const [, type] = RESISTS_TWICE.exec(line) || [];
		if (type) {
			found.twice.push(lc(type));
			return "";
		}
		const [, gains, skill, bonus] = SKILL_OR_BONUS.exec(line) || [];
		if (skill) {
			found.knownSkills.push({skill: lc(skill), bonus: Number(bonus)});
			return `${gains}.`;
		}
		found.canUse ||= CAN_USE_IT.test(line);
		return line;
	};
	const walk = node => {
		if (typeof node === "string") return sentences(node).map(read).filter(Boolean).join(" ");
		if (Array.isArray(node)) return node.map(walk).filter(entry => entry !== "");
		if (!node || typeof node !== "object") return node;
		return {...node, ...(node.entries ? {entries: walk(node.entries)} : {}), ...(node.items ? {items: walk(node.items)} : {})};
	};
	const texts = walk(entries);
	return {...found, texts};
}

// ---------- The values ----------

/** The fields of an item that have a value of a rule already. */
const FIELD_OF_RULE = {
	ac: "bonusAc", saveBonus: "bonusSavingThrow", checkBonus: "bonusAbilityCheck", spellAttack: "bonusSpellAttack", spellDc: "bonusSpellSaveDc",
	score: "ability", speed: "modifySpeed", speeds: "modifySpeed", walkAtLeast: "modifySpeed",
};

/** A rule without the values that have a field, or null when nothing is left. */
function withoutFields (rule, item) {
	const left = Object.entries(rule).filter(([key]) => !item[FIELD_OF_RULE[key]]);
	const isValue = ([key]) => !["saves", "checks", "skills", "weapons", "scoreOf", "noArmor", "requiresArmor", "requiresWeapon"].includes(key);
	return left.some(isValue) ? Object.fromEntries(left) : null;
}

/** What a card does, it does once. Only a sentence about the deck itself counts. */
const DRAWS_CARD = /\bdraw(?:s|n|ing)? (?:a|an|the|any|one|this|cards?)\b.*\bcards?\b|\bdraw this card\b/i;
const NOTHING = {
	resist: [], immune: [], vulnerable: [], conditionImmune: [], senses: [], speeds: [], rules: [], armorClass: null,
	texts: [], proficiencies: [], twice: [], knownSkills: [], canUse: false, others: [], rolls: {changes: [], notes: []},
};

/** The codes of the item types with attacks: melee, ranged and two for ammunition. */
const WITH_ATTACKS = {__proto__: null, M: "weapon", R: "weapon", A: "ammunition", AF: "ammunition"};

/** A bonus of a weapon to attack rolls is only for this weapon, also when the sentence does not say it. */
function aboutItself ({changes, notes}, item) {
	const kind = WITH_ATTACKS[String(item.type || "").split("|")[0]];
	const isForWeapon = note => kind && note.kind === "bonus" && note.targets.includes("attack") && !/\bwith this\b/i.test(note.condition);
	return {changes, notes: notes.map(note => (isForWeapon(note) ? {...note, condition: `with this ${kind} ${note.condition}`} : note))};
}

const cache = new WeakMap();
/** What the entries of an item give, without a look at its fields. */
function readTexts (entries) {
	if (!Array.isArray(entries)) return NOTHING;
	let hit = cache.get(entries);
	if (hit) return hit;
	const isDeck = allTexts(entries).some(text => DRAWS_CARD.test(text));
	const {texts, ...forms} = ownForms(asFeature(entries, isDeck));
	const ent = {entries: texts};
	const {walk, rules, ...values} = fixedValues(ent);
	const others = forOtherSpecies(entries).map(({species, entries: list}) => ({species, senses: fixedValues({entries: list}).senses}));
	hit = {...values, ...forms, texts, others, rules: [...(walk ? [{speed: walk}] : []), ...rules], proficiencies: textProficiencies(ent).grants,
		rolls: readLasting(ent).always};
	cache.set(entries, hit);
	return hit;
}

/** "Until the target finishes a long rest, attack rolls against it score a critical hit on a roll of 19 or 20" */
const LIMITED_CRITICAL = /\b(?:until|against|during|while|for (?:the next|1|one))\b[^.]*\bcritical\b|\bcritical\b[^.]*\b(?:until|against|during|while)\b/i;
/** ", and when you hit a creature, it can't regain hit points until ...": the number does not depend on it. */
const NEXT_EFFECT = /(?<=\bcritical\b[^.]{0,60}\b20),? and when(?:ever)? you hit\b[^.]*/i;
/** Whether the only sentences of an item about its lower number for a critical hit have a condition. */
function isCriticalLimited (entries) {
	const lines = allTexts(entries || []).flatMap(sentences).filter(line => /\bcritical/i.test(line) && /\b1\d\b/.test(line));
	return lines.length > 0 && lines.every(line => LIMITED_CRITICAL.test(line.replace(NEXT_EFFECT, "")));
}

/** The rules for the critical hits of a weapon that are only for its own attacks. The text counts before the field of the data. */
export function ownCriticalRanges (item) {
	const inText = readTexts(item.entries).rules.filter(({criticalFor}) => criticalFor?.isOwn);
	const field = Number(item.critThreshold);
	if (inText.some(({criticalFrom}) => criticalFrom)) return inText;
	if (!(field >= 2 && field < 20) || !WITH_ATTACKS[String(item.type || "").split("|")[0]] || isCriticalLimited(item.entries)) return inText;
	return [{criticalFrom: field}, ...inText.filter(({criticalLess}) => criticalLess)];
}

/**
 * What the text of an item gives while the item is in use. What a field of the data has is not in it.
 * - `defenses`: [{kind, value}]
 * - `senses`, `speeds`, `rules`, `armorClass`: see `fixedValues`
 * - `proficiencies`: [{kind, grant}], see `textProficiencies`
 * - `twice`: the damage types that become an immunity for a character who has the resistance from elsewhere
 * - `knownSkills`: [{skill, bonus}], a bonus for a character who has the proficiency already
 * - `canUse`: the character is proficient with the item itself
 * - `others`: [{species, senses}], the senses for a character of another species than the named ones
 * - `rolls`: {changes, notes}, see `rollsOf` in text-rolls.js
 * - `texts`: the entries in the words of a feature, for the readers of attacks
 */
export function itemValues (item) {
	const {senses, speeds, rules, armorClass, proficiencies, twice, knownSkills, canUse, others, rolls, texts, ...found} = readTexts(item.entries);
	return {
		defenses: DEFENSE_KINDS.filter(kind => !item[kind]?.length).flatMap(kind => found[kind].map(value => ({kind, value}))),
		speeds: item.modifySpeed ? [] : speeds,
		rules: rules.map(rule => withoutFields(rule, item)).filter(Boolean),
		senses, armorClass, proficiencies, twice, knownSkills, canUse, others, texts, rolls: aboutItself(rolls, item),
	};
}

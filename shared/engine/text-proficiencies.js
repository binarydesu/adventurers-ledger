// The proficiencies that a feature of a class or a subclass gives only in its text, such as "You gain proficiency in
// Wisdom saving throws." The result has the grants of 5etools, so the same code adds them as the ones of a field. A text
// that this module does not know completely gives nothing: a missing proficiency is better than a wrong one.
import {READING, blocksOf} from "./feature-text.js";
import {ASKS, LISTS_OPTIONS, OPENS_PARTS, PICKED_ONCE} from "./pick-words.js";
import {LIMITS} from "./fixed-values.js";
import {numberOf} from "./number-words.js";
import {asSentences, usualProficiencyWords} from "./proficiency-wording.js";
import {ABILITIES, SKILLS, lc} from "../util.js";

const COUNT = "(an?|one|another|two|three|four|five|a different|any one|any two)";
const COUNTS = new Map([["a", 1], ["an", 1], ["another", 1], ["a different", 1], ["any one", 1], ["any two", 2]]);
const countOf = word => COUNTS.get(word) ?? numberOf(word);

const ABILITY_NAMES = new Map(["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"].map((name, i) => [name, ABILITIES[i]]));
const TOOL = /^(?:[a-z]+(?:s'|'s) (?:tools|supplies|utensils)|(?:disguise|forgery|herbalism|poisoner's|navigator's) (?:kit|tools)|(?:land|water) vehicles|vehicles \((?:land|water)\))$/;
const TOOL_GROUPS = new Map([
	["artisan's tool", "anyArtisansTool"], ["musical instrument", "anyMusicalInstrument"], ["gaming set", "anyGamingSet"], ["tool", "anyTool"],
]);
const WEAPON_PROPERTIES = "(two-handed|heavy|light|finesse|reach|thrown|loading|versatile)";

// ---------- One thing or a list of them ----------

/** "arcana, history, or religion" as names. */
const namesIn = text => text.replace(/^(?:either|both) /, "").split(/,\s*(?:(?:and|or|as well as) )?|\s+(?:and|or|as well as)\s+/)
	.map(name => name.replace(/^(?:the|either|or|and) |^an? (?=[a-z']+ kit$)/, "").replace(/ skills?$/, "").trim()).filter(Boolean);
const named = names => Object.fromEntries(names.map(name => [name, true]));
const choose = (from, count = 1) => ({choose: {from, count}});
const isSkill = name => Boolean(SKILLS[name]);
const CHOSEN = / ?(?:\(your choice\)|of your choice)$/;

const ANY_SAVE = /^(?:one|another|one additional|one other) saving throw of your choice(?: that you (?:don't|do not) already have)?$/;
/** The saving throws of "wisdom and charisma saving throws", or null for another text. */
function readSaves (text) {
	if (/^all saving throws$/.test(text)) return {save: named(ABILITIES)};
	if (ANY_SAVE.test(text)) return {save: choose(ABILITIES)};
	const [, picked] = /^one saving throw of your choice: (.{5,90})$/.exec(text) || [];
	if (picked) return readSaves(`${picked} saving throws`);
	const [, list] = /^(.{4,90}) (?:saving throws?|saves)(?: ?\(your choice\)| of your choice)?$/.exec(text) || [];
	const names = list ? namesIn(list) : [];
	if (!names.length || !names.every(name => ABILITY_NAMES.has(name))) return null;
	const saves = names.map(name => ABILITY_NAMES.get(name));
	return {save: / or /.test(list) ? choose(saves) : named(saves)};
}

const OF_CLASS = "(?:from )?(?:the )?(?:(?:class )?skills|(?:class )?skill list|list of (?:class )?skills) available to (?:an? )?([a-z -]{3,30}?)s?";
/** [text, match => the grant of skills or null]. */
const SKILL_CHOICES = [
	[new RegExp(`^${COUNT} (?:other |additional |more )?skills? of your choice$`), m => ({any: countOf(m[1])})],
	[
		new RegExp(`^${COUNT} (?:other |additional |more )?skills? of your choice ${OF_CLASS}(?: (?:at|as) (?:level 1|1st level))?$`),
		m => ({ofClass: m[2], count: countOf(m[1])}),
	],
	[
		new RegExp(`^the ([a-z ]{5,20}) skill or ${COUNT} skills? of your choice ${OF_CLASS}(?: at (?:level 1|1st level))?$`),
		m => (isSkill(m[1]) ? {ofClass: m[3], count: countOf(m[2]), also: m[1]} : null),
	],
	[
		new RegExp(`^(?:your choice of )?${COUNT} (?:of )?(?:the following|these)(?: skills)?(?: of your choice)?:? (.{5,300})$`),
		m => ofList(m[2], countOf(m[1])),
	],
	[
		new RegExp(`^(?:your choice of )?${COUNT} skills?(?: of your choice)? from:? (?:among )?(?:the following(?: list| skills)?: )?(.{5,300})$`),
		m => ofList(m[2], countOf(m[1])),
	],
];
function ofList (text, count) {
	const names = namesIn(text.replace(CHOSEN, ""));
	return names.length > count && names.every(isSkill) ? choose(names, count) : null;
}

function readSkillChoice (text) {
	for (const [form, read] of SKILL_CHOICES) {
		const m = form.exec(text);
		if (m) return read(m);
	}
	return / or /.test(text) ? ofList(text.replace(/^your choice of (?:the )?/, ""), 1) : null;
}

const WEAPONS_WITHOUT = new RegExp(`^all (?:(melee|ranged) )?(simple|martial) weapons that (?:don't have|lack) `
	+ `the ${WEAPON_PROPERTIES}(?: or ${WEAPON_PROPERTIES})? property$`);
const WEAPONS_WITH = new RegExp(`^(?:all )?(simple|martial) weapons that have the ${WEAPON_PROPERTIES}(?: or ${WEAPON_PROPERTIES})? property$`);
const filterText = (types, properties = []) => (
	[`type=${types.map(type => `${type} weapon`).join(";")}`, ...(properties.length ? [`property=${properties.join(";")}`] : [])].join("|")
);
const weaponFilter = (types, properties) => ({all: {fromFilter: filterText(types, properties)}});
/** "one type of one-handed melee weapon of your choice", "two martial weapons of your choice" */
const WEAPON_CHOICE = new RegExp(`^${COUNT} (?:(?:types?|kinds?) of )?(one-handed )?(?:(simple|martial) )?(?:(melee|ranged) )?weapons? of your choice$`);
/** A group of weapons that is no category, such as "martial ranged weapons", or null. */
function readWeaponGroup (text) {
	const plain = /^(?:all )?(?:(simple|martial) (melee|ranged)|(melee|ranged) (simple|martial)) weapons$/.exec(text);
	if (plain) return weaponFilter(plain.slice(1).filter(Boolean));
	const [, only] = /^all (melee|ranged) weapons$/.exec(text) || [];
	if (only) return weaponFilter(["simple", "martial", only]);
	const without = WEAPONS_WITHOUT.exec(text);
	if (without) return weaponFilter([without[2], without[1]].filter(Boolean), without.slice(3).filter(Boolean).map(name => `!${name}`));
	const withThem = WEAPONS_WITH.exec(text);
	if (withThem) return weaponFilter([withThem[1]], withThem.slice(2).filter(Boolean));
	const [found, count, oneHanded, category, range] = WEAPON_CHOICE.exec(text) || [];
	if (!found) return null;
	const types = [...(category ? [category] : ["simple", "martial"]), ...(range ? [range] : [])];
	return {choose: {fromFilter: filterText(types, oneHanded ? ["!two-handed"] : []), count: countOf(count)}};
}

const TOOL_CHOICE = new RegExp(`^${COUNT} (?:other |additional )?(?:(?:types?|sets?|kinds?) of )?`
	+ `(artisan's tool|musical instrument|gaming set|tool)s?(?: of your choice)?$`);
/** Unknown words that can also count for the other names: "one skill out of Deception", "one hand handed simple weapons" */
const LIMITS_THE_LIST = new RegExp(`^${COUNT} [^.]*\\b(?:out of|from|among)\\b|\\b(?:simple|martial)\\b.*\\bweapons?\\b`);
/** What one name of a list gives as {kind, grant}, or null. */
function readName (name) {
	// "You gain a gaming set (playing cards). You have proficiency with this gaming set": the player picks the one that it is.
	if (/^this (?:gaming set|musical instrument)$/.test(name)) return readName(`${name.replace("this", "one")} of your choice`);
	if (isSkill(name)) return {kind: "skill", grant: {[name]: true}};
	const [, category] = /^(?:all )?(simple|martial) weapons$/.exec(name) || [];
	if (category) return {kind: "weapon", grant: {[category]: true}};
	const [, armor] = /^(light|medium|heavy) armor$/.exec(name) || [];
	if (armor) return {kind: "armor", grant: {[armor]: true}};
	if (/^all armor$/.test(name)) return {kind: "armor", grant: {light: true, medium: true, heavy: true}};
	const weapons = readWeaponGroup(name);
	if (weapons) return {kind: "weapon", grant: weapons};
	if (/^shields?$/.test(name)) return {kind: "armor", grant: {shield: true}};
	if (TOOL.test(name)) return {kind: "tool", grant: {[name]: true}};
	const group = TOOL_CHOICE.exec(name);
	if (group && /your choice|^one other|^another/.test(name)) return {kind: "tool", grant: {[TOOL_GROUPS.get(group[2])]: countOf(group[1])}};
	// Only the data knows whether it is a weapon, so `Grants` looks there.
	return /^[a-z][a-z -]{2,30}$/.test(name) && !LIMITS_THE_LIST.test(name) ? {kind: "weaponName", grant: {[name]: true}} : null;
}

const BEGINS_WITH_COUNT = new RegExp(`^${COUNT} `);
/** A list such as "medium armor, shields, and martial weapons" as [{kind, grant}], or null. */
function readList (text) {
	const tools = /^(?:your choice of|one of the following(?: tools)?(?: of your choice)?:) (.{5,120})$/.exec(text);
	// "one martial melee weapon and one martial ranged weapon of your choice": the last words count for each name.
	const isChoice = CHOSEN.test(text);
	const names = namesIn(tools ? tools[1] : text)
		.map(name => (isChoice && BEGINS_WITH_COUNT.test(name) && !CHOSEN.test(name) ? `${name} of your choice` : name));
	if (/ or /.test(text)) return tools && names.every(name => TOOL.test(name)) ? [{kind: "tool", grant: choose(names)}] : null;
	const found = names.map(readName);
	// A name alone is no weapon for sure: "proficiency with it".
	return found.every(Boolean) ? found : null;
}

/** What stands behind "proficiency in" or "proficiency with", as [{kind, grant}], or null. */
function readObject (text) {
	const saves = readSaves(text);
	if (saves) return [{kind: "save", grant: saves.save}];
	const skills = readSkillChoice(text);
	if (skills) return [{kind: "skill", grant: skills}];
	const weapons = readWeaponGroup(text);
	return weapons ? [{kind: "weapon", grant: weapons}] : readList(text);
}

// ---------- One sentence ----------

const LEVEL = "(?:the )?(?:\\d+(?:st|nd|rd|th) level|level \\d+)";
const AT_CHOICE = `when you (?:choose|select|join|adopt|take|enter|reach|gain) [a-z' ]{1,60}?(?: at ${LEVEL})?`;
/** Words before the value that change nothing: "At 6th level, ", "When you choose this domain at 1st level, ". */
const LEAD = new RegExp([
	`^(?:also |additionally )?(?:starting |beginning )?(?:at|from|by) ${LEVEL}(?: ${AT_CHOICE},|,| (?=you ))`, `^${AT_CHOICE},`,
	`^upon choosing [a-z' ]{1,60}?(?: at ${LEVEL})?,`, "^in your [a-z' ]{3,40},", "^when [a-z' ]{2,30} accepts you as (?:his|her|its|their) [a-z' ]{3,30},",
	"^(?:in addition|additionally|also|moreover|furthermore|trained for [a-z]+),", "^you learn [a-z ,]{3,90}, and(?= you )",
].map(form => `${form} ?`).join("|"));
const ALREADY = /,? if you (?:don't|do not|didn't|did not|aren't|are not) (?:already )?(?:have (?:it|them|this proficiency|these proficiencies)|proficient(?: (?:in|with) (?:it|them))?)(?: already| before)?$/;
const GIVES = /^(?:you (?:also |now |instead |then )*(?:gain|have|choose to gain)|[a-z][a-z' -]{2,100} (?:grants?|gives?) you|[a-z][a-z' -]{2,60} causes you to gain) (?=(?:saving throw )?(?:proficiency|proficiencies|training) )/;
/** Where the next proficiency of the same sentence starts. */
const NEXT = /,? and (?:you (?:also )?(?:gain|have) )?(?=(?:proficiency |training )?(?:in|with) )/;
const OBJECT = /^(?:(?:proficiency|proficiencies|training) )?(?:in|with) (.+)$/;
/** Something else that the sentence also gives. */
const REST = new RegExp(",? "
	+ "(?:and (?:the following|you|your|when|have|can(?:'t|not)?|may|add|learn|increase|immediately|gain (?!(?:saving throw )?proficiency\\b))\\b"
	+ "|which\\b|along with the\\b|and (?:darkvision|resistance|immunity|advantage)\\b).*$");
/** "You can take this Bonus Action only if you haven't moved" limits the action, and not the proficiency before it. */
const LIMITS_ACTION = /^you can (?:take|use) this (?:bonus )?(?:action|reaction) only\b/i;
const BOUND = /\b(?:while|until|unless|when|whenever|during|only|if|for (?:the next |up to )?(?:\d+|one|an?|ten) (?:minute|hour|round|turn|day)s?)\b/;
/** "When the cleric chooses this domain, he or she gains": old books speak of the character by its class. */
function addressed (text, className) {
	const name = lc(className).split(" ").at(-1);
	if (!name || !text.includes(`the ${name} `)) return text;
	return text
		.replace(`when the ${name} chooses `, "when you choose ")
		.replace(new RegExp(`\\b(?:he or she|the ${name}) gains (?=proficiency )`, "g"), "you gain ");
}

/** The languages of ", and you learn to speak, read, and write Giant" behind a proficiency, as a list. */
function languagesBehind (rest) {
	const text = rest.replace(/^,? and /, "");
	return (!BOUND.test(text) && readLanguages(text)) || [];
}

/** The proficiencies of a sentence as [{kind, grant}], or null. `text` has no words before "you". */
function readSentence (text) {
	const start = GIVES.exec(text);
	if (!start) return null;
	const found = [];
	for (const part of text.slice(start[0].length).split(NEXT)) {
		if (BOUND.test(part)) return null;
		const rest = REST.exec(part)?.[0] || "";
		const [, object] = OBJECT.exec(part.slice(0, part.length - rest.length)) || [];
		const list = object ? readObject(object) : null;
		if (!list) return null;
		found.push(...list, ...languagesBehind(rest));
	}
	return found;
}

/** "You know the direction and distance to the creature" names no languages. */
const LANGUAGE = "(?![^.]*\\b(?:direction|distance|locations?|whether|whereabouts)\\b)(?:the )?([a-z][a-z', -]{2,60}?)(?: languages?)?";
const LEARN = "you (?:also )?(?:learn to|can(?: also)?|learn how to) speak, read, and write";
/** "Elvish and Dwarvish" gives both, and "Elvish or Dwarvish" one of them. */
const oneOrAll = text => (/ or /.test(text) ? choose(namesIn(text)) : named(namesIn(text)));
/** [form, match => {grant, instead?}]. `Grants` asks the data whether a name is a language. */
const LANGUAGES = [
	[
		new RegExp(`^(?:you (?:also )?(?:know|learn)|${LEARN}) ${COUNT} (?:other |additional |extra |new |more )?languages? of your choice$`),
		m => ({grant: {any: countOf(m[1])}}),
	],
	[new RegExp(`^(?:${LEARN}|you learn|you know) ${LANGUAGE} or (?:one other|another) language of your choice$`), () => ({grant: {any: 1}})],
	[/^this feature grants you (another|one more|an additional) language\b/, () => ({grant: {any: 1}})],
	[
		new RegExp(`^${LEARN} ${LANGUAGE} or one other language of your choice if you already know \\1$`),
		m => ({grant: {[m[1]]: true}, instead: {any: 1}}),
	],
	[/^during your [a-z]+ training,? you learned (thieves' cant)\b/, m => ({grant: {[m[1]]: true}})],
	[
		new RegExp(`^(?:${LEARN}|you know|you learn) ${LANGUAGE},? and ${COUNT} (?:other |additional |more )?languages? of your choice(?:, which .*)?$`),
		m => ({grant: {...named(namesIn(m[1])), any: countOf(m[2])}}),
	],
	[new RegExp(`^(?:you know|${LEARN}) ${LANGUAGE}(?:, (?:the|a) [^.]*)?$`), m => ({grant: oneOrAll(m[1])})],
	[/^you learn ([a-z][a-z' -]{2,30}?) and (?:an?|one|two) cantrips?\b/, m => ({grant: {[m[1]]: true}})],
	[/^you (?:also )?learn (?:the )?([a-z][a-z' -]{2,30}?) language$/, m => ({grant: {[m[1]]: true}})],
];

/** "You know the Light cantrip" */
const IS_MAGIC = /\b(?:cantrips?|spells?|how to)\b/;

const SPEAKS = /^you (?:know|can speak, read, and write) [a-z]+(?: and [a-z]+)?$/;

function readLanguages (text) {
	for (const [form, read] of LANGUAGES) {
		const match = form.exec(text);
		if (match && !IS_MAGIC.test(match[1])) return [{kind: "language", ...read(match)}];
	}
	return null;
}

/** "You can read, speak, and understand Old Oakish": the verb and the capital letter show a language, also one that no data has. */
const SPOKEN = /\b(?:speak|read|write|understand),? (?:the )?(\p{Lu}[\p{L}'’-]+(?: (?:and |or )?\p{Lu}[\p{L}'’-]+)*)(?= language|[,.]|$)/u;
function withSpoken (grants, line) {
	const [, names] = SPOKEN.exec(line) || [];
	return names && grants ? grants.map(grant => ({...grant, spoken: lc(names).split(/ and | or /)})) : grants;
}

const PICKS_SKILL = new RegExp(`^choose ${COUNT} of the following skills: (.{5,300})$`);
const HAS_PICKED_SKILL = /^you (?:gain|have) proficiency (?:in|with) (?:that|the chosen) skill$/;
/** "Choose the Acrobatics or Athletics skill. If you lack proficiency with it, you gain it, and if you have it, you gain Expertise." */
const PICKS_ONE_OF = /^choose (?:either )?the ([a-z ]{5,20}) or (?:the )?([a-z ]{5,20}) skill$/;
const HAS_PICKED_OR_EXPERT = new RegExp("^if you lack proficiency (?:in|with) the chosen skill, you gain proficiency (?:in|with) it"
	+ ",? and if you already have proficiency (?:in|with) it, you gain expertise (?:in|with) it$");
/** "proficiency in the Performance skill or with one kind of musical instrument" */
const SKILL_OR_TOOL = new RegExp(`^you (?:also )?(?:gain|have) proficiency (?:in|with) (?:the )?([a-z ]{5,20}?)(?: skill)? or (?:in|with) ${COUNT} `
	+ "(?:(?:types?|kinds?) of )?(artisan's tool|musical instrument|gaming set)s?(?: of your choice)?$");
function readSkillOrTool (text) {
	const [, skill, count, group] = SKILL_OR_TOOL.exec(text) || [];
	return group && isSkill(skill) && countOf(count) === 1 ? [{kind: "mixed", grant: {from: [skill, TOOL_GROUPS.get(group)], count: 1}}] : null;
}
const PICKS_SAVE = /^choose one (?:ability in which you lack saving throw proficiency|saving throw in which you lack proficiency)$/;
const HAS_PICKED_SAVE = /^you (?:gain|have) (?:saving throw proficiency (?:in|with) the chosen ability|proficiency in (?:that|the chosen) saving throw)$/;
const PICKS_EXPERTISE = new RegExp(`^choose ${COUNT} (?:of your skill proficiencies|skills?)(?: with which you lack expertise)?$`);
const PICKED_SKILLS = "(?:that|(?:either of )?(?:the chosen|those)) (?:skills?|proficienc(?:y|ies))";
const HAS_PICKED_EXPERTISE = new RegExp("^(?:(?:you )?(?:gain|have) expertise (?:in|with)|your proficiency bonus is doubled for any"
	+ ` ability checks? you make (?:that uses?|using)) ${PICKED_SKILLS}$`);
const SOME_EXPERTISE = new RegExp(`^you (?:also )?(?:gain|have) expertise in ${COUNT} of your skill proficiencies(?: of your choice)?$`);
/** What a sentence lets the player choose, for the next sentence: {skills}, {save} or {expertise}, or null. */
function readPick (text) {
	const [, count, list] = PICKS_SKILL.exec(text) || [];
	if (count) {
		const skills = ofList(list, countOf(count));
		return skills && {skills};
	}
	const [, ...either] = PICKS_ONE_OF.exec(text) || [];
	if (either.length && either.every(isSkill)) return {skills: choose(either), orExpertise: true};
	if (PICKS_SAVE.test(text)) return {save: choose(ABILITIES)};
	const [, number] = PICKS_EXPERTISE.exec(text) || [];
	return number ? {expertise: countOf(number)} : null;
}

/** "If you already have this proficiency, you gain ... instead" */
const IF_KNOWN = /^if you (?:already have (?:it|(?:this|that|the|one of these|either of these|either|these)(?: [a-z]+)?(?: proficienc(?:y|ies))?)|(?:are|were) already proficient(?: (?:in|with) (?:it|(?:this|that|the) (?:skill|tool)|either))?),? (?=your? )/;
/** "If you are already proficient with smith's tools, you ...": only for this one */
const IF_KNOWN_NAME = /^if you(?:'re| are| were) already proficient (?:in|with) (?:the )?([a-z' ]{3,40}?)(?: skill| saving throws)?,? (?=you )/;
/** What only counts for a character with both proficiencies. The number of the known ones says it already. */
const IF_BOTH = / \(or (?:with|in) two [^)]{1,90} if you have both\)$/;
/** "Performance, or if you already have it, you gain ...": two sentences in one. */
const SECOND = /, or (?=if you already have it, )/;

/** Adds what the sentence gives instead to the grants before it. False for another sentence. */
function readInstead (text, last) {
	const start = IF_KNOWN.exec(text) || IF_KNOWN_NAME.exec(text);
	const [first, ...more] = (start && readSentence(text.slice(start[0].length).replace(IF_BOTH, "").replace(/ instead$/, ""))) || [];
	if (!first || more.length) return false;
	const name = start[1] && (ABILITY_NAMES.get(start[1]) || start[1]);
	const known = last.filter(({kind, grant}) => kind === first.kind && (!name || grant[name]));
	for (const one of known) one.instead = first.grant;
	return known.length > 0;
}

/** "If you are already proficient in it, your proficiency bonus is doubled": marks the grants before it. False for another sentence. */
function readExpertiseInstead (text, last) {
	const [start] = IF_KNOWN.exec(text) || [];
	if (!start || readExpertise(text.slice(start.length).replace(/ instead$/, "")) !== "same") return false;
	const named = last.filter(({kind, grant}) => ["skill", "tool"].includes(kind) && Object.keys(grant).every(hasExpertise));
	for (const one of named) one.expertIfKnown = true;
	return named.length > 0;
}

const hasExpertise = name => isSkill(name) || TOOL.test(name);
const namedProficiencies = grants => grants.filter(({kind}) => ["skill", "tool"].includes(kind)).flatMap(({grant}) => Object.keys(grant))
	.filter(hasExpertise);

const DOUBLED = /^your proficiency bonus is doubled for (?:any|all|every) ability checks? (?:that )?you make (?:that uses?|using|with) (.{2,90})$/;
const EXPERT = /^you (?:also )?(?:gain|have) expertise (?:in|with) (.{2,90}?)(?: checks)?(?:,? and you(?:'re| are| can| have)\b.*)?$/;
const SAME = /^(?:either of |both |any of )?(?:those|these|that|this)(?: (?:two|three))? (?:proficienc(?:y|ies)|skills?|tools?|supplies|kit)$|^(?:it|them)$/;
/** The skills and tools with Expertise: a list of names, or "same" for the ones of the sentence before. */
function readExpertise (text) {
	const [, object] = DOUBLED.exec(text) || EXPERT.exec(text) || [];
	if (!object) return null;
	if (SAME.test(object)) return "same";
	const names = namesIn(object);
	return !/ or /.test(object) && names.every(hasExpertise) ? names : null;
}

// ---------- The complete text ----------

/** After such words, a value can depend on an action, a time or a rest. */
const STARTS = /\bas an? (?:[a-z]+ )?(?:action|reaction)\b|\b(?:bonus|magic) action\b|\b(?:until|while|during|lasts?|expend|spend|transform)\b|\bfor (?:the next |up to )?(?:\d+|one|an?|ten) (?:minute|hour|round|turn|day)s?\b|\b(?:when|whenever|each time|after) you (?:finish|complete|take) a\b/;
/** "you can ignore the effects of exhaustion until you suffer level 6 exhaustion", "the time you must spend to copy a spell": no state starts here. */
const TO_THE_LAST_LEVEL = /\buntil you suffer level \d exhaustion\b|\byou must spend to copy\b/g;
/** "While they are more subtle than others, their motives are selfish": a story about others starts nothing. */
const STORY = /^(?:while|when) (?:they|most|many|some|others)\b(?!.*\b(?:your?|active|lasts?|effects?|duration)\b)/;
const startsSomething = line => !STORY.test(line) && STARTS.test(line.replace(TO_THE_LAST_LEVEL, ""));
/** "You can expend 2 charges to cast dominate monster": no state starts, so a language after it still counts. */
const isOnlySpent = line => /\b(?:expend|spend)\b/.test(line) && !startsSomething(line.replace(/\b(?:expend|spend)\b/g, ""));
/** "you can use it or one of the following items as a Spellcasting Focus": the player picks nothing in the builder. */
const AS_FOCUS = /\bone of the following items as a spellcasting focus\b/i;
const isOption = line => [ASKS, LISTS_OPTIONS, OPENS_PARTS, PICKED_ONCE].some(form => form.test(line.replace(AS_FOCUS, "")));
const READ = {
	...READING.uses,
	wording: line => asSentences(line).flatMap(one => one.split(SECOND)).map((part, i) => (i ? part.charAt(0).toUpperCase() + part.slice(1) : part)),
	blockName: name => name,
	pointsApart: true,
};

/** "Beginning at 6th level, ..." in a feature of 2nd level: the character does not have it yet, and the app does not know when. */
const FROM_LEVEL = /^(?:also )?(?:(?:starting|beginning) )?(?:at|from|by|when you reach) (?:the )?(?:level )?(\d+)(?:st|nd|rd|th)?\b/;
const isLater = (text, level) => Boolean(level) && Number(FROM_LEVEL.exec(text)?.[1]) > level;

const pickedGrant = ({skills, save, orExpertise}) => (save ? {kind: "save", grant: save}
	: {kind: "skill", grant: skills, isPicked: true, ...(orExpertise ? {orExpertise} : {})});

function readBlock ({lines, above}, {className, level}, out) {
	const isStarted = line => startsSomething(lc(line)) || isOption(line);
	if (above.some(isStarted)) return;
	const grants = [];
	const expertise = [];
	let last = [];
	let picked = null; // what the sentence before lets the player choose
	let anyExpertise = 0;
	let isAfterChoice = false; // then only a language counts that the text gives to everybody
	for (const line of lines) {
		const words = addressed(usualProficiencyWords(line), className);
		if (isLater(words, level)) {
			last = [];
			continue;
		}
		const text = words.replace(LEAD, "").replace(LEAD, "").replace(ALREADY, "");
		if (isAfterChoice) {
			if (STARTS.test(words)) break;
			if (SPEAKS.test(text)) grants.push(...withSpoken(readLanguages(text), line));
			continue;
		}
		const before = picked;
		picked = readPick(text);
		if (picked) continue;
		if (before?.expertise && HAS_PICKED_EXPERTISE.test(text)) {
			anyExpertise += before.expertise;
			continue;
		}
		const some = SOME_EXPERTISE.exec(text);
		if (some) {
			anyExpertise += countOf(some[1]);
			continue;
		}
		const isPickedSave = before?.save && HAS_PICKED_SAVE.test(text);
		const isPicked = isPickedSave || (before?.skills && (before.orExpertise ? HAS_PICKED_OR_EXPERT : HAS_PICKED_SKILL).test(text));
		// A choice for something else: what follows can depend on it.
		if (before && !isPicked) break;
		const found = isPicked ? [pickedGrant(before)] : withSpoken(readLanguages(text), line) || readSkillOrTool(text) || readSentence(text);
		if (found) {
			grants.push(...found);
			last = found;
			continue;
		}
		if (last.length && (readInstead(text, last) || readExpertiseInstead(text, last))) continue;
		// "This benefit lasts until ..." limits all that stands before it.
		if (LIMITS.test(line) && !LIMITS_ACTION.test(line)) return;
		const expert = readExpertise(text);
		if (expert) expertise.push(...(expert === "same" ? namedProficiencies(last) : expert));
		// What follows can depend on this sentence, and what stands before it does not.
		else if (startsSomething(lc(line))) {
			if (!isOnlySpent(lc(line))) break;
			isAfterChoice = true;
		}
		else if (isOption(line)) isAfterChoice = true;
	}
	out.grants.push(...grants);
	out.expertise.push(...expertise);
	if (anyExpertise) out.anyExpertise = (out.anyExpertise || 0) + anyExpertise;
}

const cache = new WeakMap();
/**
 * {grants: [{kind, grant, instead?}], expertise, anyExpertise?}. `kind` is skill, language, tool, armor, weapon, save or
 * weaponName, and `grant` has the form of 5etools, for example {arcana: true} or {choose: {from, count}}. Two forms are
 * of this module:
 * - {ofClass: "fighter", count, also?}: skills from the list of this class, or the skill `also`
 * - `weaponName` can be a weapon or another word, so the caller has to look for it in the data
 * `isPicked`: the sentence before has the choice.
 * `instead` is what the character gets for each named proficiency that it has already, and with `expertIfKnown` it gets
 * Expertise there. `expertise` has names of skills,
 * and `anyExpertise` is a number of skills that the player chooses for it.
 */
export function textProficiencies (ent) {
	let hit = cache.get(ent);
	if (hit) return hit;
	hit = {grants: [], expertise: []};
	if (Array.isArray(ent.entries)) {
		for (const block of blocksOf(null, ent.entries, READ, entry => entry.type === "options")) readBlock(block, ent, hit);
	}
	cache.set(ent, hit);
	return hit;
}

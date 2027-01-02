// How much of the rules text the app applies: for each feature, the values that its text promises, and which of them the
// sheet has. The script scripts/rule-coverage.mjs shows the numbers. The same data and the same code always give the same
// result: no random numbers, and each open decision takes its first option.
import {createHash} from "node:crypto";
import {createTextCheck} from "../../shared/engine/only-text.js";
import {promisesIn} from "../../shared/engine/promises.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {fill} from "../../shared/engine/decisions.js";
import {newCharacter} from "../../shared/character.js";
import {entKey, lc, stripTags} from "../../shared/util.js";
import {reasonFor} from "./text-on-purpose.mjs";
import {textGrants} from "../../shared/engine/text-grants.js";

/** Values that a feature can give for good. The other kinds, such as advantage, mostly count only at a moment. */
const LASTING = new Set(["ac", "hp", "speed", "initiative", "save", "resist", "immune", "sense", "critical", "proficiency"]);
/** Such a sentence counts only for a time or in a state. */
const FOR_A_TIME = /\b(?:while|when|whenever|if|until|during|for (?:the|1|one|10) |as an? |once |you can use|instead)\b/i;

/** The kinds of values that the feature gives at all times. */
export const lastingKinds = ({entries}) => [...new Set(promisesIn(entries).filter(p => LASTING.has(p.kind) && !FOR_A_TIME.test(p.sentence)).map(p => p.kind))];

export const RULESETS = ["2014", "2024"];
/** Where a feature comes from. Partner content is homebrew that its file marks as such. */
export const ORIGINS = ["official", "partner", "homebrew"];
/**
 * What the app does with a feature. `full`: the sheet has each kind of value that the text names. `part`: only some.
 * `text`: none. `decision`: a choice of the feature can give the rest, so the count cannot tell. `none`: the text names no
 * value that the count knows. `unknown`: the count cannot compare the feature. A value that is text on purpose
 * (text-on-purpose.mjs) is not missing, and the line has its reason in `onPurpose`.
 */
export const STATES = ["full", "part", "text", "decision", "none", "unknown"];

// ---------- What counts besides the values of promises.js ----------

const rowsOf = type => sheet => [...sheet.actions.rows, ...sheet.actions.more].filter(row => row.type === type && !row.spell).map(row => [row.name, row.uses.length]);
const {raw} = String;
/** Another creature acts, not the character. */
const NOT_YOUR_ACTION = /\bmust (?:use|take) your action\b|\bimmediately after you take an action\b|\bwithout having to (?:use|take) your\b|\bif you (?:use|take) an action to\b|\b(?:creatures?|targets?|it|they|ally|allies|companion|servant)\b(?:(?!\byou\b)[^.]){0,30}\b(?:can|must|uses?|takes?)\b/i;
const NOT_YOURS = /\b(?:creatures?|targets?|it|they|ally|allies|companion|servant)\b(?:(?!\byou\b)[^.]){0,30}\b(?:can|must|uses?|takes?)\b/i;

const spellsOf = ({spellcasting: {classes, other}}) => [...classes.flatMap(({grants}) => grants || []), ...other];

/**
 * The data has the spells of a subclass, a species or a feat in a field, and the text only explains them. Whether the
 * sheet has the spells that the sentence names. If it names none, such as "the listed spells", one of the feature is enough.
 */
function hasSpells (sheet, sentence, feature, fits = () => true) {
	const known = new Set(spellsOf(sheet).filter(fits).map(({key}) => key.split("|")[0]));
	const named = [...new Set([...JSON.stringify(feature.entries).matchAll(/\{@spell ([^|}#]+)/g)].map(m => lc(m[1])))];
	const words = ` ${lc(sentence).replace(/[^a-z0-9'/-]+/g, " ")} `;
	const here = named.filter(name => words.includes(` ${name} `));
	// "You learn two spells of your choice": the data of the class or the subclass has the Decision for them.
	if (!named.length) return spellsOf(sheet).some(one => one.origin?.type === feature.origin?.type && one.origin.name === feature.origin.name && fits(one));
	return here.length ? here.every(name => known.has(name)) : named.some(name => known.has(name));
}

/** A counter with the name of the feature can come from the table of the class. "Wild Shape" also counts for "Wild Shape (Elk)". */
function hasCounter ({resources}, {name}) {
	const plain = text => lc(text).replace(/\(.*?\)/g, "").trim();
	return resources.some(counter => plain(name).includes(plain(counter.name)) || plain(counter.name).includes(plain(name)));
}

/** "You now regain all your expended uses of Bardic Inspiration": the counter of the other feature has this rest. */
const isAboutCounter = ({resources}, sentence) => /\bregain\b/i.test(sentence) && resources.some(({name}) => lc(sentence).includes(lc(name).replace(/ \(.*$/, "")));

/** The app knows some items by their name or type, such as a potion. Then the row stays without the text of the item. */
const hasRowOfItem = type => ({actions: {rows, more}}, sentence, {origin}) => (
	["item", "magicvariant"].includes(origin?.type) && [...rows, ...more].some(row => row.type === type && row.origin?.type === "item")
);

/** "4d6", "10", or "a number of": what stands between the verb and the hit points. */
const AMOUNT = raw`[^.]{0,20}?(?:\b\d|\bhalf your\b|\bnumber of\b)[^.]{0,40}?`;
/** "equal to the damage dealt": the table knows the number, the sheet does not. */
const OF_THE_MOMENT = raw`\bequal to (?:the|this|that|half (?:of )?the|twice the)\b`;
const ABILITY = "strength|dexterity|constitution|intelligence|wisdom|charisma";
const MOMENT_NOTES = new Set(["temp", "heal", "harm", "less"]);

const lettersOf = text => lc(stripTags(text)).replace(/[^a-z0-9]+/g, " ").trim();
/** A row in "Actions" has the sentence, and the row writes the numbers of the character into it. */
const isInRow = ({actions: {rows, more}}, sentence) => [...rows, ...more].some(row => !row.spell && lettersOf(JSON.stringify(row.entries)).includes(lettersOf(sentence)));
const isDieOfClass = ({classDice}, sentence, {name}) => classDice.some(die => lc(die.name) === lc(name));

/** These are no values, so the sheet does not mark them with "see text". For the count, they are a part of the rules. */
export const MORE = {
	kinds: {
		uses: {
			form: new RegExp([
				raw`\b(?:once|twice|(?:one|two|three|four|five|six|\d+) times|again)\b[^.]*\b(?:short|long) rest\b`,
				raw`\bnumber of times\b`,
				raw`\bregain (?:all|one|your)\b[^.]*\b(?:expended )?(?:uses?|points|dice|charges)\b[^.]*\b(?:rest|dawn)\b`,
			].join("|"), "i"),
			not: /\b(?:creature|target) can't\b|\bon (?:it|them|(?:the|that) (?:attacker|creature|target)) again\b|\bspell slots?\b|\bhit (?:point )?dice\b/i,
			facets: ["counters", "spells"],
		},
		// "once you move or take an action" ends something.
		action: {form: /\b(?:as an?|(?<!when(?:ever)? you )(?<!\bor )(?:use|take) (?:your|an|a)) (?:magic )?action\b(?! surge)/i, not: NOT_YOUR_ACTION, facets: ["actions"]},
		bonusAction: {form: /(?<!\b(?:dismiss|end|sever) (?:it|the [a-z]+) )\b(?:as a|(?<!(?:when(?:ever)?|if) you )(?:use|take) (?:your|a)) bonus action\b/i, not: NOT_YOURS, facets: ["bonusActions"]},
		reaction: {form: /\b(?:as a|(?<!when(?:ever)? you )(?:use|take) (?:your|a)) reaction\b/i, not: NOT_YOURS, facets: ["reactions"]},
		spell: {
			form: new RegExp([
				raw`\byou (?:also )?(?:know|learn) the\b[^.]*\bcantrips?\b`,
				raw`\balways have\b[^.]*\bprepared\b`,
				raw`\byou (?:also )?can (?:also )?cast\b[^.]*\b(?:at will|without (?:expending|using) a|once)\b`,
			].join("|"), "i"),
			not: /\bif another\b/i,
			facets: ["spells"],
		},
		/** The player learns a spell from a list. */
		spellPick: {
			form: new RegExp([
				raw`\byou (?:learn|know|gain|prepare)\b[^.]{0,20}\b(?:cantrips?|spells?)\b[^.]{0,40}\b(?:of your choice|from (?:any|the [a-z, ]+) spell list)\b`,
				raw`\bchoose (?:an?|one|two|three) (?:cantrips?|level \d spells?|\d[a-z]{2}-level spells?) from (?:any|the)\b`,
			].join("|"), "i"),
			not: /\bwhen(?:ever)? you (?:learn|gain)\b|\breplace\b/i,
			facets: ["spells"],
		},
		/** What an item holds, such as doses. */
		stock: {
			form: /\b(?:has|have|holds?|contains?|comes with) (?:only )?(?:\d+|\d+d\d+(?: ?\+ ?\d+)?|ten|five|six|three) (?:[a-z]+ )?(?:uses|doses|charges|beads|pinches|servings|applications|sips|leaves|petals)\b(?! that\b)/i,
			facets: ["counters"],
		},
		// Hit points and damage at a moment. The reader is moment-amounts.js, and these forms do not use it.
		tempHp: {form: new RegExp(raw`\b(?:gains?|have|has|grants?|gives?|receives?)\b${AMOUNT}temporary hit points?\b(?! (?:from|and lose))|\btemporary hit points equal to\b`, "i"), not: new RegExp(OF_THE_MOMENT, "i"), facets: ["amounts"]},
		healing: {
			form: new RegExp(raw`\b(?:regains?|restores?|heals?|recovers?)\b${AMOUNT}hit points?\b|\bregains? (?:a number of )?hit points equal to\b`, "i"),
			not: new RegExp(raw`\btemporary hit points?\b|\bhit points? maximum\b|\bcan't regain\b|\b(?:it|item|object) regains\b|${OF_THE_MOMENT}`, "i"),
			facets: ["amounts"],
		},
		harm: {
			form: /\b(?:takes?|taking|deals?|dealing)\b[^.]{0,20}?\b\d+d\d+[^.]{0,60}\bdamage\b|\b(?:takes?|deals?)\b[^.]{0,30}\bdamage equal to (?!the\b|this\b|half the\b)/i,
			facets: ["amounts", "attacks", "classDice"],
		},
		// Another creature rolls against a DC of the character or of the item. The reader is moment-saves.js, and this form does not use it.
		saveDc: {
			form: new RegExp([
				raw`\bdc \d+ (?:${ABILITY}) (?:saving throws?|saves?)\b`,
				raw`\bmust (?:[a-z]+ )?(?:make|succeed on|roll)\b[^.]{0,30}\b(?:${ABILITY}) (?:saving throws?|saves?)\b`,
				raw`\b(?:${ABILITY}) (?:saving throws?|saves?)\b[^.]{0,30}\bagainst your\b`,
			].join("|"), "i"),
			not: /\byou (?:must|have to|can|may|need to|make|take|receive|fail|succeed)\b|\bthe pc\b|\b(?:wielder|wearer|user|owner|drinker)\b|\bspell save dc (?:increases|is increased)\b/i,
			facets: ["saveDcs", "attacks"],
		},
		reroll: {form: /\byou (?:can |may |must )?(?:[a-z]+ )?(?:reroll|roll (?:it|the (?:die|d20|dice)) again)\b/i, facets: ["rolls", "classDice"]},
		reduction: {form: /\breduces? [^.]{0,50}\bdamage\b[^.]{0,50}\bby\b[^.]{0,20}(?:\d|\byour\b)/i, facets: ["amounts"]},
		score: {
			form: new RegExp(raw`\byour (?:${ABILITY})\b[^.]{0,60}\bscores?\b[^.]{0,25}\b(?:increases?|is|are|becomes?)\b[^.]{0,12}\d`, "i"),
			not: /\b(?:prerequisite|if your|or higher|at least|lower than|unless)\b/i,
			facets: ["scores"],
		},
	},
	facets: {
		counters: sheet => sheet.resources.map(({name, max, recharge}) => [name, max, recharge]),
		actions: rowsOf("action"),
		bonusActions: rowsOf("bonus"),
		reactions: rowsOf("reaction"),
		scores: ({scores, rollNotes = [], states = []}) => [
			scores, rollNotes.filter(({targets}) => targets[0] === "score"), states.map(({changes}) => changes.filter(({target}) => /^ability\./.test(target))),
		],
		amounts: ({rollNotes = [], states = []}) => [rollNotes.filter(({kind}) => MOMENT_NOTES.has(kind)), states.map(({gives}) => gives)],
		saveDcs: ({rollNotes = []}) => rollNotes.filter(({targets}) => targets[0] === "dc"),
		spells: ({spellcasting: {classes, other, itemSpells = []}}) => [
			itemSpells.map(({key, usage, from}) => [key, usage, from?.name]),
			classes.map(({cantrips, prepared, known, grants, spellbook}) => [cantrips, prepared, known, grants, spellbook]),
			other.map(({key, kind, uses}) => [key, kind, uses]),
		],
	},
	alsoFrom: {
		tempHp: isInRow,
		healing: isInRow,
		harm: (...given) => isInRow(...given) || isDieOfClass(...given),
		reduction: isInRow,
		saveDc: isInRow,
		reroll: isInRow,
		// The builder has the picks: of the spellcasting of a class, of the data of a species or a feat, or of an item with one spell.
		spellPick: (sheet, sentence, {name, origin}) => /^(?:spellcasting|pact magic)$/i.test(name)
			|| spellsOf(sheet).some(one => one.origin?.name === origin?.name) || sheet.inventory.some(({scroll}) => scroll?.isHolder),
		action: hasRowOfItem("action"),
		bonusAction: hasRowOfItem("bonus"),
		reaction: hasRowOfItem("reaction"),
		// "Your walking speed becomes 30 feet, unless it is higher."
		speed: ({speed}, sentence) => speed.walk >= Number(/\bspeed (?:becomes|increases to) (\d+) feet,? unless\b/i.exec(sentence)?.[1]),
		spell: hasSpells,
		uses: (sheet, sentence, feature) => (
			hasCounter(sheet, feature) || isAboutCounter(sheet, sentence) || hasSpells(sheet, sentence, feature, ({uses}) => Boolean(uses))
		),
	},
};

// ---------- The features of the data ----------

export const BASE = {str: 16, dex: 16, con: 16, int: 16, wis: 16, cha: 16};
export const LEVEL = 20;
/** These decisions belong to the character and not to one feature. An answer would bring features from elsewhere. */
const NOT_OF_A_FEATURE = /^(?:species|background|abilities|class|class:.*)$|:subrace$|:asi$|^subclass:/;
const first = () => 1;

/** The rules version of an entry: its own mark, then the one of its book. Without both, it is the older version. */
export function rulesetOf ({edition, source}, idx) {
	if (edition) return edition === "one" ? "2024" : "2014";
	return idx.sourceById.get(lc(source))?.edition === "2024" ? "2024" : "2014";
}

/**
 * The class that can have an option, as the fields `cls` and `subclasses` of a character: a maneuver needs the dice of the
 * Battle Master to count. The result is a function of the option and its rules version. A feat can give it too, then any
 * class will do.
 */
function classesWithOptions (idx) {
	const found = new Map();
	// Without the field, a column of the table or a text links to the list of the options.
	const linked = (...parts) => [...JSON.stringify(parts).matchAll(/\|optionalfeatures\|[^}]*?feature type=([^|}]+)/gi)].map(([, types]) => ({featureType: types.split(";")}));
	const read = (ent, cls, fields, texts = []) => {
		if (!idx.classes.has(cls)) return;
		const {source, optionalfeatureProgression = linked(ent, texts)} = ent;
		if (!Array.isArray(optionalfeatureProgression)) return;
		const ruleset = rulesetOf(idx.classes.get(cls), idx);
		for (const type of optionalfeatureProgression.flatMap(({featureType}) => featureType || [])) {
			// Two books can have a subclass for the same options. The one in the book of the option comes first.
			for (const key of [`${ruleset} ${lc(type)}`, `${ruleset} ${lc(type)} ${lc(source)}`]) if (!found.has(key)) found.set(key, {cls, ...fields});
		}
	};
	for (const [key, cls] of idx.classes) read(cls, key, {});
	for (const [key, sub] of idx.subclasses) {
		const cls = lc(`${sub.className}|${sub.classSource || "PHB"}`);
		const isOwn = ({className, subclassShortName, subclassSource}) => (
			lc(className) === lc(sub.className) && lc(subclassShortName) === lc(sub.shortName) && lc(subclassSource || "PHB") === lc(sub.source)
		);
		const texts = [...idx.subclassFeatures.values()].filter(isOwn);
		read(sub, cls, {subclasses: {[cls]: key}}, texts);
	}
	const versions = ruleset => (ruleset === "2024" ? ["2024", "2014"] : ["2014", "2024"]);
	return ({source, featureType}, ruleset) => {
		const types = [featureType || []].flat().map(lc);
		const keys = versions(ruleset).flatMap(version => [` ${lc(source)}`, ""].flatMap(book => types.map(type => `${version} ${type}${book}`)));
		return keys.map(key => found.get(key)).find(Boolean) || {};
	};
}

/**
 * The characters that together have each feature of the data: [{group, kind, key, ent, ruleset, source, char, has}]. `has(feature)`
 * tells whether a feature of the character belongs to this entry. The versions and the subspecies of a species share its
 * traits, so they have the same `group`.
 */
function owners (idx, isOwn) {
	const list = [];
	const add = (kind, key, ent, char, has, {group = key, ruleset = rulesetOf(ent, idx)} = {}) => {
		if (!isOwn(ent.source)) return;
		const fighter = `fighter|${ruleset === "2024" ? "xphb" : "phb"}`;
		const levels = Array.from({length: LEVEL}, () => ({class: char.cls || fighter, hp: null}));
		const {cls, ...own} = char;
		list.push({group: `${kind} ${group}`, kind, key, ent, ruleset, source: ent.source, has, char: {...newCharacter({ruleset}), abilities: {method: "manual", base: BASE}, levels, ...own}});
	};
	const isClass = cls => cls && !cls.isSidekick;
	for (const [key, cls] of idx.classes) if (isClass(cls)) add("class", key, cls, {cls: key}, f => f.ref?.prop === "classFeature");
	for (const [key, sub] of idx.subclasses) {
		const cls = lc(`${sub.className}|${sub.classSource || "PHB"}`);
		if (!isClass(idx.classes.get(cls))) continue;
		// The data has the older subclasses again for the classes of 2024. The class tells which rules the player uses.
		const ruleset = rulesetOf(idx.classes.get(cls), idx);
		add("subclass", key, sub, {cls, subclasses: {[cls]: key}}, f => f.ref?.prop === "subclassFeature", {ruleset});
	}
	const isTrait = f => Boolean(f.speciesTrait);
	for (const [key, race] of idx.races) add("species", key, race, {species: {key}}, isTrait, {group: race._versionOf ? entKey(race._versionOf.name, race._versionOf.source) : key});
	for (const [key, race] of idx.subraces) add("species", key, race, {species: {key: race._baseKey}, choices: {"species:subrace": key}}, isTrait, {group: race._baseKey});
	const isEntry = key => f => !f.ref && entKey(f.name, f.source) === key;
	for (const [key, feat] of idx.feats) add("feat", key, feat, {pools: {"extra:feats": [key]}}, isEntry(key));
	const classOf = classesWithOptions(idx);
	for (const [key, option] of idx.optionalfeatures) {
		// "If you take this trait twice": the character has each pick that the text allows.
		const picks = textGrants(option).times > 1 ? [key, `${key}*2`] : [key];
		add("option", key, option, {pools: {"extra:options": picks}, ...classOf(option, rulesetOf(option, idx))}, isEntry(key));
	}
	return list;
}

/** The character with an answer for each decision of its features. */
function answered (char, idx) {
	const ids = evaluate(char, idx).choices.filter(c => c.missing && !NOT_OF_A_FEATURE.test(c.id)).map(c => c.id);
	return ids.length ? fill(char, idx, {ids, rand: first}).char : char;
}

/** A feature of a class can let the player take one of some features, such as "Divine Order": a character for each other one. */
const IS_FEATURE_PICK = /:fo:/;
function withOtherFeatures (char, idx) {
	const choices = evaluate(char, idx).choices.filter(({id}) => IS_FEATURE_PICK.test(id));
	return choices.flatMap(({id, value, options}) => options.filter(option => ![value].flat().includes(option.value))
		.map(option => answered({...char, choices: {...char.choices, [id]: Array.isArray(value) ? [option.value] : option.value}}, idx)));
}

// ---------- The count ----------

/** A number of a text that is the same on each computer. */
const numberOf = text => createHash("sha1").update(text).digest().readUInt32BE(0);
/** A trait of two versions of a species, or a feature that comes again at a later level, counts once if its text is the same. */
const idOf = (group, {name, source, entries}) => [group, name, source, numberOf(JSON.stringify(entries))].join(" / ");

function stateOf (values) {
	if (!values) return "unknown";
	const {promised, missing, behindDecision} = values;
	if (!promised.length) return "none";
	if (behindDecision.length) return "decision";
	if (!missing.length) return "full";
	return missing.length < promised.length ? "part" : "text";
}

// ---------- The books that count together ----------

const OFFICIAL = {name: "official", origin: "official", own: null, others: new Set()};

/**
 * The sets of books: the official ones, and each homebrew file with the official ones and the sources that it needs, as a
 * player loads it. So a file never changes the numbers of another one. `homebrew` are the files in the form of
 * `buildCompendium`. A set is {name, origin, own, others}: `own` are the sources whose features count.
 */
export function bookSets (bundle, homebrew = []) {
	const homebrewSources = new Set(bundle.sources.filter(source => source.homebrew).map(({id}) => lc(id)));
	const sets = homebrew.map(({id, name, data}) => {
		const own = new Set(bundle.sources.filter(source => source.homebrew?.brewId === id).map(source => lc(source.id)));
		const needed = [...Object.values(data._meta?.dependencies || {}), ...Object.values(data._meta?.includes || {})].flat();
		const parents = [
			...bundle.subclass.filter(({source}) => own.has(lc(source))).map(({classSource}) => classSource),
			...bundle.subrace.filter(({source}) => own.has(lc(source))).map(({_baseKey}) => String(_baseKey).split("|").pop()),
		];
		const isPartner = (data._meta?.sources || []).some(({partnered}) => partnered);
		return {name, origin: isPartner ? "partner" : "homebrew", own, others: new Set([...needed, ...parents].map(lc).filter(source => homebrewSources.has(source)))};
	});
	return [OFFICIAL, ...sets.filter(({own}) => own.size)];
}

/** The data of one set of books. */
function indexOf (bundle, {own, others}) {
	const added = new Set(bundle.sources.filter(source => source.homebrew).map(({id}) => lc(id)));
	const isIn = ({source, inherits}) => {
		const from = lc(source ?? inherits?.source);
		return !added.has(from) || Boolean(own?.has(from)) || others.has(from);
	};
	const lists = Object.entries(bundle).filter(([kind, list]) => Array.isArray(list) && kind !== "sources");
	return createIndex({...bundle, ...Object.fromEntries(lists.map(([kind, list]) => [kind, list.filter(isIn)]))});
}

// ---------- The count of one set ----------

/** What belongs together and can be counted alone: {idx, groups}. `groups` has the owners of each group. */
export function groupsOf (bundle, set = OFFICIAL) {
	const idx = indexOf(bundle, set);
	const isOwn = source => (set.own ? set.own.has(lc(source)) : !idx.sourceById.get(lc(source))?.homebrew);
	const groups = new Map();
	for (const owner of owners(idx, isOwn)) groups.set(owner.group, [...(groups.get(owner.group) || []), owner]);
	return {idx, isOwn, groups};
}

/** One line of the result. `values` are the ones of `valuesOf` in only-text.js, or null when nothing can be compared. */
export function lineOf ({group, kind, ruleset}, set, feature, values) {
	const {promised, missing: notThere, behindDecision} = values || {promised: [], missing: [], behindDecision: []};
	const onPurpose = Object.fromEntries(notThere.map(kind => [kind, reasonFor(feature, kind)]).filter(([, reason]) => reason));
	const missing = notThere.filter(kind => !onPurpose[kind]);
	const lasting = values ? lastingKinds(feature) : [];
	const id = idOf(`${set.name} / ${group}`, feature);
	return {id, name: feature.name, source: feature.source, kind, ruleset, origin: set.origin, state: stateOf(values && {promised, missing, behindDecision}), promised, missing, onPurpose, behindDecision, lasting};
}

/** The line for an entry that stops the count. */
export const errorLine = (owner, set, e) => lineOf(owner, set, {name: `(error) ${e.message}`, source: owner.source, entries: [], ref: owner.group}, null);

/** With more options, a Decision is a list such as all feats. Then the first ones tell enough. */
const MAX_OPTIONS = 16;
/** So many answers of a Decision whose options are no simple list, such as the one for two ability scores. */
const OTHER_ANSWERS = 6;
/** A Decision for one ability score, such as in "Resilient", has a value for each score. */
const scoresOf = ({type, spec}) => (type === "ability" && spec?.kind === "choose" && spec.count === 1 ? spec.from.map(score => ({[score]: spec.amount})) : []);
/** Expertise needs a proficiency, so the character picks the skills first. */
const isSkills = ({id}) => /:skill:\d+$/.test(id);
/** The character with each option of what a feature lets the player pick. An option can open one more Decision, such as a skill. */
function withOptions ({char, choices, picks}, idx) {
	const values = ({options = []}) => options.slice(0, MAX_OPTIONS).map(({value}) => value).filter(value => typeof value === "string");
	const filled = ({id}) => Array.from({length: OTHER_ANSWERS}, (_, i) => fill(char, idx, {ids: [id], rand: count => 1 + (i % count)}).char);
	const answers = choices.flatMap(choice => {
		const all = values(choice);
		const scores = scoresOf(choice);
		if (scores.length) return scores.map(value => ({...char, choices: {...char.choices, [choice.id]: value}}));
		if (!all.length) return filled(choice);
		// The answer of a Decision with more than one pick is a list.
		const answer = i => (Array.isArray(choice.value) ? Array.from({length: Math.min(choice.count || 1, all.length)}, (_, n) => all[(i + n) % all.length]) : all[i]);
		return all.map((_, i) => ({...char, choices: {...char.choices, [choice.id]: answer(i)}}));
	});
	const modes = picks.flatMap(pick => values(pick).map(value => ({...char, state: {...char.state, modes: {...char.state?.modes, [pick.id]: value}}})));
	return [...answers.map(one => answered(one, idx)), ...modes];
}

/**
 * The kinds of values that the picks of a Pool give. The app keeps a pick above the limit of its Pool, so a character without
 * the feature still has its value. That is why this compares the character without the picks and with them.
 */
function kindsOfPools (check, char, pools, idx) {
	const skills = evaluate(char, idx).choices.filter(isSkills).map(({id}) => id);
	const filled = ids => fill(char, idx, {ids, rand: () => 1}).char;
	return pools.flatMap(({id}) => check.kindsBetween(filled(skills), filled([...skills, id])));
}

/**
 * `valuesOf` of only-text.js. `empty` is the character without answers. For the kinds behind a Decision, it looks again with
 * each option. A kind that no option gives is missing: a feat can open a Decision for an ability score, and have another value
 * that the app does not know.
 */
export function valuesWithOptions (check, idx, feature, empty) {
	const values = check.valuesOf(feature);
	if (!values?.behindDecision.length) return values;
	const opened = check.openedBy(feature);
	const fromPools = kindsOfPools(check, empty, opened[0].pools, idx);
	let open = values.behindDecision.filter(kind => !fromPools.includes(kind));
	for (const other of opened.flatMap(one => withOptions(one, idx))) {
		if (!open.length) break;
		const found = createTextCheck(other, idx, MORE).valuesOf(feature);
		if (found) open = open.filter(kind => [...found.missing, ...found.behindDecision].includes(kind));
	}
	return {...values, missing: open, behindDecision: []};
}

/** Looks at each feature of a group once. `more(feature)` gives fields that the lines get too. */
export function measureGroup (idx, set, group, more = () => ({})) {
	const found = new Map();
	for (const owner of group) {
		const add = line => found.set(line.id, line);
		try {
			const full = answered(owner.char, idx);
			for (const char of [full, ...withOtherFeatures(full, idx)]) {
				const check = createTextCheck(char, idx, MORE);
				for (const feature of evaluate(char, idx).features) {
					if (!owner.has(feature) || found.has(idOf(`${set.name} / ${owner.group}`, feature))) continue;
					add({...lineOf(owner, set, feature, valuesWithOptions(check, idx, feature, owner.char)), ...more(feature)});
				}
			}
		} catch (e) {
			add(errorLine(owner, set, e));
		}
	}
	return [...found.values()];
}

/**
 * Looks at each feature of a set once: [{id, name, source, kind, ruleset, origin, state, promised, missing,
 * behindDecision, lasting}]. `part` of `parts` splits the work: all parts together give each feature once. `every` takes
 * only each n-th entry, always the same ones.
 */
export function measureCoverage (bundle, set = OFFICIAL, {part = 0, parts = 1, every = 1} = {}) {
	const {idx, groups} = groupsOf(bundle, set);
	const isWanted = number => number % parts === part && Math.floor(number / parts) % every === 0;
	return [...groups].filter(([group]) => isWanted(numberOf(group))).flatMap(([, group]) => measureGroup(idx, set, group));
}

// ---------- The numbers ----------

const shareOf = (all, missing) => (all ? 100 * (1 - missing / all) : NaN);

/**
 * The numbers of each rules version and origin that has features. `fullShare` is the share of the features that the app
 * applies in full, of all with a value that the count can judge. `valueShare` is the share of the values, and `lastingShare`
 * the one of the values that count at all times.
 */
export function tableOf (found) {
	const groups = RULESETS.flatMap(ruleset => ORIGINS.map(origin => ({ruleset, origin})));
	return groups.map(({ruleset, origin}) => {
		const own = found.filter(one => one.ruleset === ruleset && one.origin === origin);
		const counts = Object.fromEntries(STATES.map(state => [state, own.filter(one => one.state === state).length]));
		const values = {all: 0, missing: 0, lasting: 0, lastingMissing: 0};
		for (const {promised, missing, behindDecision, lasting} of own) {
			const judged = promised.filter(kind => !behindDecision.includes(kind));
			const judgedLasting = judged.filter(kind => lasting.includes(kind));
			values.all += judged.length;
			values.missing += missing.length;
			values.lasting += judgedLasting.length;
			values.lastingMissing += judgedLasting.filter(kind => missing.includes(kind)).length;
		}
		const {full, part, text} = counts;
		return {
			ruleset, origin, features: own.length, ...counts, fullShare: shareOf(full + part + text, part + text),
			valueShare: shareOf(values.all, values.missing), lastingShare: shareOf(values.lasting, values.lastingMissing),
		};
	}).filter(({features}) => features);
}

/** How well a feature gives a kind of value: 2 on the sheet, 1 after a choice, 0 only in the text or not at all. */
function rankOf (one, kind) {
	if (!one?.promised.includes(kind) || one.missing.includes(kind)) return 0;
	return one.behindDecision.includes(kind) ? 1 : 2;
}

/** The values that the app gives less well than before: [{id, kinds}]. A feature that is gone loses all of its values. */
export function lostValues (before, after) {
	const now = new Map(after.map(one => [one.id, one]));
	return before.map(one => ({id: one.id, kinds: one.promised.filter(kind => rankOf(now.get(one.id), kind) < rankOf(one, kind))}))
		.filter(({kinds}) => kinds.length);
}

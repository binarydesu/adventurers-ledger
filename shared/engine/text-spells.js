// The spells that a feature gives only in its text: "You can cast the haste spell without expending a spell slot." The
// data has most of them in the field `additionalSpells`. This module reads the others, and the picks of a feature such as
// "Choose two level 3 spells in your spellbook". It knows a small set of forms, and another sentence gives nothing.
import {blocksOf, READING} from "./feature-text.js";
import {numberOf} from "./number-words.js";
import {lc, stripTags} from "../util.js";

/** A name of a spell without its tag, between signs that no text has. */
const SPELL_TAG = /\{@spell ([^|}]{1,80})(\|[^|}]*)?[^}]*\}/g;
const NAMED = /«([^»]{1,120})»/g;
/** Each text on its own: homebrew can have a tag without its end, and such a tag must not take in what comes after the text. */
/** Homebrew can name a spell without a tag: "you know the alter self spell, which counts as a bard spell for you" */
const WITHOUT_TAG = /(?<=\byou know the )([a-z][a-z' -]{2,30})(?= spell, which counts as an? [a-z]+ spell for you\b)/gi;
const withMarks = text => text.replace(SPELL_TAG, (_, name, source = "") => `«${name}${source.replace("|", "^")}»`).replace(WITHOUT_TAG, "«$1»");

/** "without expending a spell slot", "without using a 3rd-level spell slot", "once with this trait" */
const NO_SLOT = "(?:without (?:(?:expending|using|spending|needing|requiring|consuming) )?(?:a|any|one of your|your)? ?(?:\\d\\w\\w-level )?(?:spell )?slots?"
	+ "|(?:rather than|instead of) (?:expending|using|spending) a spell slot|once with this (?:trait|feature|feat))\\b";
const AT_WILL = "at will\\b";
/** Who casts: the character, and not "a creature can cast". */
const CAST = "\\b(?:you|and) (?:(?:can|may|also|now|then|instead|immediately) )*cast ";
const ITSELF = /^(?:it|(?:the|this|that|each|either) spell|(?:each of )?(?:these|those) spells)\b/;
const FREE_CAST = new RegExp(`${CAST}([^.;]{0,240}?)(?:${NO_SLOT}|(${AT_WILL}))`);
/** "You can cast one of the following spells, without expending a spell slot: haste, fly, or jump." */
const ONE_OF_LIST = new RegExp(`${CAST}one of the following spells\\b[^.;:]{0,80}${NO_SLOT}[^.;:]{0,80}: ?(.+)`);
/** A plain sentence with no moment in front of it. When the feature has no limit at all, the cast has none. */
const PLAIN = /^(?:in addition, )?you can (?:also )?cast /;
/** "You can use this feature to cast haste": the limit of the feature counts for the cast. */
const CAST_BY_FEATURE = /\byou can use (?:this|the) (?:feature|trait|ability) to cast ([^.;]{0,120})/;
const A_LIMIT = /\bfinish a\b|\bnumber of times\b|\bonce\b|\btwice\b|\b\w+ times\b|\bper (?:day|rest|turn)\b|\buntil\b|\bexpend (?!ing)|\bspend\b/;
/** "When you cast haste without expending a spell slot" only speaks of a cast. */
const ONLY_WHEN = /\b(?:when|whenever|if|once|after|each time|the next time|before|until) you (?:can )?(?:also )?cast [^.;]*$/;
/** The cost in front of the cast: "you can expend one soul fragment to cast", "you can spend 3 sorcery points to cast". */
const COST = /\byou can (?:also )?(?:(?:use|take) an? (?:[a-z]+ )?action (?:to|and) )?(?:expend|spend|use) (?:(an?|one|two|three|four|five|six|\d+) )?(?:uses? of (?:your |the )?)?([a-z' -]{2,40}?) (?:and|to) cast ([^.;]{0,160})/;
/** Who pays with the points of a class uses no slot: "you can expend 3 blood points to cast the haste spell on yourself". */
const POINTS = / points?$/;
const WITHOUT_SLOT = new RegExp(NO_SLOT);
/** An action is no cost that a counter has. */
const ACTION = /\b(?:action|reaction|turn|movement)\b/;

/** "You know the guidance cantrip", "you learn the haste spell" */
const KNOWN = /\byou (?:also |already |now )?(?:know|learn|gain) (?:the )?(?:spells? |cantrips? )?((?:«[^»]+»(?:,? (?:and|or) |, )?)+)/;
const PREPARED = /\byou always have (?:the )?((?:«[^»]+»(?:,? and |, )?)+)(?: spells?)? prepared\b/;
const OR = /»,? or «/;
/** "Your cantrip is Poison Spray, and your spells are Fog Cloud and Misty Step": the text around it gives each spell once per long rest. */
const OWN_CANTRIP = /^your cantrip is («[^»]+»)/;
const OWN_SPELLS = /\byour spells are ((?:«[^»]+»(?:,? and |, )?)+)/;

/** The level that a sentence needs: "starting at 7th level, you can ..." */
const FROM_LEVEL = /(?:^|, )(?:(?:starting|beginning|also|then) )?(?:at|when you reach|once you reach|after you reach) (?:(\d+)(?:st|nd|rd|th) level|(?:[a-z ]+ )?level (\d+))\b/;
const levelIn = line => {
	const [, before, behind] = FROM_LEVEL.exec(line) || [];
	return Number(before || behind || 1);
};

const namesIn = text => [...text.matchAll(NAMED)].map(([, name]) => name);

/** The spells that a sentence lets the character cast without a slot: {names, isAtWill, cost?}, or null. `last` are the names before it. */
function freeCast (line, last) {
	const paid = COST.exec(line);
	if (paid && !ACTION.test(paid[2]) && (WITHOUT_SLOT.test(line) || POINTS.test(paid[2]))) {
		const names = namesIn(paid[3].split(WITHOUT_SLOT)[0]);
		return names.length ? {names, isAtWill: false, cost: {name: paid[2].trim(), count: numberOf(paid[1]) || 1}} : null;
	}
	const listed = ONE_OF_LIST.exec(line);
	if (listed) return {names: namesIn(listed[1]), isAtWill: false};
	const byFeature = CAST_BY_FEATURE.exec(line);
	if (byFeature) return {names: namesIn(byFeature[1]), isAtWill: false};
	const match = FREE_CAST.exec(line);
	if (!match || ONLY_WHEN.test(line.slice(0, match.index + match[0].length))) return null;
	const names = namesIn(match[1]);
	if (names.length) return {names, isAtWill: Boolean(match[2])};
	// "You always have haste prepared and can cast it without ..."
	const before = namesIn(line.slice(0, match.index));
	const about = before.length ? before : last;
	return ITSELF.test(match[1]) && about.length ? {names: about, isAtWill: Boolean(match[2])} : null;
}

/**
 * The spells in the text of a feature: [{ref, kind, minLevel, isAtWill?, isOpen?, isOnce?, cost?, block?}]. `kind` is "free" (without a
 * spell slot), "known" or "prepared". `ref` is "name" or "name|source". `minLevel` is the level that the sentence needs.
 * `isOnce`: one cast for each long rest. `isOpen`: the text has no limit and no moment for the cast. `cost` is
 * {name, count}, what a cast uses up. `block` is the name of the part with the sentence, and `withLine` also gives the sentence.
 */
export function spellsInText (entries, {withLine = false} = {}) {
	if (!/\{@spell | spell, which counts as /.test(JSON.stringify(entries ?? null))) return [];
	const marked = JSON.parse(JSON.stringify(entries), (_, value) => (typeof value === "string" ? withMarks(value) : value));
	const found = [];
	const hasLimit = A_LIMIT.test(lc(stripTags(JSON.stringify(entries))));
	for (const {name: block, lines} of blocksOf(null, marked, READING.asWritten)) {
		let last = [];
		for (const line of lines.map(lc)) {
			const at = {minLevel: levelIn(line), ...(block ? {block} : {}), ...(withLine ? {line} : {})};
			const add = (names, kind, more = {}) => names.forEach(name => found.push({ref: name.replace("^", "|"), kind, ...at, ...more}));
			const isChoice = OR.test(line);
			const known = KNOWN.exec(line);
			if (known && !isChoice) add(namesIn(known[1]), "known");
			const prepared = PREPARED.exec(line);
			if (prepared) add(namesIn(prepared[1]), "prepared");
			const [, ownCantrip] = OWN_CANTRIP.exec(line) || [];
			if (ownCantrip) add(namesIn(ownCantrip), "known");
			const [, ownSpells] = OWN_SPELLS.exec(line) || [];
			if (ownSpells) add(namesIn(ownSpells), "free", {isOnce: true});
			const free = freeCast(line, last);
			const isOpen = !hasLimit && PLAIN.test(line);
			if (free) add(free.names, "free", {isAtWill: free.isAtWill, ...(isOpen ? {isOpen} : {}), ...(free.cost ? {cost: free.cost} : {})});
			const names = namesIn(line);
			if (names.length) last = names;
		}
	}
	return found;
}

const AS_LEVEL = /\bas an? ([1-9])(?:st|nd|rd|th)-level spell\b|\bat level ([1-9])\b/;
/** "While wearing the helm, you can use an action to cast levitate", "the amulet allows its wearer to cast locate object", "As an action, you can cast ..." */
const ITEM_CASTS = new RegExp("(?:^|[,:] |\\band )(?:additionally, |in addition, )?"
	+ "(?:you can|(?:the|this) [a-z' -]{2,40} (?:allows|lets) (?:its|the) (?:wearer|wielder|bearer|holder) (?:to )?)"
	+ "([^.;«]{0,120}?)\\bcast (?!a particular)([^.;]{0,200}»)");
/** Only after another event, or only as a part of another cast. */
const AFTER_EVENT = /\b(?:when|whenever|if|once|after|each time|until|instead of|sorcery points?|slots?)\b/;
/** No rest and no dawn brings such a cast back. */
const ONE_TIME = /» (?:spell )?once without\b/;
const WHILE_HELD = /\b(?:when|once) (?:worn|held|attuned|wielded)\b/g;
const OF_CHARGES = /\b(?:expend|spend|use) (an?|one|two|three|four|five|\d+) (?:of (?:its|the [a-z' -]{2,30}) )?charges?\b/;
/** "it can't be used to cast that spell again until the next dawn", "it can't cast either spell until the next dawn" */
const EACH_ONCE = /\b(?:that spell can't be cast|can't be used to cast that(?: same)? spell|can't cast (?:either|that)(?: same)? spell)\b[^.;]*\bun(?:til|less)\b[^.;]*\b(?:dawn|dusk)\b/;
/** "The easiest way is to simply cast the spell using the artifact's power, which requires no spell slots": the name can stand in the sentence before. */
const BY_ITS_POWER = /\bcast (?:the )?(?:«[^»]{1,120}» )?spell using the [a-z]{3,20}'s power, which requires no spell slots?\b/;
/** The spells that an item casts by its text: [[key, names]] with the keys of the field of the data, such as "daily.1e" or "other". */
function castsOfItem (entries) {
	const marked = JSON.parse(JSON.stringify(entries), (_, value) => (typeof value === "string" ? withMarks(value) : value));
	return blocksOf(null, marked, READING.asWritten).flatMap(({lines}) => lines.map(lc).flatMap((line, i) => {
		if (BY_ITS_POWER.test(line)) {
			const own = namesIn(line);
			const names = own.length ? own : namesIn(lc(lines[i - 1] || ""));
			return names.length ? [["other", null, names.map(name => name.replace("^", "|"))]] : [];
		}
		const plain = line.replace(WHILE_HELD, "");
		const match = ITEM_CASTS.exec(plain);
		if (!match || ONE_TIME.test(plain) || AFTER_EVENT.test(plain.slice(0, match.index)) || AFTER_EVENT.test(match[1])) return [];
		const [, cost] = OF_CHARGES.exec(match[1]) || [];
		const isEachOnce = lines.slice(i + 1, i + 3).some(next => EACH_ONCE.test(lc(next)));
		const names = namesIn(match[2]).map(name => name.replace("^", "|"));
		if (cost) return [["charges", String(numberOf(cost)), names]];
		return [isEachOnce ? ["daily", "1e", names] : ["other", null, names]];
	}));
}

/**
 * What an item without a field for its spells gives, in the form of this field, or null: "While wearing the mask, you can cast the feather
 * fall spell at will", "While attuned to the staff, you know the True Strike cantrip". A spell with a limit that is a counter of the item,
 * such as "can't be used again until the next dawn", is in the list `other`.
 */
export function itemSpellsInText (entries) {
	const isAlways = ({kind, isAtWill, line}) => (kind === "free" ? isAtWill : kind === "known" && /\bcantrips?\b/.test(line));
	const will = spellsInText(entries, {withLine: true}).filter(isAlways).map(({ref, line}) => {
		const [, before, behind] = AS_LEVEL.exec(line) || [];
		const [name, source] = ref.split("|");
		return `${name}${before || behind ? `#${before || behind}` : ""}${source ? `|${source}` : ""}`;
	});
	const found = will.length ? {will: [...new Set(will)]} : {};
	const plainName = ref => ref.replace(/#\d/, "");
	const known = new Set(will.map(plainName));
	for (const [key, amount, refs] of castsOfItem(entries || [])) {
		const names = refs.filter(ref => !known.has(ref));
		names.forEach(ref => known.add(ref));
		if (!names.length) continue;
		if (amount === null) found[key] = [...(found[key] || []), ...names];
		else found[key] = {...found[key], [amount]: [...(found[key]?.[amount] || []), ...names]};
	}
	return Object.keys(found).length ? found : null;
}

/** "You always have the listed spells prepared", "you gain domain spells at the cleric levels listed in the table" */
const PREPARES_LISTED = /\balways have the listed spells prepared\b|\byou gain (?:domain|oath|circle) spells at the [a-z]+ levels listed\b/;
const LEVEL_COLUMN = /^(?:[a-z' -]+ )?level$/;
const SPELL_COLUMN = /^(?:prepared )?spells$/;
/** "Glyph of Warding (Thunder)" is the spell with a note. */
const plainSpellNames = cell => stripTags(cell).split(/,\s*/).map(name => lc(name).replace(/\s*\([^)]*\)$/, "").trim()).filter(Boolean);
/** The spells of a cell as "name" or "name|source". A tag names the book of its spell. */
function spellNames (cell) {
	const tags = [...String(cell).matchAll(/\{@spell ([^|}]+)(?:\|([^|}]+))?[^}]*\}/g)];
	return tags.length ? tags.map(([, name, source]) => lc(source ? `${name}|${source}` : name)) : plainSpellNames(String(cell));
}

/** The spells that a table of the text always prepares, by the level in the class: [{ref, kind: "prepared", minLevel}]. */
export function spellTableInText (entries) {
	if (!Array.isArray(entries) || !entries.some(entry => typeof entry === "string" && PREPARES_LISTED.test(lc(entry)))) return [];
	const isOfSpells = ({type, colLabels: labels = []}) => type === "table" && labels.length === 2
		&& LEVEL_COLUMN.test(lc(stripTags(labels[0]))) && SPELL_COLUMN.test(lc(stripTags(labels[1])));
	return entries.filter(entry => isOfSpells(entry || {})).flatMap(({rows = []}) => rows.flatMap(row => {
		const minLevel = parseInt(stripTags(String(row?.[0])), 10);
		return minLevel && Array.isArray(row) ? spellNames(row[1]).map(ref => ({ref, kind: "prepared", minLevel})) : [];
	}));
}

const PREPARES_MARK = /\byou always have the spells on your spells of the mark list\b[^.]*\bprepared\b/;
/** Whether the text prepares the spells that a dragonmark only adds to the list of a class. */
export const preparesSpellsOfMark = entries => blocksOf(null, entries, READING.asWritten).some(({lines}) => lines.some(line => PREPARES_MARK.test(lc(line))));

const ABILITY = "(strength|dexterity|constitution|intelligence|wisdom|charisma)";
const CASTS_WITH = new RegExp(`\\b${ABILITY} is your spellcasting ability for\\b|\\busing ${ABILITY} as (?:the|your) spellcasting (?:ability|modifier)\\b`);
/** The ability that the text names for its spells, such as "wis", or null. */
export function spellAbilityInText (entries) {
	const lines = blocksOf(null, entries, READING.asWritten).flatMap(block => block.lines);
	const found = lines.map(line => CASTS_WITH.exec(lc(line))).find(Boolean);
	return found ? (found[1] || found[2]).slice(0, 3) : null;
}

// ---------- Picks ----------

/** "Choose one {@filter level 6 Magus spell|spells|level=6|class=magus} as your surge spell." */
const TAGGED_PICK = new RegExp("(?:^|[.!] |\\bin addition, )(?:you )?(?:can )?choose (?:an?|one) \\{@filter [^|{}]{3,80}\\|spells\\|([^{}]{3,120})\\}"
	+ "(?: list)?(?: as (?:your|this) [a-z' -]{3,40}| from any spell list of a level for which you have spell slots)?\\.", "i");
const CAST_PICK_ONCE = /\bcast (?:it|this spell|that spell|your [a-z]+ spell|this [a-z]+) once\b[^.]*\bwithout (?:expending |using )?a spell slot\b/i;
const AFTER_LONG_REST = /\bfinish a long rest\b/i;
/**
 * The spell that the player picks for a free cast, with the filter that the data has in its text, or null:
 * {filter, isPrepared}. The cast comes back with a long rest.
 */
export function taggedSpellPick (entries) {
	if (!/\|spells\|/.test(JSON.stringify(entries ?? null))) return null;
	for (const {raw, lines} of blocksOf(null, entries, READING.asWritten)) {
		const filter = raw.map(text => TAGGED_PICK.exec(text)?.[1]).find(Boolean);
		if (!filter || !lines.some(line => CAST_PICK_ONCE.test(line)) || !lines.some(line => AFTER_LONG_REST.test(line))) continue;
		return {filter, isPrepared: lines.some(line => /\byou always have (?:that|this|the) spell prepared\b/i.test(line))};
	}
	return null;
}

const COUNT = "(an?|one|two|three)";
const OF_BOOK = "(?: of your choice)?(?: that are)? (?:in|from) your spellbook";
/** [form, match => the levels of the spells]. All of them are about the spellbook of a wizard. */
const PICKS = [
	[new RegExp(`\\bchoose ${COUNT} (\\d)(?:st|nd|rd|th)-level (?:[a-z]+ )?spells?${OF_BOOK}`), ([, count, level]) => Array(numberOf(count) || 1).fill(level)],
	[new RegExp(`\\bchoose ${COUNT} level (\\d) (?:[a-z]+ )?spells?${OF_BOOK}`), ([, count, level]) => Array(numberOf(count) || 1).fill(level)],
	[new RegExp(`\\bchoose a (\\d)(?:st|nd|rd|th)-level (?:[a-z]+ )?spell and a (\\d)(?:st|nd|rd|th)-level (?:[a-z]+ )?spell${OF_BOOK}`), ([, a, b]) => [a, b]],
	[new RegExp(`\\bchoose a level (\\d) and a level (\\d) (?:[a-z]+ )?spell${OF_BOOK}`), ([, a, b]) => [a, b]],
];
const CAST_THEM = new RegExp(`${CAST}(?:those|these|each of (?:these|those|them)|them|it|either|both)\\b[^.;]{0,80}${NO_SLOT}`);
const ONCE = /\bonce\b/;
/** A number of uses for all picks together is a counter of the feature, and no form of this module. */
const SEVERAL = /\bnumber of times\b|\b(?:twice|(?:two|three|four) times)\b/;
const BACK = /\b(?:again|before)\b[^.]*\bfinish a (?:(short)(?: rest)? or (?:a )?long|long) rest/;

/**
 * The spells of the spellbook that the player picks for free casts, or null: {levels, per, isPrepared, isAction}. `per` is
 * "will", "rest" or "daily". `isPrepared`: they are always prepared. `isAction`: only spells with the casting time of an action.
 */
export function spellPicksInText (entries) {
	const text = JSON.stringify(entries ?? null);
	if (!/spellbook/i.test(text) || !/\bchoose\b/i.test(text)) return null;
	for (const {lines} of blocksOf(null, entries, READING.asWritten)) {
		const words = lines.map(lc);
		const at = words.findIndex(line => PICKS.some(([form]) => form.test(line)));
		if (at < 0) continue;
		const [form, levelsOf] = PICKS.find(([one]) => one.test(words[at]));
		const behind = words.slice(at);
		const cast = behind.find(line => CAST_THEM.test(line));
		if (!cast) continue;
		const back = behind.map(line => BACK.exec(line)).find(Boolean);
		if ((ONCE.test(cast) && !back) || behind.some(line => SEVERAL.test(line))) continue;
		return {
			levels: levelsOf(form.exec(words[at])),
			per: !ONCE.test(cast) ? "will" : back[1] ? "rest" : "daily",
			isPrepared: behind.some(line => /\byou always have (?:those|these) spells prepared\b/.test(line)),
			isAction: /\bcasting time of an action\b/.test(words[at]),
		};
	}
	return null;
}

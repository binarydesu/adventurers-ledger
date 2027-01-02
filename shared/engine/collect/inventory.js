// The items of a character with their entries of the data, and what the active ones give.
import {isBag} from "../bags.js";
import {findSpell} from "./spell-search.js";
import {castLevels} from "../cast-levels.js";
import {getAnyItem} from "../data-index.js";
import {allTexts, plainTexts, sentenceReader, sentences} from "../feature-text.js";
import {itemActive, itemLabel, resolveItem} from "../items.js";
import {scorePicksOf, scoresInText, withPickedScores} from "../item-score-picks.js";
import {makesShield, withLastingBonuses} from "../item-limits.js";
import {itemValues, ownCriticalRanges} from "../item-values.js";
import {itemSpellsInText} from "../text-spells.js";
import {DEFENSE_KINDS} from "../own-defenses.js";
import {heldSpell, spellHolder} from "../spell-holders.js";
import {itemSpellNumbers, parseAttachedSpells} from "../spell-list.js";
import {lc, stripTags} from "../../util.js";

/** The reference to show for an entry that the data does not have. */
function missingRef (idx, entry) {
	// An item from a base item and a magic variant: the base item counts first.
	if (entry?.variant && entry.base) return getAnyItem(idx, entry.base) ? entry.variant : entry.base;
	return entry?.ref || entry?.base;
}

/** The items that the data has, as {entry, item, active, bag, container}. The others get a note. */
function inventoryRows ({char, idx}, notes) {
	const rows = [];
	for (const entry of Array.isArray(char.inventory) ? char.inventory : []) {
		const found = resolveItem(idx, entry);
		// What the form of an own item says counts all the time.
		const item = found && !found.rules ? withLastingBonuses(found) : found;
		if (!item) {
			notes.add("warn.unknownItem", {ref: missingRef(idx, entry)});
			continue;
		}
		notes.addChecked(item);
		// An own item whose template is not in the data any more keeps what the form says. The text and the spells are gone.
		if (item.rules?.base && !getAnyItem(idx, item.rules.base)) notes.add("warn.unknownItem", {ref: item.rules.base});
		rows.push({entry, item, active: itemActive(entry, item), bag: isBag(entry, item), container: null});
	}
	// A reference counts only from something that is no bag to a bag. A bag changes nothing but the weight.
	const bagIds = new Set(rows.filter(row => row.bag).map(row => row.entry.id));
	for (const row of rows) if (!row.bag && bagIds.has(row.entry.container)) row.container = row.entry.container;
	return rows;
}

/** The defenses of an item, from its fields and from its text. `from` is its name. */
function defensesOf (item) {
	const valuesOf = kind => (Array.isArray(item[kind]) ? item[kind] : []).filter(value => typeof value === "string");
	const found = [...DEFENSE_KINDS.flatMap(kind => valuesOf(kind).map(value => ({kind, value, isField: true}))), ...itemValues(item).defenses];
	return found.map(({kind, value, isField}) => ({kind, value, isField: Boolean(isField), from: itemLabel(item)}));
}

/** A row with the spells of its item: the one that the player chose for it, those in a field of the data, or those in its text. */
const withSpells = idx => row => ({
	...row, attached: heldSpell(row.entry, row.item, key => idx.spells.get(key)) || row.item.attachedSpells || itemSpellsInText(row.item.entries),
});

const AFTER_LONG_REST = /\b(?:finish|complete) a long rest\b/i;
const EACH_DAY = /\b(?:dawn|dusk|sunset|sunrise|midnight|noon|nightfall|(?:per|each|every|a) day|24 hours|daily)\b/i;
/** The uses of a spell in a field of the data are for each day. The text of the item can name a long rest instead. */
function afterLongRest (entries) {
	const texts = plainTexts(entries || []);
	return texts.some(text => AFTER_LONG_REST.test(text)) && !texts.some(text => EACH_DAY.test(text));
}

/** The spells of an item with what only its text says: the level of the cast, and a long rest for the uses. */
function withTexts (spells, item, rules) {
	const inText = castLevels(item.entries);
	const isLong = spells.some(({limit}) => limit?.recharge === "day") && (spellHolder(item)?.isOnceARest || afterLongRest(item.entries));
	return spells.map(one => {
		const level = one.castLevel ? null : inText.get(lc(one.uid.split("|")[0]));
		return {
			...one,
			...(level > findSpell(rules, one.uid).ent?.level ? {castLevel: level} : {}),
			...(isLong && one.limit?.recharge === "day" ? {usage: {...one.usage, id: "longRest"}, limit: {...one.limit, recharge: "long"}} : {}),
		};
	});
}

/** An item with the scores that only its text gives ("your Strength is 20") or that the player has picked. */
function withScore (item, picks) {
	const rule = itemValues(item).rules.find(({score}) => score);
	if (rule) return {...item, ability: {static: {[rule.scoreOf]: rule.score}}};
	const ability = scoresInText(item);
	return ability ? {...item, ability} : withPickedScores(item, picks);
}

/**
 * - `rows`: {entry, item, active, bag, container}
 * - `active`: the items that count
 * - `scorePicks`: the ability scores that the player chooses for the active items, see item-score-picks.js
 * - `attunedCount`
 * - `spells`: the spells of the active items, as {item, entryId, spells, ability, numbers}
 * - `defenses`: their resistances, immunities and vulnerabilities, as {kind, value, from, onlyFor}. `onlyFor` has the species, when nobody else gets it.
 */
export function readInventory (rules, notes) {
	const rows = inventoryRows(rules, notes);
	const inUse = rows.filter(row => row.active);
	const scorePicks = inUse.flatMap(row => scorePicksOf(row, rules.char.state));
	return {
		rows,
		active: inUse.map(({entry, item}) => withScore(item, scorePicks.filter(pick => pick.entryId === entry.id))),
		scorePicks,
		attunedCount: rows.filter(({entry, item}) => entry.attuned && item.reqAttune).length,
		spells: inUse.map(withSpells(rules.idx)).filter(({attached}) => attached).map(({entry, item, attached}) => {
			const {ability, spells} = parseAttachedSpells(attached);
			return {item: itemLabel(item), entryId: entry.id, numbers: itemSpellNumbers(item.entries), ability, spells: withTexts(spells, item, rules)};
		}),
		defenses: inUse.flatMap(({item}) => defensesOf(item).filter(one => isLasting(one, item, notes)).map(({kind, value, from, isField}) => {
			const onlyFor = isField ? speciesFor(kind, item.entries) : null;
			return {kind, value, from, ...(onlyFor ? {onlyFor} : {})};
		})),
	};
}

/** Words that say that the item gives a vulnerability while it is in use, and not only a potion, a card or a random property. */
const LASTING_VULNERABILITY = new RegExp("\\b(?:while|creature) (?:cursed|wearing|holding|carrying|wielding|attuned)\\b[^.]*\\bvulnerab"
	+ "|\\byou(?:'re| are)\\b[^.]*\\bvulnerable\\b"
	+ "|\\bas long as you (?:are|remain) (?:cursed|attuned)\\b[^.]*\\bvulnerab"
	+ "|\\bvulnerab[^.]*\\bwhile (?:(?:you're|you are) )?(?:cursed|wearing|holding|carrying|wielding|attuned)\\b", "i");
const lastingVulnerabilities = sentenceReader(line => LASTING_VULNERABILITY.test(stripTags(line)));

/** Words that say that the character gets only one of the types in the field, and not all of them. */
const ONE_TYPE = {
	__proto__: null,
	resist: /\bresistance to (?:one of the following damage types|a damage type of your choice|the chosen damage type)\b/i,
	immune: /\bimmun(?:e|ity) to (?:one of the following damage types|a damage type of your choice|the chosen damage type)\b/i,
};
const DEFENSE_WORD = {
	__proto__: null, resist: /\bresistan(?:ce|t)\b/i, immune: /\bimmun(?:e|ity)\b/i, conditionImmune: /\bimmun(?:e|ity)\b|\b(?:can't|cannot) be\b/i,
};
const oneTypeKinds = sentenceReader(line => Object.keys(ONE_TYPE).find(kind => ONE_TYPE[kind].test(stripTags(line))));
const withoutTables = entries => JSON.parse(JSON.stringify(entries, (_, value) => (value?.type === "table" ? null : value)));
const wordsIn = kind => line => DEFENSE_WORD[kind].test(stripTags(line));
const inTexts = {resist: sentenceReader(wordsIn("resist")), immune: sentenceReader(wordsIn("immune"))};
const outsideTables = {resist: sentenceReader(wordsIn("resist"), withoutTables), immune: sentenceReader(wordsIn("immune"), withoutTables)};

/** Whether a field with several types is a choice, or the rows of a table of which the item has only some. */
function isOneOfField (kind, item) {
	if (!ONE_TYPE[kind] || item[kind].length < 2) return false;
	const isOnlyInTable = inTexts[kind](item.entries).length > 0 && !outsideTables[kind](item.entries).length;
	return isOnlyInTable || oneTypeKinds(item.entries).includes(kind);
}

const CONDITIONS = "(?:blinded|charmed|deafened|exhaust(?:ed|ion)|frightened|fear|grappled|paralyzed|petrified|poisoned|prone|restrained|stunned)";
const DEFENDS = {
	__proto__: null, resist: /\bdamage\b/i, immune: /\bdamage\b/i, conditionImmune: new RegExp(`\\b(?:${CONDITIONS}|disease)\\b`, "i"),
};
/** Words that bind a defense to a use of the item, to a state or to a place: "for 10 minutes", "while furious". */
const FOR_A_MOMENT = new RegExp("\\bfor (?:the next |up to |another )?(?:\\d+|\\d*d\\d+|one|an?) (?:minute|hour|round|day)s?\\b"
	+ "|\\bfor (?:that|the) (?:duration|next minute)\\b|\\bduring which time\\b"
	+ "|\\bwhile (?:furious|in [a-z]+ form|poisoned|you are under the effect|(?:this|the) [a-z]+ is (?:glowing|lit|active))\\b|\\band are inside\\b"
	+ "|^the painted creature\\b", "i");
const isAboutField = kind => line => DEFENSE_WORD[kind].test(line) && DEFENDS[kind].test(line);
const momentIn = kind => line => (isAboutField(kind)(line) ? {isShort: FOR_A_MOMENT.test(line)} : null);
const momentsOf = Object.fromEntries(Object.keys(DEFENDS).map(kind => [kind, sentenceReader(momentIn(kind))]));

/** "The scale becomes a +1 shield. A creature wielding the shield has immunity": the other item gives it. */
const shieldReaders = Object.fromEntries(Object.keys(DEFENDS).map(kind => [
	kind, sentenceReader(line => /^a creature wielding the shield\b/i.test(line) && isAboutField(kind)(line)),
]));
const ofTheShield = kind => shieldReaders[kind] || (() => []);

/** Whether the text gives the defense of a field only for a moment. A note then names it with its condition. */
function isForAMoment (kind, {entries}) {
	const lines = momentsOf[kind]?.(entries) || [];
	return lines.length > 0 && lines.every(({isShort}) => isShort);
}

/** "If you are a dwarf attuned to the axe, you gain the following benefits:" */
const FOR_SPECIES = /(?:^|[.:] )if you(?: are|'re) an? ([a-z]+(?:,? or (?:an? )?[a-z]+)?)\b[^.]*\bfollowing benefits:$/i;
/** The species to whom the text gives the defense of a field, when it gives it to nobody else, or null. */
function speciesFor (kind, entries) {
	if (!DEFENSE_WORD[kind] || !Array.isArray(entries)) return null;
	const isAbout = isAboutField(kind);
	const found = [];
	const walk = list => list.forEach((entry, i) => {
		const [, names] = (typeof list[i - 1] === "string" && FOR_SPECIES.exec(stripTags(list[i - 1]))) || [];
		const isIn = allTexts(entry).flatMap(sentences).some(line => isAbout(line));
		if (!isIn) return;
		if (names) found.push(lc(names).split(/,? or (?:an? )?/));
		else if (Array.isArray(entry?.entries)) walk(entry.entries);
		else found.push(null);
	});
	walk(entries);
	return found.length && found.every(Boolean) ? found.flat() : null;
}

/** Whether a defense of an item counts while the item is in use. A vulnerability from the fields of the data needs a text for it. */
function isLasting ({kind, isField}, item, notes) {
	if (!isField || !Array.isArray(item.entries)) return true;
	if (isForAMoment(kind, item) || (makesShield(item) && ofTheShield(kind)(item.entries).length)) return false;
	if (kind === "vulnerable" ? lastingVulnerabilities(item.entries).length : !isOneOfField(kind, item)) return true;
	notes.addData(item.name, "time", kind);
	return false;
}

/** Whether a species has one of these names, also as a creature that it counts as. */
const isOfSpecies = (species, names) => names.some(name => [species?.name, ...[species?.creatureTypeTags].flat()].some(own => lc(own).includes(name)));

/** The damage types to which the character has a resistance from two sources, when the text of an item asks for it: [{type, from}]. */
function twiceResisted (inUse, known) {
	const isTwice = (type, i) => {
		const isFromOther = inUse.some((other, n) => n !== i && defensesOf(other.item).some(({kind, value}) => kind === "resist" && lc(value) === type));
		return isFromOther || known.has(type);
	};
	return inUse.flatMap(({item}, i) => itemValues(item).twice.filter(type => isTwice(type, i)).map(type => ({type, from: itemLabel(item)})));
}

/**
 * Adds what the active items give to the collectors. `species` is the one of the character. The defenses of the player come after it, and the scores are not
 * known yet.
 */
export function addItemValues ({values, proficiencies, grants}, inventory, species) {
	const inUse = inventory.rows.filter(row => row.active);
	const immune = twiceResisted(inUse, values.resist);
	for (const {kind, value, from, onlyFor} of inventory.defenses) {
		if (!onlyFor || isOfSpecies(species, onlyFor)) values.addDefense(kind, value, from);
	}
	for (const {type, from} of immune) values.addDefense("immune", type, from);
	for (const {item} of inUse) {
		const found = itemValues(item);
		const known = found.knownSkills.filter(({skill}) => proficiencies.has("skill", skill));
		const senses = [...found.senses, ...found.others.filter(one => !isOfSpecies(species, one.species)).flatMap(one => one.senses)];
		values.addFromItem(item.name, {...found, senses, rules: [...found.rules, ...known.map(({skill, bonus}) => ({skillBonus: bonus, skills: [skill]}))]});
		grants.addFromItem(found.proficiencies, {type: "item", name: item.name});
	}
}

/** The fields of an item with a value that the sheet has, and what such a value is about: the groups of sheet/moment-notes.js. */
const GROUPS_OF_FIELDS = {
	bonusWeapon: ["attack", "damage"], bonusWeaponAttack: ["attack"], bonusWeaponDamage: ["damage"], bonusAc: ["ac"], bonusSavingThrow: ["save"],
	bonusAbilityCheck: ["check"], bonusSpellAttack: ["attack"], bonusSpellSaveDc: ["spellDc"], modifySpeed: ["speed"], critThreshold: ["critical"],
	ability: ["score"],
};
/** The sheet adds the bonus of a weapon only to the attacks with it, so another item needs its text. */
const OF_WEAPON = /^bonusWeapon/;
const WITH_ATTACKS = /^(?:M|R|A|AF)(?:\||$)/;
const knownFields = item => Object.keys(GROUPS_OF_FIELDS)
	.filter(field => item[field] && (field !== "critThreshold" || ownCriticalRanges(item).length))
	.filter(field => (!OF_WEAPON.test(field) || WITH_ATTACKS.test(item.type || "")));

/** The items in use in the form of `namedFeatures`, for the readers of what counts only for a moment or after a hit. */
export const itemsAsFeatures = items => items.filter(({entries}) => entries?.length).map(item => ({
	name: item.name, origin: "item", entries: itemValues(item).texts,
	feature: {name: item.name, source: item.source, origin: {type: "item", name: item.name}, entries: item.entries},
	known: [...knownFields(item).flatMap(field => GROUPS_OF_FIELDS[field]), ...itemValues(item).rules.flatMap(rule => Object.keys(rule))],
}));

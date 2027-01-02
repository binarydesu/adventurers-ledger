// The items of a character with their entries of the data, and what the active ones give.
import {isBag} from "../bags.js";
import {getAnyItem} from "../data-index.js";
import {sentenceReader} from "../feature-text.js";
import {itemActive, itemLabel, resolveItem} from "../items.js";
import {withLastingBonuses} from "../item-limits.js";
import {itemValues, ownCriticalRanges} from "../item-values.js";
import {itemSpellsInText} from "../text-spells.js";
import {DEFENSE_KINDS} from "../own-defenses.js";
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

/** A row with the spells of its item: a field of the data has them, or only the text. */
const withSpells = row => ({...row, attached: row.item.attachedSpells || itemSpellsInText(row.item.entries)});

/** An item with the score that only its text sets: "your Strength is 20". */
function withScore (item) {
	const rule = itemValues(item).rules.find(({score}) => score);
	return rule ? {...item, ability: {static: {[rule.scoreOf]: rule.score}}} : item;
}

/**
 * - `rows`: {entry, item, active, bag, container}
 * - `active`: the items that count
 * - `attunedCount`
 * - `spells`: the spells of the active items, as {item, entryId, spells, ability, numbers}
 * - `defenses`: their resistances, immunities and vulnerabilities, as {kind, value, from}
 */
export function readInventory (rules, notes) {
	const rows = inventoryRows(rules, notes);
	const inUse = rows.filter(row => row.active);
	return {
		rows,
		active: inUse.map(row => withScore(row.item)),
		attunedCount: rows.filter(({entry, item}) => entry.attuned && item.reqAttune).length,
		spells: inUse.map(withSpells).filter(({attached}) => attached).map(({entry, item, attached}) => ({
			item: itemLabel(item),
			entryId: entry.id,
			numbers: itemSpellNumbers(item.entries),
			...parseAttachedSpells(attached),
		})),
		defenses: inUse.flatMap(({item}) => defensesOf(item).filter(one => isLasting(one, item, notes)).map(({kind, value, from}) => ({kind, value, from}))),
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
const DEFENSE_WORD = {__proto__: null, resist: /\bresistan(?:ce|t)\b/i, immune: /\bimmun(?:e|ity)\b/i};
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

/** Whether a defense of an item counts while the item is in use. A vulnerability from the fields of the data needs a text for it. */
function isLasting ({kind, isField}, item, notes) {
	if (!isField || !Array.isArray(item.entries)) return true;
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
	for (const {kind, value, from} of inventory.defenses) values.addDefense(kind, value, from);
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

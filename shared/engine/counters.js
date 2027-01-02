// The counters of a character: what the sheet shows under "Resources". A counter has an id, a maximum and a
// recharge: "short", "short1" (one use on a short rest, or `atShortRest` uses, and all on a long rest), "long", "day" or "none". The play state
// stores the spent uses under the id, so the form of an id must not change (docs/adr/0003-ids-of-counters.md).
// `buildCounters` gets plain values and never changes them. The data and the character are untrusted.
import {displayName, slug, stripTags, lc} from "../util.js";
import {parseDice} from "../dice.js";
import {FEATURE_MODES, FEATURE_RESOURCES, RESOURCE_COLUMNS, TAKES_OWN_COUNTER, matchesRuleOfOwner} from "./curated.js";
import {sentenceReader} from "./feature-text.js";
import {gainInText} from "./item-text-fixes.js";
import {highestOf} from "./item-stock.js";
import {itemUses} from "./item-uses.js";
import {itemLabel} from "./items.js";
import {withMoreUses} from "./more-uses.js";
import {numberOf} from "./number-words.js";
import {poolOf} from "./uses/table-pools.js";
import {textUses, withoutUses} from "./text-uses.js";
import {ruleFor} from "./rule-differences.js";

// -------------------------------------------------------------------------------------------------
// What a counter belongs to

const ITEM = "item:";
const OWN = "custom:";

/** The id of the charges of an inventory entry. The spent ones stay with the item when it moves into a bag. */
export const chargeId = entryId => `${ITEM}${entryId}`;
/** Stands before the name of a limit that only the text of an item has. An id of an entry never has this sign. */
const PART = "#";
const MAX_PART = 60;
/** The id of such a limit. `part` is the name of the block with it, or null. */
const itemUseId = (entryId, part) => `${chargeId(entryId)}${PART}${slug(part || "use").slice(0, MAX_PART)}`;

/**
 * What the counter with this id belongs to: {type: "item", id} for an inventory entry, {type: "custom", id} for an own
 * counter of the player, or null for a counter of the rules.
 */
export function counterOwner (counterId) {
	if (counterId.startsWith(ITEM)) return {type: "item", id: counterId.slice(ITEM.length).split(PART)[0]};
	if (counterId.startsWith(OWN)) return {type: "custom", id: counterId.slice(OWN.length)};
	return null;
}

// -------------------------------------------------------------------------------------------------
// Charges of items

/** When the data says that an item gets charges back. Dawn, dusk and midnight come once a day. */
const RECHARGE = new Map([["dawn", "day"], ["dusk", "day"], ["midnight", "day"], ["restShort", "short"], ["restLong", "long"]]);

/** What an item gets back: a number as text, a dice expression, or null for all charges. */
export function rechargeAmount (raw) {
	if (raw == null) return null;
	const text = stripTags(String(raw)).replace(/\s+/g, "").toLowerCase();
	if (/^\d{1,3}$/.test(text)) return text;
	if (!/d/.test(text)) return null;
	try {
		parseDice(text);
		return text;
	} catch {
		return null;
	}
}

/**
 * The charges of an inventory entry: {max, recharge, amount}, or null. An item that needs attunement has them only
 * while it is attuned. `recharge` is "day", "short", "long" or "none" (the player counts them back).
 */
export function itemCharges (entry, item) {
	const max = typeof item?.charges === "string" ? highestOf(stripTags(item.charges)) : item?.charges;
	if (!Number.isInteger(max) || max < 1 || max > 999) return null;
	if (item.reqAttune && !entry?.attuned) return null;
	if (!(Number(entry?.qty ?? 1) > 0)) return null;
	const recharge = RECHARGE.get(item.recharge) || "none";
	return {max, recharge, amount: recharge === "day" ? (!item.rules && gainInText(item)) || rechargeAmount(item.rechargeAmount) : null};
}

// -------------------------------------------------------------------------------------------------
// Free uses of granted spells

const originOf = g => `${g.origin?.type ?? ""}|${g.origin?.name ?? ""}`;
const spellId = key => `res:spell:${slug(key)}`;
/** How many spells the name of a counter for a list has. The play state and the favorites store ids up to a length. */
const [LIST_NAMES, MAX_ID] = [4, 180];

/**
 * The counters of granted spells with limited free uses: {id, name, grants}. "resource" spells cost points of another
 * counter. Grants with the same `useList` share their uses. An origin has one counter for a spell. The first origin of a
 * spell keeps the id without the origin (docs/adr/0003-ids-of-counters.md).
 */
function freeUseGroups (granted) {
	const groups = [];
	const bySpell = new Map(); // origin and spell -> group
	const byList = new Map();
	for (const g of granted) {
		if (g.kind !== "innate" || !g.uses?.per || ["resource", "feature"].includes(g.uses.per)) continue;
		const origin = originOf(g);
		let group = bySpell.get(`${origin}|${g.key}`) || (g.useList && byList.get(`${origin}|${g.useList}`));
		if (!group) {
			group = {origin, grants: [], spells: new Map()};
			groups.push(group);
			if (g.useList) byList.set(`${origin}|${g.useList}`, group);
		}
		bySpell.set(`${origin}|${g.key}`, group);
		group.grants.push(g);
		group.spells.set(spellId(g.key), `${g.name}`);
	}
	const origins = new Map(); // name of a spell -> the origins that have a counter for it
	for (const {origin, spells} of groups) for (const name of spells.values()) origins.set(lc(name), (origins.get(lc(name)) || new Set()).add(origin));
	const taken = new Set();
	const had = new Set(); // the spells of the groups before
	for (const group of groups) {
		const [first] = group.grants;
		const own = spellId(first.key);
		const id = had.has(own) ? `${own}:${slug(first.origin?.type)}:${slug(first.origin?.name)}`.slice(0, MAX_ID) : own;
		group.id = id;
		for (let n = 2; taken.has(group.id); ++n) group.id = `${id}:${n}`;
		taken.add(group.id);
		for (const spell of group.spells.keys()) had.add(spell);
		// Two counters with a spell of the same name also have the name of the origin.
		const names = [...new Set(group.spells.values())];
		const twice = names.some(name => origins.get(lc(name)).size > 1);
		const list = names.length > LIST_NAMES ? [...names.slice(0, LIST_NAMES), "…"] : names;
		group.name = `${list.join(" / ")}${twice && first.origin?.name ? ` (${first.origin.name})` : ""}`;
	}
	return groups;
}

/** The counter that pays for the free uses of a granted spell: grant -> id. */
export const freeUseCounters = granted => new Map(freeUseGroups(granted).flatMap(({id, grants}) => grants.map(g => [g, id])));

// -------------------------------------------------------------------------------------------------
// The list

const OWN_RECHARGES = ["short", "long", "short1", "none"];

/** The maximum of an own counter: a whole number from 1 to 999. */
function ownMax (raw) {
	const n = Math.trunc(Number(raw));
	return Number.isFinite(n) ? Math.max(1, Math.min(999, n)) : 1;
}

const isUnlimited = cell => /unlimited/i.test([cell, cell?.value].find(v => typeof v === "string") || "");

/** The number in a cell of the class table. NaN or undefined for a cell without one. */
function cellNumber (cell) {
	if (typeof cell === "number") return cell;
	return typeof cell === "string" ? parseInt(cell, 10) : cell?.value;
}

/** The columns of the class table that are counters, such as "Rages": [{id, name, max, unlimited, recharge, origin, owner}]. */
function tableCounters ({ruleset, classes, features}) {
	const out = [];
	// A column such as "Moss Points" is a counter when a feature of the class says which rest brings the points back.
	const ofText = (label, key) => features.filter(({classKey}) => classKey === key).map(({entries}) => poolOf(entries)).find(pool => pool?.label === label);
	for (const {key, level, cls, subclass} of classes) {
		for (const group of [...(cls.classTableGroups || []), ...(subclass?.subclassTableGroups || [])]) {
			const row = (group.rows || group.rowsSpellProgression || [])[level - 1];
			(group.colLabels || []).forEach((label, column) => {
				const name = stripTags(label);
				const rule = RESOURCE_COLUMNS[lc(name)] || ofText(lc(name), key);
				if (!rule) return;
				const unlimited = isUnlimited(row?.[column]);
				const max = unlimited ? 0 : cellNumber(row?.[column]);
				if (!unlimited && !(Number.isFinite(max) && max > 0)) return;
				const recharge = typeof rule.recharge === "object" ? rule.recharge[ruleset] : rule.recharge;
				const origin = {type: "class", name: cls.name, classKey: key};
				out.push({id: `res:${key}:${slug(name)}`, name, max, unlimited, recharge, origin, owner: key});
			});
		}
	}
	return out;
}

/** The counter of a feature with a rule in curated.js. */
function ruleCounter (feature, rule, {classes, inventory, mod, pb, totalLevel}) {
	const {classKey} = feature;
	const level = classKey ? classes.find(c => c.key === classKey)?.level || 0 : totalLevel;
	const attuned = inventory.some(({entry, item}) => entry?.attuned && item?.reqAttune);
	const name = rule.label || rule.feature;
	return {
		id: `res:${slug(name)}:${classKey || feature.origin}`,
		name,
		max: rule.uses(level, {mod, pb, totalLevel}),
		recharge: typeof rule.recharge === "function" ? rule.recharge(level, {classKey, attuned}) : rule.recharge,
		origin: {type: feature.origin, name: feature.name, ...(classKey ? {classKey} : {})},
		owner: classKey || "",
	};
}

/** The ability that a class casts its spells with. */
const castingAbility = ({cls, subclass} = {}) => subclass?.spellcastingAbility || cls?.spellcastingAbility;

/** A value that the number of uses depends on, see `amountOf` in uses/amounts.js. */
function basisValue ({pb: isPb, ability, levelOf, isStage}, {mod, pb, totalLevel, stage, raised = [], classes = []}, cls) {
	if (isPb) return pb;
	if (isStage) return stage || 0;
	if (levelOf === "character") return totalLevel;
	if (levelOf) return levelOf === lc(cls?.cls?.name) ? cls.level : 0;
	// A trait or a feat names no class. Then the best of the abilities of the character counts.
	const ofSpells = () => [castingAbility(cls)].filter(Boolean).concat(cls ? [] : classes.map(castingAbility).filter(Boolean));
	const abilities = ability === "spell" ? ofSpells() : ability === "raised" ? raised : [ability].flat();
	return abilities.length ? Math.max(...abilities.map(one => mod[one] || 0)) : 0;
}

/** The number of uses that the text of a feature gives. `cls` is the class of the feature with its level, if it has one. */
function maxOf ({count, steps = [], plus = 0, factor = 1, roundUp = false, min = 0, also, ...basis}, values, cls) {
	if (count) {
		// The number of a later level can depend on a value too.
		const last = steps.filter(([level]) => (cls?.level || values.totalLevel) >= level).at(-1);
		return typeof last?.[1] === "object" ? maxOf(last[1], values, cls) : last?.[1] ?? count;
	}
	const {levelOf} = basis;
	if (levelOf && levelOf !== "character" && levelOf !== lc(cls?.cls?.name)) return 0;
	const round = roundUp ? Math.ceil : Math.floor;
	return Math.max(min, plus + round(factor * basisValue(basis, values, cls)) + (also ? basisValue(also, values, cls) : 0), 0);
}

/** The maximum and the recharge of the uses that the text of a feature gives (`uses`, from text-uses.js). */
const valuesOf = (uses, values, cls) => ({max: maxOf(uses, values, cls), recharge: uses.recharge});

/** The stage of the transformation that an option belongs to: the highest one that the options of the character need. */
function stageOf ({feature}, features) {
	const own = feature?.transformation;
	return own ? Math.max(...features.map(f => f.feature?.transformation).filter(one => one?.name === own.name).map(({stage}) => stage)) : 0;
}

/** The counter of a feature with its uses in the text. `isOneOf`: the feature has a counter for each of its parts. */
function textCounter (feature, uses, values, isOneOf) {
	const {classKey} = feature;
	// Dice with a name are known by it: the features that spend them say "Psionic Energy Die".
	const name = uses.label ? displayName(uses.label) : feature.name;
	// "Loud Song (one use)" can have more uses at a higher level, and the counter shows the number.
	const shown = withoutUses(name);
	const part = uses.part || feature.part;
	return {
		id: `res:${slug(name)}:${classKey || feature.origin}${isOneOf ? `:${slug(uses.part)}` : ""}`,
		name: uses.part && !uses.label ? `${shown}: ${uses.part}` : shown,
		...valuesOf(uses, values, values.classes.find(c => c.key === classKey)),
		...(uses.amount ? {amount: uses.amount} : {}),
		origin: {type: feature.origin, name: feature.of || feature.name, ...(part ? {part} : {}), ...(classKey ? {classKey} : {})},
		owner: classKey || "",
	};
}

/** "You can use your Wild Shape an unlimited number of times." A sentence about casting is about a spell. */
const UNLIMITED = /^(?:(?:starting |beginning )?at \d+th level, )?you can use (?:your|the) ([a-z' -]{3,40}?)(?: feature)? an unlimited number of times$/i;
const unlimitedUses = sentenceReader(line => UNLIMITED.exec(stripTags(line).replace(/\.$/, ""))?.[1]);

/** Takes the limit from the counters whose feature has no limit any more. */
function withoutLimits (counters, features) {
	const names = new Set(features.flatMap(({entries}) => unlimitedUses(entries)).map(lc));
	return counters.map(counter => (names.has(lc(counter.name)) && counter.origin?.type !== "item" ? {...counter, max: 0, unlimited: true} : counter));
}

/** "You regain 4 expended sorcery points whenever you finish a short rest": a part of the points of a class comes back sooner. */
const PART_BACK = /\byou regain (\w+) expended ([a-z' -]{2,40}?) when(?:ever)? you finish a short rest$/i;
const partsBack = sentenceReader(line => {
	const [, count, name] = PART_BACK.exec(stripTags(line).replace(/\.$/, "")) || [];
	return numberOf(count) > 1 ? {name: lc(name), count: numberOf(count)} : null;
});

/** Gives the counters of a long rest the part that a feature brings back at a short rest, as `atShortRest`. */
function withPartsBack (counters, features) {
	const parts = new Map(features.flatMap(({entries}) => partsBack(entries)).map(({name, count}) => [name, count]));
	const isWithPart = ({name, recharge, unlimited}) => parts.has(lc(name)) && recharge === "long" && !unlimited;
	return counters.map(counter => (isWithPart(counter) ? {...counter, recharge: "short1", atShortRest: parts.get(lc(counter.name))} : counter));
}

/** Whether the blocks of a feature are the options of a Mode. Without a pick, the character has none of them. */
const isOfMode = ({name}) => FEATURE_MODES.some(({feature, also = []}) => [feature, ...also].some(one => lc(one) === lc(name)));

/** Whether a granted spell with the origin `from` can be one of the text of a feature. All traits of a species have one origin. */
function isFrom ({classKey, origin, feature}, from) {
	if (classKey || from?.classKey) return from?.classKey === classKey;
	return from?.type === origin && from.name === feature?.origin.name;
}

/** The counter for the free uses of a granted spell, or of a list of spells. */
function spellCounter ({id, name, grants: [{uses, origin, key}]}) {
	const ofClass = origin?.classKey ? {classKey: origin.classKey} : {};
	return {
		id,
		name,
		max: uses.count || 1,
		recharge: uses.per === "rest" ? "short" : "long",
		origin: {type: origin?.type, name: origin?.name, ...ofClass, spell: key},
	};
}

/** The id of the uses of a spell, or of a group of spells, that an item gives. */
export const itemSpellUseId = (entryId, name) => itemUseId(entryId, `spell ${name}`);

/** The counters for the spells of items with a number of uses for each day or rest. Spells of one group share a counter. */
function itemSpellCounters (itemSpells) {
	const groups = new Map();
	for (const spell of itemSpells.filter(({limit}) => limit)) groups.set(spell.counterId, [...(groups.get(spell.counterId) || []), spell]);
	return [...groups].map(([id, spells]) => {
		const [{limit, origin}] = spells;
		const part = [...new Set(spells.map(spell => spell.name))].slice(0, LIST_NAMES).join(" / ");
		return {id, name: `${origin.name}: ${part}`, max: limit.count, recharge: limit.recharge, origin: {...origin, part}};
	});
}

/** The limits that stand only in the text of an item, for the same items that have their charges. */
function itemTextUses (entry, item, itemSpells) {
	if ((item.reqAttune && !entry.attuned) || !(Number(entry.qty ?? 1) > 0)) return [];
	// The text and the field of the data say the same about a spell.
	const counted = new Set(itemSpells.filter(({origin, limit}) => limit && origin.entryId === entry.id).map(({name}) => lc(name)));
	return itemUses(item.entries, counted, {hasCharges: Boolean(item.charges)});
}

/** The counters of these limits. An item with charges can have some too. */
function itemUseCounters (inventory, itemSpells, pb) {
	const all = inventory.map(({entry, item}) => ({id: entry.id, label: itemLabel(item), uses: itemTextUses(entry, item, itemSpells)}));
	const limited = all.filter(({uses}) => uses.length);
	return limited.flatMap(one => {
		const {id, label, uses} = one;
		const same = limited.filter(other => other.label === label);
		const name = same.length > 1 ? `${label} (${same.indexOf(one) + 1})` : label;
		const nameOf = part => (part && !lc(label).includes(lc(part)) ? `${name}: ${part}` : name);
		return uses.map(({part, count, recharge, unit, amount}) => ({
			id: itemUseId(id, part), name: unit ? `${nameOf(part)} (${unit})` : nameOf(part), max: count === "pb" ? pb : count, recharge,
			...(amount ? {amount} : {}),
			origin: {type: "item", name: label, entryId: id, ...(part ? {part} : {})},
		}));
	});
}

/** The charges of items. Two items of one name get a number, like two bags. */
function chargeCounters (inventory) {
	const charged = inventory.map(({entry, item}) => ({id: entry.id, label: itemLabel(item), charges: itemCharges(entry, item)})).filter(i => i.charges);
	return charged.map(item => {
		const {id, label, charges: {max, recharge, amount}} = item;
		const same = charged.filter(other => other.label === label);
		const name = same.length > 1 ? `${label} (${same.indexOf(item) + 1})` : label;
		return {id: chargeId(id), name, max, recharge, ...(amount ? {amount} : {}), origin: {type: "item", name: label, entryId: id}};
	});
}

/** A counter that the player added. */
const ownCounter = ({id, name, max, recharge}) => ({
	id: `${OWN}${id}`,
	name: String(name).slice(0, 60),
	max: ownMax(max),
	recharge: OWN_RECHARGES.includes(recharge) ? recharge : "long",
	origin: {type: "custom"},
});

/**
 * The list that the counters go into. `add` leaves out a counter without uses and one that is there already.
 * `own` are the counters of the player, and `isTaken` says that a counter of the rules stands for one of them.
 */
function counterList (ruleset, own) {
	const counters = [];
	const ids = new Set();
	const names = new Set(); // "name|class"
	const taken = new Set();
	const hasName = (name, owner) => names.has(`${lc(name)}|${owner}`);
	/** With an `owner` (a class), a name counts once: a feature adds nothing to a column of the class table. */
	const add = ({id, name, max, recharge, amount, origin, owner = ""}) => {
		if (!max || ids.has(id) || (owner && hasName(name, owner))) return;
		ids.add(id);
		if (owner) names.add(`${lc(name)}|${owner}`);
		const mine = TAKES_OWN_COUNTER.has(lc(name)) && own.find(c => !taken.has(c) && lc(c.name).trim() === lc(name));
		if (mine) taken.add(mine);
		// Another class can have this counter already. Then the first one keeps its id, and the higher number counts.
		const isShared = owner && ruleFor(ruleset, "sharedCounters").includes(lc(name));
		const first = isShared ? counters.find(c => lc(c.name) === lc(name)) : null;
		if (!first) counters.push({id: mine ? `${OWN}${mine.id}` : id, name, max, recharge, ...(amount ? {amount} : {}), origin});
		else if (!first.unlimited && max > first.max) Object.assign(first, {max, recharge});
	};
	const addUnlimited = ({id, name, recharge, origin, owner}) => {
		counters.push({id, name, max: 0, unlimited: true, recharge, origin});
		names.add(`${lc(name)}|${owner}`);
	};
	return {counters, add, addUnlimited, hasName, isTaken: counter => taken.has(counter)};
}

/**
 * The counters of a character, in the order of the sheet: {id, name, max, recharge, origin}. A counter without a limit
 * has `unlimited` and the maximum 0. Charges can have `amount`, what a new day gives back.
 * `classes` are {key, level, cls, subclass} with the entries of the data, and `features` are {name, origin, cls,
 * classKey, entries, feature}, as `matchesRule` reads them. A feature without a rule can have its uses in the text of `entries`.
 * The part of a feature for one option of a Mode has its own name, and `of` and `part` say where it stands.
 * `raised` has the ability that each feat increases: {feat, ability}. `granted` are the spells from features, `itemSpells`
 * the ones of active items, `inventory` has {entry, item}, and
 * `own` are the counters that the player added. One with a name in TAKES_OWN_COUNTER is no counter of its own: the
 * counter of the rules has its id.
 */
export function buildCounters ({
	ruleset, classes = [], features = [], granted = [], inventory = [], itemSpells = [], own = [], raised = [], mod, pb, totalLevel,
}) {
	const mine = own.filter(r => r && r.id && r.name);
	const list = counterList(ruleset, mine);
	for (const counter of tableCounters({ruleset, classes, features})) {
		if (counter.unlimited) list.addUnlimited(counter);
		else list.add(counter);
	}

	const free = freeUseGroups(granted);
	const isFreeSpell = (feature, spells) => free.some(({grants}) => grants.some(g => isFrom(feature, g.origin) && spells.has(lc(g.name))));
	// The player picked the spells of the feature, and each of them has its own counter.
	const hasPicks = ({name, classKey}) => free.some(({grants}) => grants.some(g => g.feature === name && g.origin?.classKey === classKey));
	const texts = textUses(features.filter(f => f.origin !== "class" || f.classKey));
	const shared = {mod, pb, totalLevel, classes};
	for (const feature of features) {
		const {name, origin, classKey} = feature;
		const ofFeat = origin === "feat" ? raised.filter(({feat}) => feat === name).map(({ability}) => ability) : [];
		const values = {...shared, stage: stageOf(feature, features), raised: ofFeat};
		if (hasPicks(feature)) continue;
		const rules = FEATURE_RESOURCES.filter(r => matchesRuleOfOwner(r, {...feature, ruleset}));
		const uses = texts.get(feature);
		for (const rule of rules) {
			const counter = ruleCounter(feature, rule, {inventory, ...values});
			// Several books have a trait with the same name and other uses. So the text of a trait wins over the rule, also
			// when another trait changes the uses.
			list.add(uses && !uses.parts && origin !== "class" ? {...counter, ...valuesOf(uses, values)} : counter);
		}
		// "Rages" of the class table is the counter of Rage. A free spell with uses in the data has a counter below.
		const levelOfOwner = classes.find(c => c.key === classKey)?.level ?? totalLevel;
		const isTooEarly = uses?.minLevel > levelOfOwner;
		const isWithoutCounter = () => !isTooEarly && !list.hasName(`${name}s`, classKey) && !isFreeSpell(feature, uses.spells);
		if (!rules.length && uses && !uses.isChanged && !(uses.parts && isOfMode(feature)) && isWithoutCounter()) {
			for (const one of uses.parts || [uses]) list.add(textCounter(feature, one, values, Boolean(uses.parts)));
		}
	}
	for (const group of free) list.add(spellCounter(group));
	const ofItems = [...chargeCounters(inventory), ...itemUseCounters(inventory, itemSpells, pb), ...itemSpellCounters(itemSpells)];
	list.counters.push(...ofItems);
	for (const counter of mine) if (!list.isTaken(counter)) list.add(ownCounter(counter));
	const isWorn = ({entry, item}) => entry.equipped !== false && (!item.reqAttune || entry.attuned);
	const all = withMoreUses(list.counters, [...features, ...inventory.filter(isWorn).map(({item}) => item)]);
	return withPartsBack(withoutLimits(all, features), features);
}

const PER = {__proto__: null, short: "rest", long: "daily", short1: "daily", day: "daily"};
/**
 * The free casts of `spells` that the counter of a feature pays for, with the number and the rest of this counter. A spell
 * of a feature without a counter has `isInText`: only the text says when and how often the character can cast it. `uses.part` names the
 * part of the feature with the spell. `uses.isOpen`: the data has the spell without a limit, and that counts without a counter.
 */
export function withFeatureCounters (spells, counters) {
	return spells.flatMap(spell => {
		if (spell.uses?.per !== "feature") return [spell];
		const {feature, part, isOpen} = spell.uses;
		const isOfClass = c => (c.origin?.classKey || null) === (spell.origin?.classKey || null);
		const own = counters.filter(c => isOfClass(c) && [c.origin?.name, c.name].includes(feature));
		const counter = own.length === 1 ? own[0] : own.find(c => lc(c.origin.part) === lc(part)) || own.find(c => !c.origin.part);
		if (!counter) return isOpen ? [{...spell, uses: {will: true}}] : [{...spell, uses: null, isInText: true}];
		const uses = counter.unlimited ? {will: true} : {per: PER[counter.recharge] || counter.recharge, count: counter.max};
		return [{...spell, uses, ...(counter.unlimited ? {} : {counterId: counter.id})}];
	});
}

// -------------------------------------------------------------------------------------------------
// Search by name

/**
 * The counters that a name of the rules means, in the order of the sheet. "Rage" means "Rages", and "Lay on Hands" means
 * "Lay on Hands (pool)". The name of the feature that a counter comes from counts too, but a counter for one part of
 * a feature has only the name of this part. The charges of an item never match. With `part`, a part of the name is
 * enough when no counter fits: the spells say "Ki" for "Ki Points".
 */
export function countersNamed (counters, name, {part = false} = {}) {
	const wanted = lc(name);
	if (!wanted) return [];
	const own = counters.filter(c => c.origin?.type !== "item");
	const found = own.filter(c => {
		if (c.origin?.part) return lc(c.origin.part) === wanted;
		const plain = lc(c.name).replace(/\s*\(.*\)$/, "");
		return plain === wanted || plain === `${wanted}s` || lc(c.origin?.name) === wanted;
	});
	return found.length || !part ? found : own.filter(c => lc(c.name).includes(wanted));
}

// -------------------------------------------------------------------------------------------------
// Spent uses
//
// The play state can have more spent than there is, for example when the character lost levels. Then no use is left.
// The stored number stays until something changes the counter, and then it goes down to the maximum first.
// The functions that change a play state change the one that they get, like `setConcentration`.

/** The spent uses of a counter, never more than it has. A counter without a limit spends nothing. */
export function spentUses (state, counter) {
	return counter.unlimited ? 0 : Math.min(counter.max, Math.max(0, Math.trunc(Number(state?.resourcesUsed?.[counter.id])) || 0));
}

/** How many uses of a counter are left. */
export const usesLeft = (state, counter) => counter.max - spentUses(state, counter);

/** Set the spent uses of a counter, within its limits. */
export function setSpent (state, counter, spent) {
	if (!counter.unlimited) state.resourcesUsed[counter.id] = Math.min(counter.max, Math.max(0, spent));
}

/** Spend uses of a counter. */
export const spendUses = (state, counter, count = 1) => setSpent(state, counter, spentUses(state, counter) + count);

/** The recharge kinds that a rest gives back. */
const REST_RECHARGE = {short: ["short", "short1"], long: ["short", "short1", "long"]};

/** What a "short" or "long" rest gives back. */
export function restCounters (state, counters, kind) {
	for (const c of counters) {
		if (!REST_RECHARGE[kind].includes(c.recharge) || !spentUses(state, c)) continue;
		setSpent(state, c, c.recharge === "short1" && kind === "short" ? spentUses(state, c) - (c.atShortRest || 1) : 0);
	}
}

/** The charges of several new days as one amount: "1d6+1" gives "7d6+7" for seven days. */
function ofDays (amount, days) {
	return amount.replace(/(\d*)(d\d+)|\d+/g, (number, count, die) => (die ? `${(count || 1) * days}${die}` : `${number * days}`));
}

/** The counters that get a rolled number of charges back with a new day. Only those with spent charges are in the list. */
export const dayRolls = (state, counters) => counters.filter(c => c.recharge === "day" && /d/.test(c.amount || "") && spentUses(state, c) > 0);

/** What the player rolls for the charges of such a counter after this number of new days. */
export const dayAmount = (counter, days = 1) => (days > 1 ? ofDays(counter.amount, days) : counter.amount);

/** How many charges a counter gets back. The amount of the data is a fixed number for each day or dice, or all charges. */
function backAfterDays ({id, amount}, spent, regained, days) {
	if (!amount) return spent;
	return /^\d+$/.test(amount) ? Number(amount) * days : Math.max(0, regained[id] || 0);
}

/**
 * A new day gives back all charges, a fixed number of them, or the number that was rolled: `regained`, counter id ->
 * number. `days` is the number of new days.
 */
export function newDayCounters (state, counters, regained = {}, days = 1) {
	for (const c of counters) {
		const spent = spentUses(state, c);
		if (c.recharge === "day" && spent) setSpent(state, c, spent - backAfterDays(c, spent, regained, days));
	}
}

// The spent charges of an item move with it. These three read and write the stored number, without a maximum.

export const spentCharges = (state, entryId) => state?.resourcesUsed?.[chargeId(entryId)] || 0;

/** The play state with these spent charges of an inventory entry. The input stays as it is. */
export const withCharges = (state, entryId, spent) => ({...state, resourcesUsed: {...state?.resourcesUsed, [chargeId(entryId)]: spent}});

/** The play state without the spent charges of these inventory entries. The input stays as it is. */
export function withoutCharges (state, entryIds) {
	if (!state?.resourcesUsed) return state;
	const removed = new Set(entryIds);
	const isOther = ([id]) => {
		const owner = counterOwner(id);
		return owner?.type !== "item" || !removed.has(owner.id);
	};
	return {...state, resourcesUsed: Object.fromEntries(Object.entries(state.resourcesUsed).filter(isOther))};
}

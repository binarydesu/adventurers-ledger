// The spells of a character: for each class its limits, its numbers and its Pools, then the slots, and the spells that
// come from other places.
import {ABILITIES, lc, progressionAt} from "../../util.js";
import {casterOf, isPactCaster, pactSlotsAt, slotLevelOf, slotRowAt} from "../class-table.js";
import {freeUseCounters, itemSpellUseId} from "../counters.js";
import {MULTICLASS_SLOTS} from "../curated.js";
import {getClassFeature, getSubclassFeature, subclassKey} from "../data-index.js";
import {itemParts} from "../items.js";
import {sum} from "../numbers.js";
import {freeBookSpells} from "../free-book-spells.js";
import {labeled, named as part, proficiencyPart, shownParts, totalOf} from "../parts.js";
import {evalPreparedFormula} from "../prepared-formula.js";
import {rollField} from "../proficiency.js";
import {prepareRule, ritualRule} from "../spell-list.js";
import {pointPool} from "../spell-points.js";
import {copiedSpells, spellOptions} from "./class-spells.js";
import {ruleFor} from "../rule-differences.js";

const SPELL_LEVELS = 9;
const DEFAULT_ABILITY = "int";

function uniqueBy (list, keyOf) {
	const byKey = new Map();
	for (const x of list) if (!byKey.has(keyOf(x))) byKey.set(keyOf(x), x);
	return [...byKey.values()];
}

const isListed = grant => grant.kind === "prepared" || grant.kind === "known";

/** Returns a function: the save DC and the spell attack with an ability, and their parts. No numbers when the ability is not known. */
function numbersByAbility (facts) {
	const {mod, pb, inventory, effects, modifierParts, d20Parts} = facts;
	const fromTexts = field => effects.map(({rule, named: {name}}) => part(name, rule[field] || 0));
	const moreDc = shownParts([...itemParts(inventory, "bonusSpellSaveDc"), ...fromTexts("spellDc"), ...modifierParts("spellDc")]);
	const moreAttack = shownParts([
		...itemParts(inventory, "bonusSpellAttack"), ...fromTexts("spellAttack"), ...modifierParts("spellAttack"), ...d20Parts,
	]);
	return ability => {
		if (!ABILITIES.includes(ability)) return {ability: null, dc: null, attack: null};
		const own = [labeled(`ability.${ability}`, mod[ability]), proficiencyPart(pb)];
		const attackParts = shownParts([...own, ...moreAttack]);
		const dcParts = shownParts([labeled("base", 8), ...own, ...moreDc]);
		const attack = totalOf(attackParts);
		return {ability, dc: totalOf(dcParts), attack, attackParts, dcParts, ...rollField(facts, "attackDice", attack, {bonus: pb, times: 1})};
	};
}

// -------------------------------------------------------------------------------------------------
// One class

/** How many spells of each kind the class has at its level. Without slots, it has cantrips only. */
function spellLimits ({mod, effects, knownReserved}, {key, level, caster, maxLevel}) {
	const moreCantrips = effects.filter(e => e.rule.bonusCantrips && e.named.classKey === key).map(e => e.rule.bonusCantrips);
	const cantrips = progressionAt(caster.cantripProgression, level) + sum(moreCantrips);
	if (!maxLevel) return {cantrips, prepared: 0, known: 0, book: 0};

	let prepared = 0;
	if (caster.preparedSpellsProgression) prepared = progressionAt(caster.preparedSpellsProgression, level);
	else if (caster.preparedSpells) prepared = Math.max(1, evalPreparedFormula(caster.preparedSpells, level, mod));
	// Spells chosen through class features such as 2014 Magical Secrets count against spells known.
	const known = Math.max(0, progressionAt(caster.spellsKnownProgression, level) - (knownReserved.get(key) || 0));
	const perLevel = Array.isArray(caster.spellsKnownProgressionFixed) ? caster.spellsKnownProgressionFixed : [];
	return {cantrips, prepared, known, book: sum(perLevel.slice(0, level).map(n => Number(n) || 0))};
}

/** Whether a class or a subclass gives a spell for the spellbook. It needs preparation like all others, a cantrip does not. */
const isForBook = ({idx}, {key}, {book}) => grant => Boolean(book) && grant.kind === "known" && grant.alwaysPreparedClass === key
	&& ["class", "subclass"].includes(grant.origin?.type) && idx.spells.get(grant.key)?.level > 0;

/** The spells that the features of a class add to its book for free. They take no pick of the book. */
function freeSpells (facts, caster, limits, options) {
	const given = facts.spellGrants.filter(isForBook(facts, caster, limits)).map(grant => grant.key);
	const names = facts.features.filter(feature => feature.classKey === caster.key).flatMap(feature => freeBookSpells(feature.entries));
	return [...given, ...names.map(name => options.find(({label}) => lc(label) === name)?.value).filter(Boolean)];
}

/**
 * Opens the Pools of a class. `pools` has them as {id, value}. `spellbook` has the spells that stand in the book, and
 * `alwaysListed` the always prepared spells that are also on the list of the class.
 */
function openPools (facts, caster, limits, addPool) {
	const {key, cls} = caster;
	const list = {classKey: key, listKey: caster.listKey};
	const pools = [];
	const open = (suffix, labelKey, limit, options) => {
		if (!limit) return [];
		const id = `spells:${key}:${suffix}`;
		const value = addPool({id, kind: "spell", labelKey, params: {cls: cls.name}, limit, options, classKey: key});
		pools.push({id, value});
		return value;
	};
	const onList = spellOptions(facts, {...list, maxLevel: caster.maxLevel});
	const spells = onList.filter(o => o.level > 0);
	open("cantrips", "pool.cantrips", limits.cantrips, onList.filter(o => o.level === 0));

	// A spell that was copied into the book, for example from a scroll, uses no pick of the book.
	const copied = limits.book ? [...new Set([...copiedSpells(facts, list), ...freeSpells(facts, caster, limits, spells)])] : [];
	const chosen = open("book", "pool.spellbook", limits.book, spells.filter(o => !copied.includes(o.value)));
	const spellbook = [...chosen, ...copied];
	open("known", "pool.spellsKnown", limits.known, spells);
	if (!limits.prepared) return {pools, spellbook, alwaysListed: []};

	const canPrepare = limits.book ? spells.filter(o => spellbook.includes(o.value)) : spells;
	// An always prepared spell takes no place. An old Answer with it stays stored, and it counts again without the grant.
	// A grant of another class is a spell of that class only.
	const isOwn = g => g.kind === "prepared" && (!g.alwaysPreparedClass || g.alwaysPreparedClass === key);
	const always = new Set(facts.spellGrants.filter(isOwn).map(g => g.key));
	open("prepared", "pool.spellsPrepared", limits.prepared, canPrepare.filter(o => !always.has(o.value)));
	return {pools, spellbook, alwaysListed: canPrepare.map(o => o.value).filter(spell => always.has(spell))};
}

/** Mystic Arcanum: one spell of each high level, cast once per long rest without a slot. Returns the grants of the spells. */
function chooseArcana (facts, {key, cls, level, caster, listKey}, ability, choose) {
	const {idx} = facts;
	const origin = {type: "class", name: cls.name, classKey: key};
	const grants = [];
	for (const [classLevel, countBySpellLevel] of Object.entries(caster.spellsKnownProgressionFixedByLevel || {})) {
		if (Number(classLevel) > level) continue;
		for (const [spellLevel, number] of Object.entries(countBySpellLevel || {})) {
			const count = Number(number) || 0;
			if (!count) continue;
			const options = spellOptions(facts, {classKey: key, listKey, maxLevel: SPELL_LEVELS}).filter(o => o.level === Number(spellLevel));
			const id = `spells:${key}:arcanum:${spellLevel}`;
			const params = {count, level: spellLevel};
			const picked = choose({id, type: "pick", kind: "spell", count, params, labelKey: "choice.arcanum", origin, options});
			for (const spell of (picked || []).map(k => ({key: k, ent: idx.spells.get(k)}))) {
				if (!spell.ent) continue;
				const {name, source} = spell.ent;
				grants.push({key: spell.key, name, source, kind: "innate", uses: {per: "long", count: 1}, ability, origin, minLevel: classLevel});
			}
		}
	}
	return grants;
}

/** The features of the class or the subclass that casts. Their texts have the rules for rituals and preparation. */
function casterFeatures (idx, {cls, subclass, caster}) {
	const features = caster === subclass
		? (subclass.subclassFeatures || []).map(ref => getSubclassFeature(idx, String(ref)))
		: (cls.classFeatures || []).map(ref => getClassFeature(idx, String(ref?.classFeature || ref)));
	return features.filter(Boolean);
}

/** The box of a class on the sheet, with its Pools and the spells that it has always. */
function classBox (facts, caster, limits, numbersOf, addPool) {
	const {idx, ruleset, spellGrants} = facts;
	const {key, cls, caster: source, maxLevel, listKey} = caster;
	// An empty text is an ability that the data check did not know. It gives no numbers.
	const numbers = numbersOf(source.spellcastingAbility ?? cls.spellcastingAbility ?? DEFAULT_ABILITY);
	const {pools, spellbook, alwaysListed} = openPools(facts, caster, limits, addPool);
	const inBook = isForBook(facts, caster, limits);
	const own = spellGrants.filter(g => g.alwaysPreparedClass === key && isListed(g) && !inBook(g));
	const keysOf = kind => [...new Set(own.filter(g => g.kind === kind).map(g => g.key))];
	const features = casterFeatures(idx, caster);
	const box = {
		classKey: key,
		className: cls.name,
		...numbers,
		...limits,
		spellbook,
		maxLevel,
		progression: source.casterProgression,
		alwaysPrepared: keysOf("prepared"),
		alwaysListed,
		bonusKnown: keysOf("known"),
		// These spells count as spells of the class. A grant can still name another ability.
		grants: uniqueBy(own, g => `${g.key}|${g.kind}|${g.origin?.name}`)
			.map(g => ({key: g.key, kind: g.kind, uses: g.uses || null, origin: g.origin, ...numbersOf(g.ability || numbers.ability)})),
		prepareChange: prepareRule(source, features),
		ritual: ritualRule(ruleset, features),
		listKey,
		pools: pools.map(p => p.id),
	};
	return {box, pools};
}

// -------------------------------------------------------------------------------------------------
// The slots

/** The levels that a class adds for the slots of a multiclass character. */
function multiclassLevels ({cls, level, caster}, ruleset) {
	const isArtificer = String(cls?.name ?? "").toLowerCase() === "artificer";
	switch (caster.casterProgression) {
		case "full": return level;
		case "artificer": return Math.ceil(level / 2);
		case "1/2": return isArtificer ? Math.ceil(level / 2) : ruleFor(ruleset, "roundHalfCaster")(level / 2);
		case "1/3": return Math.floor(level / 3);
		default: return 0;
	}
}

/** The spell slots of all classes, one number for each spell level. Pact Magic has its own. */
function spellSlots (casters, ruleset) {
	// Only classes with slots at their level count. Without a table in the data (null), a class counts too.
	const counted = casters.filter(c => slotLevelOf(c) !== 0);
	const own = counted.length === 1 ? slotRowAt(counted[0].caster, counted[0].level) : null;
	let row = own || [];
	if (!own && casters.length > 1) {
		const level = sum(counted.map(c => multiclassLevels(c, ruleset)));
		if (level > 0) row = MULTICLASS_SLOTS[Math.min(20, level) - 1];
	}
	return Array.from({length: SPELL_LEVELS}, (_, i) => row[i] || 0);
}

// -------------------------------------------------------------------------------------------------
// The spells from other places

/** Every granted spell that no class box has. This includes the spells that a class without spellcasting gets. */
function otherSpells (grants, boxes, hasSlots, numbersOf) {
	const boxed = new Set(boxes.map(box => box.classKey));
	const counterIds = freeUseCounters(grants);
	const others = grants.filter(g => g.kind !== "expanded" && !(boxed.has(g.alwaysPreparedClass) && isListed(g)));
	return uniqueBy(others, g => `${g.key}|${g.kind}|${g.origin?.name}`).map(g => ({
		key: g.key,
		name: g.name,
		source: g.source,
		kind: g.kind,
		uses: g.uses || null,
		...(g.isInText ? {isInText: true} : {}),
		origin: g.origin,
		minLevel: g.minLevel,
		...(g.castLevel ? {castLevel: g.castLevel} : {}),
		...(g.slots && hasSlots ? {slots: true} : {}),
		...(counterIds.has(g) ? {counterId: counterIds.get(g)} : {}),
		...numbersOf(g.ability),
	}));
}

/** The spells of the active items, and the ones of them that the data does not have (`missing`). */
function spellsOfItems ({itemSpells, findSpell}, boxes, numbersOf) {
	// An item can use the numbers of its caster. With two caster classes, the text does not say which one.
	const casterAbility = boxes.length === 1 ? boxes[0].ability : null;
	const numbersFor = ({ability, numbers: {own, ...fixed}}) => (ability
		? numbersOf(ability)
		: {...numbersOf(own ? casterAbility : null), ...fixed});
	const [found, missing] = [[], []];
	for (const {item, entryId, spells, ...by} of itemSpells) {
		for (const {uid, usage, castLevel, limit} of spells) {
			const {ent, key, name, source} = findSpell(uid);
			const origin = {type: "item", name: item};
			const counter = limit ? {counterId: itemSpellUseId(entryId, limit.group || name), limit} : {};
			if (ent) found.push({key, name, source, usage, castLevel, origin: {...origin, entryId}, ...counter, ...numbersFor(by)});
			else missing.push({key, name, source, origin, usage});
		}
	}
	const idOf = ({key, origin, usage, castLevel}) => `${key}|${origin.name}|${origin.entryId}|${JSON.stringify(usage)}|${castLevel}`;
	return {itemSpells: uniqueBy(found, idOf), missing};
}

/**
 * The spellcasting of the sheet. It opens the Decisions of the classes with `choose` and `addPool`. The result:
 * - `spellcasting`: {classes, slots, pact, points?, other, itemSpells}
 * - `pools`: the Pools of the classes as {id, value}
 * - `grants`: all granted spells, with the ones that the player chose here
 * - `missing`: the spells of items that the data does not have
 */
export function characterSpells (facts, {choose, addPool}) {
	const numbersOf = numbersByAbility(facts);
	const casters = facts.classes.filter(casterOf).map(c => {
		const caster = casterOf(c);
		return {...c, caster, maxLevel: slotLevelOf(c) || 0, listKey: caster === c.subclass ? subclassKey(c.subclass) : c.key};
	});
	const [boxes, pools, grants] = [[], [], [...facts.spellGrants]];
	for (const caster of casters) {
		const limits = spellLimits(facts, caster);
		// No spellcasting yet at this class level (2014 paladin and ranger at level 1).
		if (!caster.maxLevel && !limits.cantrips) continue;
		const own = classBox(facts, caster, limits, numbersOf, addPool);
		boxes.push(own.box);
		pools.push(...own.pools);
		grants.push(...chooseArcana(facts, caster, own.box.ability, choose));
	}

	const isPact = c => isPactCaster(c.caster, c.level);
	const pact = casters.filter(isPact).map(c => pactSlotsAt(c.caster, c.level)).findLast(Boolean) || null;
	const slots = spellSlots(casters.filter(c => !isPact(c)), facts.ruleset);
	const points = facts.variants.spells === "points" ? pointPool(slots) : null;
	const hasSlots = Boolean(pact) || slots.some(n => n > 0);
	const {itemSpells, missing} = spellsOfItems(facts, boxes, numbersOf);
	return {
		spellcasting: {
			classes: boxes,
			slots,
			pact,
			// The pool of the variant "spell points". `slots` stays, because it has the levels that the caster reaches.
			...(points ? {points} : {}),
			other: otherSpells(grants, boxes, hasSlots, numbersOf),
			itemSpells,
		},
		pools,
		grants,
		missing,
	};
}

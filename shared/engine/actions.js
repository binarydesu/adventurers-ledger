// What a character can do with an action, a bonus action or a reaction: because of a feature, a feat, a trait or an
// item, with a spell, and what everybody can do. The data has a field for this only for spells and for the standard
// actions. For the rest, the rule text is read. The list is a help, not a ruling: the player can hide a row and add
// one by hand. The data is untrusted, so the walk and the length of every pattern test have limits.
import {stripTags, lc} from "../util.js";
import {timeKey} from "./attack-time.js";
import {handbookOf} from "./core-books.js";
import {countersNamed} from "./counters.js";
import {allTexts, lowerWords, MAX_DEPTH, NOT_ABOUT_FEATURE, PLAIN_PART} from "./feature-text.js";
import {spellRolls} from "./casting.js";
import {castingTimes, spellBoxes} from "./spell-list.js";
import {ruleFor} from "./rule-differences.js";

/** "other" is for the rows that a player adds, such as Action Surge. The text never gives it. */
export const ACTION_TYPES = ["action", "bonus", "reaction", "other"];

const MAX_PARTS = 60;
const MAX_TEXT = 8000;
/** How much text in front of a phrase decides whether it counts. */
const LOOK_BACK = 160;

const GRANTS = [
	["action", [
		/\bas an? (?:an )?action\b/g,
		/\bas a (?:magic|utilize|study|search|influence) action\b/g,
		/\b(?:use|spend|expend|take) (?:an|your) action (?:while [^.,]{3,40} )?(?:to|and|expend)\b/g,
		/\b(?:use|take) (?:a|the) (?:magic|utilize) action\b/g,
		/\busing (?:an|your) action\b/g,
		/\bas your action\b/g,
		// "This requires your action", but not "a task that normally requires your action"
		/(?<!\b(?:longer|normally|neither|that|which) )\brequires (?:your|you to (?:use|take) (?:an|your)) action\b/g,
		// "If you take a Magic action to throw the figurine, it becomes", "When you wind its crank as a Magic action, a tune plays"
		/\bif you (?:take|use) a magic action to\b/g,
		/\bwhen you [a-z]+ (?:its|the) [a-z]+ as a (?:magic )?action, (?!you\b)/g,
		// "When you eat this sweet as a Magic action, you have", "When you blow this horn as an action, choose"
		/\bwhen you (?:eat|drink|blow|consume) (?:this|the) [a-z ]{2,40} as an? (?:magic )?action, /g,
		/\b(?:use|take) an action or a bonus action (?:to|and)\b/g,
		// "While holding the object, a creature can take a Magic action": the owner of the feature can do it too
		/\bwhile holding (?:the|this|that) (?:object|item)[^.,]{0,40}, a creature can (?:take|use) (?:an|a|its) (?:magic )?action\b/g,
	]],
	["bonus", [
		/\bas (?:a |your )?bonus action\b/g,
		// "when you use the bonus action granted by your Rage"
		/\b(?:use|with|using) the bonus action granted by\b/g,
		/\b(?:use|take) an action or a bonus action\b/g,
		// "A creature that holds the banner can use a bonus action"
		/\ba creature (?:that|who) (?:holds|wears|carries) the [^,.]{3,40} can (?:use|take) a bonus action\b/g,
		// "until you or another creature takes a bonus action to end it"
		/\byou or another creature (?:takes?|uses?|can take|can use) a bonus action\b/g,
		/\b(?:use|spend|expend|take) (?:a|your) bonus action\b/g,
		/\b(?:with|using) (?:a|your) bonus action\b/g,
	]],
	["reaction", [
		/\bas (?:a |your )?reaction\b/g,
		// "You get a special reaction that you can take once on every turn"
		/\b(?:get|gain|have) a special reaction that you can (?:take|use)\b/g,
		/\b(?:use|spend|expend|take) (?:a|your) reaction\b/g,
		/\b(?:with|using) (?:a|your|this) reaction\b/g,
		/\byou can make an opportunity attack\b/g,
		/\bprovokes? (?:an )?opportunity attacks? from you\b/g,
	]],
];

/** A phrase does not count where the words in front of it say that it gives no use of its own. */
const NOT_A_GRANT = [
	// "When you take a bonus action to rage, you can also …" and "Whenever you activate it with a bonus action, …" change
	// an action that something else gives. The phrase stands in the "when you" clause itself, so no comma comes first.
	// "When you activate it and as a bonus action on your later turns, …" does give a use, so "and" ends the clause.
	// "When you are hit you can use your reaction" lacks a comma: "you can" ends the clause too.
	/\b(?:when|whenever|if|after|each time) you (?:(?!\b(?:and|or|you can|you may)\b)[^,.:;])*$/,
	// "You can't take a reaction", "without using an action".
	/(?:\bcan't|\bcannot|\bcan not|\bunable to|\bnot|\bwithout|\bnever|\binstead of)(?: (?:take|use|spend|expend))? $/,
	// "The target can use an action to …": somebody else acts.
	/\b(?:a|an|another|the|that|this|each|any) (?:other |affected |chosen |willing )?(?:creature|target|ally)\b(?!')(?:(?!\byou\b)[^,.:;])*\b(?:can|may|must) (?:then |also |immediately )?$/,
];

// "When you take the Attack action, you can replace one of your attacks with …": something takes the place of an attack,
// or costs a use, a point or a die as part of the action.
const ATTACK_ACTION = "\\b(?:when|whenever|if|once per turn when) you (?:take|use) the attack action\\b[^.:;]*?,? you (?:can|may) (?:also )?";
/** "one of your attacks", "any number of the attacks", "an attack" */
const HOW_MANY = "(?:one|an|a single|any(?: number)?)(?: or (?:all|more))?(?: of)?";
const ONE_ATTACK = `${HOW_MANY}(?: (?:your|the|those|these|its))?(?: own)?(?: (?:weapon|melee|ranged))? attacks?\\b(?! rolls?)`;
const REPLACES = [
	// "When you take the Attack action, you can expend one use"
	new RegExp(`${ATTACK_ACTION}(?:expend|spend)\\b(?! (?:all |half |some )?(?:of )?your movement)`),
	// "When you take the Attack action, you can replace one of your attacks"
	new RegExp(`${ATTACK_ACTION}(?:replace|forgo|forego) ${ONE_ATTACK}`),
	// "Once on your turn, you can forgo one attack"
	new RegExp(`\\b(?:you can|you may|your turn,) (?:replace|forgo|forego) ${ONE_ATTACK}`),
	// "in place of one of your attacks"
	new RegExp(`\\bin place of ${ONE_ATTACK}`),
	/\battack option (?:that )?you can use (?:with|as part of) the attack action\b/,
];
/** Not a row of its own: a spell has its row, another type of action has its group, and "if you replace" is a condition. */
const NO_REPLACE = [
	/\b(?:cast|casts|casting|cantrips?|spells?)\b(?! save)/,
	/\b(?:as|use|take|spend|and|using) (?:a |your )?bonus action\b/,
	/\b(?:as a|use your|take a|spend your) reaction\b/,
	/\b(?:when|whenever|if) you (?:replace|forgo|forego)\b/,
	/\b(?:it|they) (?:can|may) (?:replace|forgo|forego)\b/,
];
const replacesAttack = sentence => REPLACES.some(rx => rx.test(sentence)) && !NO_REPLACE.some(rx => rx.test(sentence));

/** Blocks whose text describes something else, and the options of a list. */
const SKIPPED = new Set([...NOT_ABOUT_FEATURE, "refOptionalfeature"]);
const REFS = new Set(["refClassFeature", "refSubclassFeature"]);

const partName = name => stripTags(String(name)).replace(/\s*[.:]\s*$/, "").trim();

/** The types that one paragraph gives. */
export function typesOfText (text) {
	const plain = lowerWords(stripTags(text).slice(0, MAX_TEXT));
	const counts = match => {
		const before = plain.slice(Math.max(0, match.index - LOOK_BACK), match.index);
		return !NOT_A_GRANT.some(rx => rx.test(before));
	};
	const isInAttackAction = plain.includes("attack") && plain.split(/(?<=[.!?]) /).some(replacesAttack);
	const isGranted = ([type, patterns]) => (type === "action" && isInAttackAction) || patterns.some(rx => [...plain.matchAll(rx)].some(counts));
	return GRANTS.filter(isGranted).map(([type]) => type);
}

/** The identity of a feature on a sheet. Two classes can have a feature with the same name, such as Channel Divinity. */
export const featureId = f => `${lc(f.name)}|${lc(f.source)}|${lc(f.classKey)}`;

/**
 * The parts of a feature: its own paragraphs, and every named block inside it, such as "Flurry of Blows". A paragraph
 * belongs to the closest named block. `expand` gives the feature behind a reference, or null.
 */
function partsOf (feature, expand) {
	const parts = [{name: null, entries: feature.entries, texts: []}];
	const open = (name, entries) => {
		const part = {name: partName(name), entries: Array.isArray(entries) ? entries : [entries], texts: []};
		parts.push(part);
		return part;
	};
	const walk = (node, part, depth) => {
		if (node == null || depth > MAX_DEPTH) return;
		if (typeof node === "string") return void part.texts.push(node);
		if (Array.isArray(node)) return node.forEach(child => walk(child, part, depth));
		if (typeof node !== "object" || SKIPPED.has(node.type) || parts.length >= MAX_PARTS) return;
		if (REFS.has(node.type)) {
			const found = expand?.(node, feature);
			if (found?.name) walk(found.entries, open(found.name, found.entries || []), depth + 1);
			return;
		}
		// The chosen option of a "choose one" block is a feature of its own, so its reference is not followed here.
		if (node.type === "options") return walk((node.entries || []).filter(e => !REFS.has(e?.type)), part, depth + 1);
		const inner = node.entries ?? node.items ?? node.entry;
		walk(inner, node.name && inner != null && node.type !== "list" ? open(node.name, inner) : part, depth + 1);
	};
	walk(feature.entries, parts[0], 0);
	return parts;
}

/** A row of a feature, or of an item. An item can have a name of its own, which the row shows. */
function rowOf (feature, {id, type, named = null, entries, manual}) {
	return {
		id,
		featureId: featureId(feature),
		type,
		name: named || feature.label || feature.name,
		from: named ? feature.name : null,
		source: feature.source,
		origin: feature.origin || null,
		entries,
		manual,
		...(feature.chargeIds ? {chargeIds: feature.chargeIds} : {}),
		...(feature.itemId ? {itemId: feature.itemId} : {}),
	};
}

/**
 * The name of a part that its rows show, or null. The named blocks of an item belong to the item: nobody looks for the
 * "Spells" of a staff.
 */
function shownPart ({name}, feature) {
	const isOwn = name && !feature.whole && lc(name) !== lc(feature.name) && !PLAIN_PART.test(name);
	return isOwn ? name : null;
}

/** The rows that the texts of the features give, in the order of the features. */
export function featureActions (features, expand = null) {
	const rows = new Map();
	// A nested feature has its rows below the feature that names it, where `expand` finds it. Otherwise it has its own.
	const shown = new Set();
	const once = expand && ((node, feature) => {
		const found = expand(node, feature);
		const id = found && featureId({...found, classKey: feature.classKey});
		if (!found || shown.has(id)) return null;
		shown.add(id);
		return found;
	});
	for (const feature of features || []) {
		if (!feature?.name) continue;
		const id = featureId(feature);
		if (feature.nested && shown.has(id)) continue;
		shown.add(id);
		let found = false;
		const add = (type, named, entries) => {
			const key = `${id}|${lc(named)}|${type}`;
			found = true;
			if (!rows.has(key)) rows.set(key, rowOf(feature, {id: key, type, named, entries, manual: false}));
		};
		// A block such as the "Duration" of Rage says nothing on its own: its rows take the name of the feature.
		for (const part of partsOf(feature, once)) {
			const types = new Set(part.texts.flatMap(typesOfText));
			const named = shownPart(part, feature);
			for (const type of types) add(type, named, named ? part.entries : feature.entries);
		}
		// A rule of the book that the text of the entry does not repeat.
		if (!found && feature.otherwise) add(feature.otherwise, null, feature.entries);
	}
	return [...rows.values()];
}

// -------------------------------------------------------------------------------------------------
// Items

/**
 * The items whose texts count: the ones in use, and every potion, which is never "equipped". The Dungeon Master's
 * Guide of each ruleset says what drinking a potion costs, and most potions do not repeat it. An oil can take longer.
 * Equal items share a row, so each of them has the charges of all of them. Only a healing potion has an `itemId`: its row
 * has the button "Use".
 */
export function actionItems (inventory, ruleset = "2024") {
	const items = (inventory || []).filter(it => it.qty > 0 && (it.active || it.type === "P")).map(it => {
		const name = it.dataName || it.name;
		const isDrink = it.type === "P" && !/^oil\b/i.test(name);
		return {
			name,
			label: it.name,
			source: it.source,
			classKey: "item",
			whole: true,
			entries: it.entries || [],
			origin: {type: "item", name: it.name},
			...(it.counterIds?.length ? {chargeIds: it.counterIds} : {}),
			...(it.healing ? {itemId: it.id} : {}),
			...(isDrink ? {otherwise: ruleFor(ruleset, "drinkCosts")} : {}),
		};
	});
	const charges = new Map();
	for (const it of items) charges.set(featureId(it), [...(charges.get(featureId(it)) || []), ...(it.chargeIds || [])]);
	return items.map(it => (it.chargeIds ? {...it, chargeIds: charges.get(featureId(it))} : it));
}

// -------------------------------------------------------------------------------------------------
// Spells

const TURN = new Set(["action", "bonus", "reaction"]);

/** A spell as a row. `listRow` is its row on the Spells tab, in the box of the class `classKey`, or null for no class. */
function spellRow (spell, listRow, {id, type, classKey, className}) {
	const {from} = listRow;
	const condition = spell.time.find(t => t?.unit === type)?.condition;
	return {
		id,
		featureId: `spell:${listRow.key}`,
		type,
		name: spell.name,
		from: null,
		source: spell.source,
		origin: {type: "spell", name: (from ? from.name : className) || "", fromType: from?.type || null},
		entries: spell.entries || [],
		manual: false,
		small: !spellValues(spell, listRow).row,
		spell: {key: listRow.key, level: spell.level, row: listRow, classKey, when: condition ? stripTags(String(condition)).slice(0, 200) : null},
	};
}

/**
 * The spells of the Spells tab that cost an action, a bonus action or a reaction: cantrips first, then by level and
 * by name. `result` needs the spellcasting of the sheet and the pools. `small` is true for a spell without a value to
 * show: it stands below "More spells" until the player puts it into the main list.
 */
export function spellActions (result, idx) {
	const {boxes, other} = spellBoxes(result, idx);
	const rows = new Map();
	const add = (listRow, type, block) => {
		const [classKey, className] = [block?.classKey || null, block?.className];
		let id = `spell:${listRow.key}|${lc(listRow.from?.type)}|${lc(listRow.from?.name)}|${type}`;
		// Another box has other numbers or free uses for the same spell. The first row keeps its id, because a character
		// stores the ids of its hidden rows.
		if (rows.has(id) && rows.get(id).spell.classKey !== classKey) id += `|${classKey || "other"}`;
		if (!rows.has(id)) rows.set(id, spellRow(idx.spells.get(listRow.key), listRow, {id, type, classKey, className}));
	};
	for (const {block, groups} of [...boxes, ...(other ? [{block: null, groups: other.groups}] : [])]) {
		for (const listRow of groups.flatMap(g => g.rows)) {
			// A wizard casts an unprepared book spell only as a ritual, which takes ten minutes more.
			if (listRow.from?.type === "spellbook") continue;
			for (const {type} of castingTimes(idx.spells.get(listRow.key))) if (TURN.has(type)) add(listRow, type, block);
		}
	}
	return [...rows.values()].sort((a, b) => a.spell.level - b.spell.level || a.name.localeCompare(b.name));
}

const SHORT_ABILITY = new Map([
	["strength", "str"], ["dexterity", "dex"], ["constitution", "con"], ["intelligence", "int"], ["wisdom", "wis"], ["charisma", "cha"],
]);
const texts = list => (Array.isArray(list) ? list : []).filter(x => typeof x === "string").map(lc);

/**
 * The values of a spell row: the spell attack, the save, and the dice for damage and healing at the lowest level of the
 * spell. `kinds` says what the spell does where its text has no dice, such as "cold" or "heal". `cast`: a roll needs
 * the dialog "Cast" first, because the spell has a cost. `row` tells whether there is a value to show at all.
 */
export function spellValues (spell, listRow, {characterLevel = 1, mod = {}, hitDice = null} = {}) {
	const attack = Boolean(spell.spellAttack?.length) && listRow.attack != null ? listRow.attackDice ?? listRow.attack : null;
	const abilities = [...new Set(texts(spell.savingThrow).map(a => SHORT_ABILITY.get(a)).filter(Boolean))];
	const types = texts(spell.damageInflict);
	const abilityMod = listRow.ability ? mod[listRow.ability] : null;
	const onlyType = types.length === 1 ? types[0] : null;
	const rolls = spellRolls(spell, {slotLevel: listRow.castLevel || spell.level, characterLevel, abilityMod, hitDice}).rolls
		.filter(r => r.kind !== "other")
		.map(r => (onlyType && r.kind === "damage" && !r.type ? {...r, type: onlyType} : r));
	const kinds = rolls.length ? [] : [...types, ...(spell.miscTags?.includes?.("HL") ? ["heal"] : [])];
	return {
		attack,
		save: abilities.length ? {abilities, dc: listRow.dc ?? null} : null,
		rolls,
		kinds,
		cast: Boolean(spell.level || listRow.charges?.length),
		row: attack != null || abilities.length > 0 || rolls.length > 0 || kinds.length > 0,
	};
}

// -------------------------------------------------------------------------------------------------
// Weapons

/** An attack as a row of the action list. The player puts it below "More weapons" like any other row. */
const attackRow = attack => ({id: `attack:${attack.id}`, type: attack.action || "action", name: attack.name, attack});

/** With the mastery property Nick, the attack with the second light weapon belongs to the Attack action. */
export const hasNick = attack => (attack.mastery || []).some(name => lc(name) === "nick");

/** The attack with a second light weapon takes a bonus action, so it has a row there. Null when the weapon has no such attack. */
function secondWeapon (attack) {
	if (!attack.offhand || hasNick(attack)) return null;
	const {id, offhand: damage} = attack;
	return {...attack, id: `offhand:${id}`, damage, versatile: null, thrownDamage: null, offhand: null, isOffhand: true, action: "bonus"};
}

/**
 * The attacks of a sheet as rows: {rows, more}. `more` has those that the player took out of the main list. An attack
 * that the row of its feature shows (`inRow`) has no second one.
 */
export function attackRows (attacks, own) {
	const hidden = new Set(own?.hidden || []);
	const shown = (attacks || []).filter(attack => !attack.inRow);
	const all = [...shown, ...shown.map(secondWeapon).filter(Boolean)].map(attackRow);
	return {rows: all.filter(row => !hidden.has(row.id)), more: all.filter(row => hidden.has(row.id))};
}

/**
 * The rows of the attacks: `always` without those that exist only for a time, and `timed` with these: {when, rows}, or
 * null. `when` is the time that all of them share. It is null when they have different times.
 */
export function splitTimed (rows) {
	const always = rows.filter(row => !row.attack.when);
	const timed = rows.filter(row => row.attack.when);
	if (!timed.length) return {always, timed: null};
	const isOneTime = new Set(timed.map(row => timeKey(row.attack.when))).size === 1;
	return {always, timed: {when: isOneTime ? timed[0].attack.when : null, rows: timed}};
}

// -------------------------------------------------------------------------------------------------
// Standard actions

/** The standard actions that most turns need. The others wait behind a button. */
const COMMON = new Set(["dash", "disengage", "dodge", "help", "hide", "ready", "search"]);
/** Fewer others than this are no reason for a button. */
const FEW = 3;

/**
 * The standard actions of one group: {common, more}. "Attack" and "Magic" say nothing beside a list of the weapons and
 * the spells, and "Two-Weapon Fighting" nothing beside the row of the second weapon.
 */
export function splitStandard (list, {weapons = false, spells = false, secondWeapon: hasSecond = false} = {}) {
	const known = new Set([
		...(weapons ? ["attack"] : []),
		...(spells ? ["magic", "cast a spell"] : []),
		...(hasSecond ? ["two-weapon fighting"] : []),
	]);
	const useful = list.filter(a => !known.has(lc(a.name)));
	const common = useful.filter(a => COMMON.has(lc(a.name)));
	const more = useful.filter(a => !common.includes(a));
	return common.length && more.length >= FEW ? {common, more} : {common: useful, more: []};
}

/** What every character can do, from the core book of the ruleset. */
export function standardActions (actions, ruleset) {
	const book = lc(handbookOf(ruleset));
	const rows = [];
	for (const action of actions || []) {
		if (!action?.name || lc(action.source) !== book) continue;
		const units = new Set((Array.isArray(action.time) ? action.time : []).map(t => lc(t?.unit)));
		const {name, source, entries} = action;
		for (const type of TURN) if (units.has(type)) rows.push({id: `standard:${lc(name)}|${type}`, type, name, source, entries: entries || []});
	}
	return rows.sort((a, b) => a.name.localeCompare(b.name));
}

// -------------------------------------------------------------------------------------------------
// Counters

/** Pools that several features share. A row that spends from one shows its counter. */
const SHARED_POOLS = new Map([
	["focus points", "focus points?"], ["ki points", "ki points?"], ["sorcery points", "sorcery points?"],
	["channel divinity", "channel divinity"], ["wild shape", "wild shape"], ["bardic inspiration", "bardic inspiration"],
	["superiority dice", "superiority (?:die|dice)"], ["psionic energy dice", "psionic energy (?:die|dice)"],
]);
const SPENDS = new Map([...SHARED_POOLS].map(([name, term]) => [name, new RegExp(`\\b(?:expend|spend|use|using|transform)\\b[^.]{0,60}\\b${term}`)]));

/** The uses of a spell outside the spell slots, as castChoices pays them: charges of its item and free uses. */
function spellResources (spell, resources) {
	const {charges = [], freeUses = []} = spell.row;
	return [...new Set([...charges, ...freeUses].map(c => c.id))].filter(id => resources.some(r => r.id === id));
}

/** The ids of the resources of the sheet that a row uses: its own uses, a shared pool, or the charges of its item. */
export function rowResources (row, resources) {
	if (row.spell) return spellResources(row.spell, resources);
	if (row.chargeIds) return row.chargeIds.filter(id => resources.some(r => r.id === id));
	if (row.origin?.type === "item") return [];
	const text = lc(stripTags(allTexts(row.entries).join(" ").slice(0, MAX_TEXT)));
	const pools = [...SPENDS].map(([pool, spends]) => [countersNamed(resources, pool), spends]).filter(([found, spends]) => found.length && spends.test(text));
	const used = new Set([...countersNamed(resources, row.name), ...countersNamed(resources, row.from), ...pools.flatMap(([found]) => found)]);
	return resources.filter(r => used.has(r)).map(r => r.id);
}

// -------------------------------------------------------------------------------------------------
// The list of a sheet

/**
 * The action list of a sheet: the rows of the texts of features and items, the rows that the player added and the
 * spells. `rows` is the main list. `more` has the rows that stand as small buttons below it: those that the player took
 * out, and the small spells. `sources` are the features and the items.
 */
export function actionList (sources, own, expand = null, spells = []) {
	const byKey = new Map(featureActions(sources, expand).map(row => [row.id, row]));
	const bySource = new Map();
	for (const source of sources || []) if (source?.name && !bySource.has(featureId(source))) bySource.set(featureId(source), source);
	for (const {feature: id, type} of own?.added || []) {
		const source = bySource.get(id);
		const key = `${id}||${type}`;
		if (!source || byKey.has(key)) continue;
		byKey.set(key, rowOf(source, {id: key, type, entries: source.entries, manual: true}));
	}
	const [hidden, shown] = [new Set(own?.hidden || []), new Set(own?.shown || [])];
	const all = [...byKey.values(), ...spells];
	const inMain = row => (row.small ? shown.has(row.id) : !hidden.has(row.id));
	const rows = all.filter(inMain);
	// A row that the player moved to another group is only there.
	const moved = new Set(rows.filter(row => row.manual).map(row => row.featureId));
	return {rows, more: all.filter(row => !inMain(row) && !(isWhole(row) && moved.has(row.featureId)))};
}

/** Whether a row stands for the whole feature or item, and not for a named part of it. */
const isWhole = row => row.featureId && !row.spell && !row.from;

/** The places of the parts in the dialog "Choose actions". */
const PART_ORDER = {weapons: 0, spells: 1, features: 2, others: 3};

/**
 * Everything that the player can put into the main list or take out of it, for the dialog "Choose actions":
 * [{id, featureId, part, row, name, type, on, types}]. `part` is "weapons", "spells", "features" or "others". The last
 * one has the features and items that give no action by their text, and their `row` is null. `types` has the groups that
 * the player can choose for the line. It is empty for a line that has a fixed group.
 */
export function actionChoices (sheet, sources, own) {
	const lines = [];
	const add = (part, row, on, types = []) => {
		lines.push({id: row.id, featureId: row.featureId, part, row, name: row.name, type: row.type, on, types});
	};
	const weapons = attackRows(sheet.attacks, own);
	for (const row of weapons.rows) add("weapons", row, true);
	for (const row of weapons.more) add("weapons", row, false);

	const all = [...sheet.actions.rows, ...sheet.actions.more];
	const groups = new Map(); // feature id -> the groups of its rows
	for (const row of all) groups.set(row.featureId, [...(groups.get(row.featureId) || []), ...(isWhole(row) ? [row.type] : [])]);
	const inMain = new Set(sheet.actions.rows);
	for (const row of all) {
		const isFree = type => type === row.type || !groups.get(row.featureId).includes(type);
		if (row.spell) add("spells", row, inMain.has(row));
		else add("features", row, inMain.has(row), isWhole(row) ? ACTION_TYPES.filter(isFree) : []);
	}

	const seen = new Set(groups.keys());
	for (const source of sources || []) {
		const id = source?.name ? featureId(source) : null;
		if (!id || seen.has(id)) continue;
		// An item without a text and without charges, such as a plain dagger, has nothing to do on a turn. As a weapon it is
		// an attack.
		if (source.origin?.type === "item" && !source.entries?.length && !source.chargeIds) continue;
		seen.add(id);
		const [name, origin] = [source.label || source.name, source.origin || null];
		lines.push({id, featureId: id, part: "others", row: null, name, origin, type: "action", on: false, types: [...ACTION_TYPES]});
	}
	const spellLevel = line => (line.part === "spells" ? line.row.spell.level : 0);
	return lines.sort((a, b) => PART_ORDER[a.part] - PART_ORDER[b.part] || spellLevel(a) - spellLevel(b) || a.name.localeCompare(b.name));
}

/** The character with a line of `actionChoices` in the main list, in the group `type`, or out of it (`type` null). */
export function setAction (char, line, type) {
	if (!type) return line.row ? hideAction(char, line.row) : char;
	if (line.row && !line.row.manual && type === line.row.type) return showAction(char, line.row);
	// The line leaves its group. A row from the text is hidden, and it comes back with its own group.
	const without = line.row && (line.on || !line.row.manual) ? hideAction(char, line.row) : char;
	const key = `${line.featureId}||${type}`;
	return without.actionList?.hidden.includes(key) ? showAction(without, {id: key}) : addAction(without, line.featureId, type);
}

/** The character with its own action rows changed. A character without a change has no field for them. */
function withOwn (char, change) {
	const {shown, weapons, ...own} = change({hidden: [], added: [], shown: [], weapons: {}, ...char.actionList});
	const out = {...char};
	const hasPicks = Object.keys(weapons).length > 0;
	if (own.hidden.length || own.added.length || shown.length || hasPicks) {
		out.actionList = {...own, ...(shown.length ? {shown} : {}), ...(hasPicks ? {weapons} : {})};
	} else {
		delete out.actionList;
	}
	return out;
}

export const hideAction = (char, row) => withOwn(char, own => {
	// A row that the player added, and a small spell, only go back to where they were.
	if (row.manual) return {...own, added: own.added.filter(a => `${a.feature}||${a.type}` !== row.id)};
	if (row.small) return {...own, shown: own.shown.filter(id => id !== row.id)};
	return {...own, hidden: [...new Set([...own.hidden, row.id])]};
});

export const showAction = (char, row) => withOwn(char, own => (row.small
	? {...own, shown: [...new Set([...own.shown, row.id])]}
	: {...own, hidden: own.hidden.filter(id => id !== row.id)}));

/** The character with the weapon that a row such as "Riposte" attacks with. `attackId` is null for the first one. */
export const pickWeapon = (char, row, attackId) => withOwn(char, own => {
	const {[row.id]: _old, ...others} = own.weapons;
	return {...own, weapons: attackId ? {...others, [row.id]: attackId} : others};
});

export const addAction = (char, id, type) => withOwn(char, own => ({
	...own,
	// Adding a row that the player hid before shows it again.
	hidden: own.hidden.filter(key => key !== `${id}||${type}`),
	added: [...own.added.filter(a => a.feature !== id || a.type !== type), {feature: id, type}],
}));

/** How many attacks the Attack action has, as a text. Some features add attacks only for the weapon of a pact. */
export const attackCount = ({attacksPerAction, attacksWithPact}, t) => (attacksWithPact
	? t("sheet.attacksWithPact", {n: attacksPerAction, pact: attacksWithPact})
	: t("sheet.attacksPerAction", {n: attacksPerAction}));

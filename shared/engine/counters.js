// The counters of a character: what the sheet shows under "Resources". A counter has an id, a maximum and a
// recharge: "short", "short1" (one use on a short rest, all on a long rest), "long", "day" or "none". The play state
// stores the spent uses under the id, so the form of an id must not change (docs/adr/0003-ids-of-counters.md).
// This module gets plain values and never changes them. The data and the character are untrusted.
import {slug, stripTags} from "../util.js";
import {parseDice} from "../dice.js";
import {FEATURE_RESOURCES, RESOURCE_COLUMNS, SHARED_BY_CLASSES, matchesRule} from "./curated.js";
import {itemLabel} from "./items.js";
import {textUses} from "./text-uses.js";

const lc = s => String(s ?? "").toLowerCase();

// -------------------------------------------------------------------------------------------------
// What a counter belongs to

const ITEM = "item:";
const OWN = "custom:";

/** The id of the charges of an inventory entry. The spent ones stay with the item when it moves into a bag. */
export const chargeId = entryId => `${ITEM}${entryId}`;

/**
 * What the counter with this id belongs to: {type: "item", id} for an inventory entry, {type: "custom", id} for an own
 * counter of the player, or null for a counter of the rules.
 */
export function counterOwner (counterId) {
	if (counterId.startsWith(ITEM)) return {type: "item", id: counterId.slice(ITEM.length)};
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
	const max = item?.charges;
	if (!Number.isInteger(max) || max < 1 || max > 999) return null;
	if (item.reqAttune && !entry?.attuned) return null;
	if (!(Number(entry?.qty ?? 1) > 0)) return null;
	const recharge = RECHARGE.get(item.recharge) || "none";
	return {max, recharge, amount: recharge === "day" ? rechargeAmount(item.rechargeAmount) : null};
}

// -------------------------------------------------------------------------------------------------
// The list

const OWN_RECHARGES = ["short", "long", "short1", "none"];

/** The maximum of an own counter: a whole number from 1 to 999. */
function ownMax (raw) {
	const n = Math.trunc(Number(raw));
	return Number.isFinite(n) ? Math.max(1, Math.min(999, n)) : 1;
}

/**
 * The counters of a character, in the order of the sheet: {id, name, max, recharge, origin}. A counter without a limit
 * has `unlimited` and the maximum 0. Charges can have `amount`, what a new day gives back.
 * `classes` are {key, level, cls, subclass} with the entries of the data, and `features` are {name, origin, cls,
 * classKey, entries}, as `matchesRule` reads them. A class feature without a rule can have its uses in the text of
 * `entries`. `granted` are the spells from features, `inventory` has {entry, item}, and
 * `own` are the counters that the player added.
 */
export function buildCounters ({ruleset, classes = [], features = [], granted = [], inventory = [], own = [], mod, pb, totalLevel}) {
	const out = [];
	const seen = new Set();
	// With an `owner` (a class), a name counts once: a feature adds nothing to a column of the class table.
	const add = (id, name, max, recharge, origin, owner = "") => {
		const nameKey = `${lc(name)}|${owner}`;
		if (!max || seen.has(id) || (owner && seen.has(nameKey))) return;
		seen.add(id);
		if (owner) seen.add(nameKey);
		// Another class can have this counter already. Then the first one keeps its id, and the higher number counts.
		const shared = owner && SHARED_BY_CLASSES[ruleset]?.includes(lc(name)) ? out.find(r => lc(r.name) === lc(name)) : null;
		if (!shared) out.push({id, name, max, recharge, origin});
		else if (!shared.unlimited && max > shared.max) Object.assign(shared, {max, recharge});
	};
	// Class table columns
	for (const {key, level, cls, subclass} of classes) {
		for (const g of [...(cls.classTableGroups || []), ...(subclass?.subclassTableGroups || [])]) {
			(g.colLabels || []).forEach((label, ci) => {
				const name = stripTags(label);
				const def = RESOURCE_COLUMNS[lc(name)];
				if (!def) return;
				const cell = (g.rows || g.rowsSpellProgression || [])[level - 1]?.[ci];
				const text = typeof cell === "string" ? cell : typeof cell?.value === "string" ? cell.value : "";
				const recharge = typeof def.recharge === "object" ? def.recharge[ruleset] : def.recharge;
				const id = `res:${key}:${slug(name)}`;
				const origin = {type: "class", name: cls.name};
				if (/unlimited/i.test(text)) {
					out.push({id, name, max: 0, unlimited: true, recharge, origin});
					seen.add(`${lc(name)}|${key}`);
					return;
				}
				const n = typeof cell === "number" ? cell : typeof cell === "string" ? parseInt(cell, 10) : cell?.value;
				if (!Number.isFinite(n) || n <= 0) return;
				add(id, name, n, recharge, origin, key);
			});
		}
	}
	// "resource" spells cost points of another counter.
	const limited = granted.filter(g => g.kind === "innate" && g.uses?.per && g.uses.per !== "resource");
	// Features
	const levels = new Map(classes.map(c => [c.key, c.level]));
	const texts = textUses(features.filter(n => n.origin === "class" && n.classKey));
	for (const n of features) {
		const rule = FEATURE_RESOURCES.find(r => matchesRule(r, {name: n.name, cls: n.cls, ruleset, origin: n.origin}));
		if (!rule) {
			const text = texts.get(n);
			// "Rages" of the class table is the counter of Rage. A free spell with uses in the data has a counter below.
			if (!text || seen.has(`${lc(n.name)}s|${n.classKey}`) || limited.some(g => g.origin?.classKey === n.classKey && text.spells.has(lc(g.name)))) continue;
			const max = text.count || (text.pb ? pb : Math.max(text.min, mod[text.ability] || 0));
			add(`res:${slug(n.name)}:${n.classKey}`, text.part ? `${n.name}: ${text.part}` : n.name, max, text.recharge, {type: n.origin, name: n.name, ...(text.part ? {part: text.part} : {})}, n.classKey);
			continue;
		}
		const level = n.classKey ? levels.get(n.classKey) || 0 : totalLevel;
		const name = rule.label || rule.feature;
		const recharge = typeof rule.recharge === "function" ? rule.recharge(level) : rule.recharge;
		add(`res:${slug(name)}:${n.classKey || n.origin}`, name, rule.uses(level, {mod, pb, totalLevel}), recharge, {type: n.origin, name: n.name}, n.classKey || "");
	}
	// Free spells with limited uses
	for (const g of limited) {
		add(`res:spell:${slug(g.key)}`, `${g.name}`, g.uses.count || 1, g.uses.per === "rest" ? "short" : "long", {type: g.origin?.type, name: g.origin?.name, spell: g.key});
	}
	// Charges of items. Two items of one name get a number, like two bags.
	const charged = inventory.map(({entry, item}) => ({entry, label: itemLabel(item), charges: itemCharges(entry, item)})).filter(i => i.charges);
	for (const i of charged) {
		const same = charged.filter(x => x.label === i.label);
		const name = same.length > 1 ? `${i.label} (${same.indexOf(i) + 1})` : i.label;
		const {max, recharge, amount} = i.charges;
		out.push({id: chargeId(i.entry.id), name, max, recharge, ...(amount ? {amount} : {}), origin: {type: "item", name: i.label, entryId: i.entry.id}});
	}
	// Own counters of the player
	for (const r of own) {
		if (r && r.id && r.name) add(`${OWN}${r.id}`, String(r.name).slice(0, 60), ownMax(r.max), OWN_RECHARGES.includes(r.recharge) ? r.recharge : "long", {type: "custom"});
	}
	return out;
}

// Foundry VTT import: builds a character document from the JSON of a dnd5e actor.
// The file is untrusted. Every field is read by name, checked for its type and cut to a limit.
// Answers reach the document only through decisions.js (pick and answer). See docs/FOUNDRY.md.

import {ITEM_DESCRIPTION_MAX, ITEM_NAME_MAX, ITEM_NOTE_MAX, cleanWeight} from "../engine/own-items.js";
import {newCharacter, newState, validateCharacter, validateState, ValidationError} from "../character.js";
import {evaluate} from "../engine/evaluate.js";
import {answer, pick} from "../engine/decisions.js";
import {classKey} from "../engine/data-index.js";
import {fitsRuleset, makeSourceFilter} from "../engine/sources.js";
import {newItemId} from "../engine/equipment.js";
import {resolveItem} from "../engine/items.js";
import {readItemRules} from "../engine/item-rules.js";
import {isBag, isContainerItem} from "../engine/bags.js";
import {MAX_XP} from "../leveling.js";
import {ABILITIES} from "../util.js";
import {MORE_ABILITIES} from "../engine/more-abilities.js";
import {FOUNDRY_FLAG, FOUNDRY_FORMAT, FOUNDRY_LIMITS, SKILL_KEYS, LANGUAGE_KEYS, isFoundryActor} from "./export.js";
import {entryCharges, placeCounters} from "./uses.js";

export class FoundryImportError extends Error {
	constructor (code, message) {
		super(message || code);
		this.code = code;
	}
}

const lc = s => String(s ?? "").toLowerCase();
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
/** Read an own property. Inherited names such as `constructor` never count. */
const own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined);
const at = (o, ...path) => path.reduce((cur, k) => own(cur, k), o);
/* eslint-disable-next-line no-control-regex */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g;
const text = (v, max) => (typeof v === "string" ? v.replace(CONTROL, "").slice(0, max) : "");
const bool = v => v === true;
/** A name as a comparison key: "Heavy Crossbow" and "heavy-crossbow" are the same. Empty text gives an empty key. */
const norm = s => lc(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const MAX_UNMATCHED = 200;
/** The state of a character has at most 200 counters. */
const MAX_COUNTERS = 200;

/** A whole number in a range. Numbers and plain numeric strings count. Everything else gives the default. */
function int (v, min, max, dflt) {
	const n = typeof v === "number" ? v : typeof v === "string" && /^\s*-?\d{1,12}(\.\d+)?\s*$/.test(v) ? Number(v) : NaN;
	if (!Number.isFinite(n)) return dflt;
	return Math.max(min, Math.min(max, Math.trunc(n)));
}

const ENTITIES = {"&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&#x27;": "'"};

/** HTML from Foundry to plain text. The app never keeps HTML from a file. */
export function htmlToText (html, max = 20000) {
	let s = text(html, max * 3);
	if (!s) return "";
	s = s.replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, "");
	s = s.replace(/&(?:amp|lt|gt|quot|nbsp|#39|#x27);/g, m => ENTITIES[m]);
	// The exporter writes one paragraph per line. A paragraph end gives a line break, so drop the one at the end.
	return s.replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "").slice(0, max);
}

/** The text of a JSON file as an object. Refuses a big file and bad JSON. */
export function parseFoundryText (src) {
	if (typeof src !== "string" || src.length > FOUNDRY_LIMITS.fileBytes) throw new FoundryImportError("tooLarge", "File too large");
	try {
		return JSON.parse(src);
	} catch {
		throw new FoundryImportError("notJson", "The file is not valid JSON");
	}
}

const NAME_INDEX = new WeakMap();
/** lower case name -> entities, cached per index map. */
function nameIndex (map) {
	let m = NAME_INDEX.get(map);
	if (!m) {
		m = new Map();
		for (const e of map.values()) {
			const k = lc(e.name);
			if (!m.has(k)) m.set(k, []);
			m.get(k).push(e);
		}
		NAME_INDEX.set(map, m);
	}
	return m;
}

/** The best entity of a map for a name. A source hint, the ruleset and the source policy decide among equal names. */
function findByName (map, name, ctx, sourceHint) {
	const list = nameIndex(map).get(lc(name));
	if (!list) return null;
	let best = null;
	let bestScore = -1;
	for (const e of list) {
		if (!ctx.allow(e.source)) continue;
		const score = (sourceHint && lc(e.source) === sourceHint ? 4 : 0) + (fitsRuleset(e, ctx.ruleset) ? 2 : 0) + (e._versionOf ? 0 : 1);
		if (score > bestScore) {
			best = e;
			bestScore = score;
		}
	}
	return best;
}

/** What a Foundry item of one type looks like after the checks. */
function readItems (rawItems) {
	const out = [];
	for (const it of rawItems) {
		if (!isObj(it)) continue;
		const type = text(own(it, "type"), 30);
		const name = text(own(it, "name"), 200).trim();
		if (!type || !name) continue;
		const system = isObj(own(it, "system")) ? it.system : {};
		const flags = at(it, "flags", FOUNDRY_FLAG);
		out.push({id: text(own(it, "_id"), 40), type, name, system, flags: isObj(flags) ? flags : {}, rules: text(at(system, "source", "rules"), 10), book: lc(text(at(system, "source", "book"), 80))});
	}
	return out;
}

const INVENTORY_TYPES = new Set(["weapon", "equipment", "consumable", "tool", "loot", "container", "backpack"]);

const CONTAINER_TYPES = new Set(["container", "backpack"]);

/**
 * Containers of Foundry become bags, and `system.container` puts an entry into one. Foundry allows a
 * container in a container. This app has one level, so a bag stays outside and keeps its own contents.
 */
function linkBags (inventory, sources, idx) {
	const bags = new Map(); // Foundry item id -> inventory id
	const out = inventory.map((entry, i) => {
		const item = resolveItem(idx, entry);
		const marked = CONTAINER_TYPES.has(sources[i].type) && !isContainerItem(item);
		const next = marked ? {...entry, bag: true} : entry;
		if (sources[i].id && isBag(next, item)) bags.set(sources[i].id, entry.id);
		return next;
	});
	const bagIds = new Set(bags.values());
	return out.map((entry, i) => {
		const parent = bags.get(text(own(sources[i].system, "container"), 40));
		return parent && !bagIds.has(entry.id) ? {...entry, container: parent} : entry;
	});
}

/** Apply stored Answers in rounds: an Answer can unlock the next Decision. Only decisions.js writes them. */
function applyAnswers (char, idx, entries) {
	let pending = entries;
	for (let round = 0; round < 8 && pending.length; ++round) {
		const ids = new Set(evaluateIds(char, idx));
		const next = [];
		let progress = false;
		for (const entry of pending) {
			if (!ids.has(entry[0])) {
				next.push(entry);
				continue;
			}
			try {
				char = answer(char, idx, entry[0], entry[1]).char;
				progress = true;
			} catch {
				next.push(entry);
			}
		}
		pending = next;
		if (!progress) break;
	}
	return {char, skipped: pending.length};
}

function evaluateIds (char, idx) {
	const res = evaluate(char, idx);
	return [...res.choices, ...res.pools].map(d => d.id);
}

/** Answer open Decisions with names that the actor lists (skills, feats, spells, masteries). */
function fillFromFacts (char, idx, facts) {
	for (let guard = 0; guard < 80; ++guard) {
		const res = evaluate(char, idx);
		let changed = false;
		for (const d of [...res.choices, ...res.pools]) {
			const isPool = Array.isArray(d.options) && Object.hasOwn(d, "limit");
			if (!d.missing || !Array.isArray(d.options) || !d.options.length) continue;
			if (!isPool && d.type !== "pick" && d.type !== "entity") continue;
			const set = d.kind === "expertise" ? facts.expertise : d.kind === "mastery" && facts.mastery.size ? facts.mastery : d.id.endsWith(":prepared") ? facts.prepared : facts.names;
			const have = new Set((Array.isArray(d.value) ? d.value : d.value != null ? [d.value] : []).map(String));
			// A feat that a pick already grants cannot fill another Decision. A skill, tool or language that
			// the character does not have yet comes first.
			const granted = new Set(res.features.filter(f => f.feat).map(f => norm(f.name)));
			const held = o => Boolean(d.known?.some(k => k.value === o.value)) || (Object.hasOwn(res.sheet.skills, o.value) && res.sheet.skills[o.value].prof > 0);
			const matches = d.options
				.filter(o => !have.has(String(o.value)) && !d.given?.includes(o.value) && (set.has(norm(o.label)) || set.has(norm(String(o.value).split(":").pop()))) && !(o.entity?.kind === "feat" && granted.has(norm(o.label))))
				.sort((a, b) => Number(held(a)) - Number(held(b)))
				.map(o => o.value);
			const room = d.type === "entity" ? 1 : Math.max(0, (isPool ? d.limit : d.count ?? 1) - have.size);
			const take = matches.slice(0, room);
			if (!take.length) continue;
			try {
				const next = d.type === "entity" ? take[0] : [...(Array.isArray(d.value) ? d.value : []), ...take];
				char = answer(char, idx, d.id, next).char;
				changed = true;
				break;
			} catch {
				continue;
			}
		}
		if (!changed) break;
	}
	return char;
}

/** The flag of this app, checked by the same rules as a stored character. Null when it is missing or bad. */
function readHint (flag, name, notes) {
	if (!isObj(flag) || flag.format !== FOUNDRY_FORMAT) return null;
	try {
		return validateCharacter({
			...newCharacter({name}), ruleset: flag.ruleset, abilities: flag.abilities, species: {key: flag.species}, background: {key: flag.background, customName: flag.backgroundCustomName},
			levels: flag.levels, subclasses: flag.subclasses, choices: flag.choices, pools: flag.pools, copiedSpells: flag.copiedSpells, customModifiers: flag.customModifiers, customDefenses: flag.customDefenses, effects: flag.effects, customResources: flag.customResources,
			state: {scoreChange: flag.scoreChange, modes: flag.modes, activeEffects: flag.activeEffects},
		});
	} catch (e) {
		if (!(e instanceof ValidationError)) throw e;
		notes.add("flagIgnored");
		return null;
	}
}

/**
 * Build a character from a Foundry dnd5e actor.
 * @param {unknown} raw  The parsed JSON. It is untrusted.
 * @param {object} idx  The data index. Names are matched against it.
 * @param {{sourcePolicy?: object}} [opts]
 * @returns {{char: object, result: object, report: {ruleset: string, flag: boolean, unmatched: {kind: string, name: string}[], notes: string[], pending: number}}}
 * @throws {FoundryImportError} when the file is no character actor or is too big.
 */
export function importFoundryActor (raw, idx, opts = {}) {
	if (!isFoundryActor(raw) || raw.type !== "character") throw new FoundryImportError("notActor", "The file is not a Foundry character actor");
	if (raw.items.length > FOUNDRY_LIMITS.items) throw new FoundryImportError("tooManyItems", `The actor has more than ${FOUNDRY_LIMITS.items} items`);
	const system = raw.system;
	const notes = new Set();
	const unmatched = [];
	const miss = (kind, name) => {
		if (unmatched.length < MAX_UNMATCHED) unmatched.push({kind, name: text(name, 80)});
	};
	const name = text(own(raw, "name"), 80).trim() || "Imported character";
	const items = readItems(raw.items);
	const hint = readHint(at(raw, "flags", FOUNDRY_FLAG), name, notes);

	// The ruleset: the flag, else the most common "rules" value of the species, background and class items.
	const votes = {2014: 0, 2024: 0};
	for (const it of items) if (["class", "race", "background"].includes(it.type) && Object.hasOwn(votes, it.rules)) ++votes[it.rules];
	const ruleset = hint ? hint.ruleset : votes[2014] > votes[2024] ? "2014" : "2024";
	const sourcePolicy = opts.sourcePolicy || {mode: "all", list: []};
	const ctx = {ruleset, allow: makeSourceFilter(sourcePolicy)};
	let char = newCharacter({name, ruleset, sourcePolicy});

	// Ability scores. Foundry keeps the final scores, so a file without the flag gives base scores that are too high.
	if (hint) char.abilities = hint.abilities;
	else {
		const base = {};
		for (const ab of ABILITIES) base[ab] = int(at(system, "abilities", ab, "value"), 1, 30, 10);
		char.abilities = {method: "manual", base};
		// Only a Foundry world with these optional abilities has them.
		const more = MORE_ABILITIES.map(ab => [ab, int(at(system, "abilities", ab, "value"), 1, 30, null)]).filter(([, v]) => v !== null);
		if (more.length) char.abilities.more = Object.fromEntries(more);
		notes.add("scoresFinal");
	}

	// Class levels. The first level class comes first.
	const classItems = items.filter(i => i.type === "class");
	if (hint) {
		const levels = hint.levels.filter(l => l.class && idx.classes.has(l.class));
		if (levels.length !== hint.levels.length) for (const l of hint.levels) if (!l.class || !idx.classes.has(l.class)) miss("class", l.class || "?");
		char.levels = levels;
	} else {
		const original = text(at(system, "details", "originalClass"), 40);
		const ordered = [...classItems.filter(i => i.id && i.id === original), ...classItems.filter(i => !(i.id && i.id === original))];
		const levels = [];
		for (const it of ordered) {
			const cls = findByName(idx.classes, it.name, ctx, it.book);
			if (!cls) {
				miss("class", it.name);
				continue;
			}
			const n = int(own(it.system, "levels"), 1, 20, 1);
			for (let i = 0; i < n && levels.length < 20; ++i) levels.push({class: classKey(cls), hp: null});
		}
		char.levels = levels;
	}

	// Species and background go in through pick, so that the Decisions that follow open.
	const pickEntity = (which, map, key, itemType) => {
		let k = key;
		if (!k) {
			const it = items.find(i => i.type === itemType);
			if (!it) return;
			const ent = findByName(map, it.name, ctx, it.book);
			if (!ent) return miss(which, it.name);
			k = lc(`${ent.name}|${ent.source}`);
		}
		if (!map.has(k)) return miss(which, k);
		char = pick(char, idx, which, k, {sourcePolicy}).char;
	};
	pickEntity("species", idx.races, hint?.species.key ?? null, "race");
	pickEntity("background", idx.backgrounds, hint?.background.key ?? null, "background");
	if (hint?.background.customName) char.background.customName = hint.background.customName;

	const facts = {names: new Set(), expertise: new Set(), mastery: new Set(), prepared: new Set()};
	for (const it of items) facts.names.add(norm(it.name));
	for (const [sk, key] of Object.entries(SKILL_KEYS)) {
		const v = Number(at(system, "skills", key, "value"));
		if (v >= 1) facts.names.add(norm(sk));
		if (v >= 2) facts.expertise.add(norm(sk));
	}
	const langs = at(system, "traits", "languages", "value");
	if (Array.isArray(langs)) {
		for (const l of langs.slice(0, 100)) {
			const found = Object.entries(LANGUAGE_KEYS).find(([, key]) => key === l);
			if (found) facts.names.add(norm(found[0]));
		}
	}
	const masteries = at(system, "traits", "weaponProf", "mastery", "value");
	if (Array.isArray(masteries)) for (const m of masteries.slice(0, 50)) if (typeof m === "string") facts.mastery.add(norm(m));
	const matchedFeats = [];
	for (const it of items) {
		if (it.type === "spell") {
			const sp = findByName(idx.spells, it.name, ctx, it.book);
			if (!sp) miss("spell", it.name);
			else if (int(own(it.system, "prepared"), 0, 2, 0) >= 1 || own(it.system, "prepared") === true) facts.prepared.add(norm(it.name));
		} else if (it.type === "feat") {
			const sub = at(it.system, "type", "value");
			if (typeof sub === "string" && sub && sub !== "feat") continue;
			const feat = findByName(idx.feats, it.name, ctx, it.book);
			if (!feat) miss("feat", it.name);
			else matchedFeats.push(feat);
		} else if (it.type === "subclass") {
			let found = false;
			for (const sc of idx.subclasses.values()) {
				if (lc(sc.name) === lc(it.name) || lc(sc.shortName) === lc(it.name)) {
					found = true;
					break;
				}
			}
			if (!found) miss("subclass", it.name);
		}
	}

	// Answers. With the flag of this app they come from it. Without it, names that the actor lists answer the Decisions.
	if (hint) {
		const entries = [
			...Object.entries(hint.subclasses).map(([ck, sk]) => [`subclass:${ck}`, sk]),
			...Object.entries(hint.choices),
			...Object.entries(hint.pools),
		];
		const applied = applyAnswers(char, idx, entries);
		char = applied.char;
		if (applied.skipped) notes.add("answersSkipped");
	} else {
		char = fillFromFacts(char, idx, facts);
	}

	// Inventory
	const inventory = [];
	const sources = []; // The Foundry item of each inventory entry, in the same order.
	for (const it of items) {
		if (!INVENTORY_TYPES.has(it.type)) continue;
		if (inventory.length >= 500) {
			notes.add("inventoryCut");
			break;
		}
		sources.push(it);
		const qty = int(own(it.system, "quantity"), 0, 99999, 1);
		const entry = {id: newItemId(), qty, equipped: bool(own(it.system, "equipped")), attuned: bool(own(it.system, "attuned")) || own(it.system, "attunement") === "attuned", notes: null};
		const f = it.flags;
		// An own name, weight or note of an item of the data, from an export of this app.
		const changes = {
			...(typeof f.name === "string" && f.name.trim() ? {name: f.name.trim().slice(0, ITEM_NAME_MAX)} : {}),
			...(typeof f.weight === "number" && cleanWeight(f.weight) !== null ? {weight: cleanWeight(f.weight)} : {}),
			...(typeof f.notes === "string" ? {notes: f.notes.slice(0, ITEM_NOTE_MAX)} : {}),
		};
		if (!f.custom && typeof f.variant === "string" && typeof f.base === "string" && resolveItem(idx, {variant: f.variant.toLowerCase(), base: f.base.toLowerCase()})) {
			inventory.push({...entry, variant: f.variant.toLowerCase(), base: f.base.toLowerCase(), ...changes});
			continue;
		}
		if (!f.custom && typeof f.ref === "string" && resolveItem(idx, {ref: f.ref.toLowerCase()})) {
			// The spell of a spell scroll. A value that names no spell of the data is left out.
			const spell = typeof f.spell === "string" && idx.spells.has(f.spell.toLowerCase()) ? {spell: f.spell.toLowerCase()} : {};
			inventory.push({...entry, ref: f.ref.toLowerCase(), ...spell, ...changes});
			continue;
		}
		if (!f.custom) {
			const ent = findByName(idx.baseitems, it.name, ctx, it.book) || findByName(idx.items, it.name, ctx, it.book);
			if (ent) {
				inventory.push({...entry, ref: lc(`${ent.name}|${ent.source}`)});
				continue;
			}
			miss("item", it.name);
		}
		const weight = Number(at(it.system, "weight", "value"));
		// An export of this app has the own text apart, because the item also shows the text of its template.
		const description = f.custom && typeof f.description === "string" ? f.description.slice(0, ITEM_DESCRIPTION_MAX) : htmlToText(at(it.system, "description", "value"), ITEM_DESCRIPTION_MAX);
		const rules = f.custom ? readItemRules(f.rules) : null;
		inventory.push({...entry, custom: {name: it.name.slice(0, ITEM_NAME_MAX), description: description || null, weight: Number.isFinite(weight) ? cleanWeight(Math.max(0, Math.min(9999, weight))) : 0, ...(rules ? {rules} : {})}});
	}
	char.inventory = linkBags(inventory, sources, idx);

	// Currency and details
	const currency = {};
	for (const k of ["cp", "sp", "ep", "gp", "pp"]) currency[k] = int(at(system, "currency", k), 0, 1e9, 0);
	char.currency = currency;
	const det = at(system, "details");
	const short = v => text(v, 500).trim() || undefined;
	const details = {
		alignment: short(own(det, "alignment")), age: short(own(det, "age")), height: short(own(det, "height")), weight: short(own(det, "weight")), eyes: short(own(det, "eyes")),
		skin: short(own(det, "skin")), hair: short(own(det, "hair")), faith: short(own(det, "faith")), appearance: htmlToText(own(det, "appearance"), 20000) || undefined,
		personality: short(own(det, "trait")), ideals: short(own(det, "ideal")), bonds: short(own(det, "bond")), flaws: short(own(det, "flaw")),
		backstory: htmlToText(at(det, "biography", "value")) || undefined,
	};
	if (hint) Object.assign(details, {allies: hint.details?.allies, notes: hint.details?.notes, player: hint.details?.player});
	char.details = Object.fromEntries(Object.entries(details).filter(([, v]) => typeof v === "string" && v));
	if (hint) {
		char.customModifiers = hint.customModifiers;
		char.customResources = hint.customResources;
		if (hint.customDefenses) char.customDefenses = hint.customDefenses;
		if (hint.effects) char.effects = hint.effects;
		if (hint.copiedSpells) char.copiedSpells = hint.copiedSpells;
	}
	// The flag keeps these three texts as the app wrote them, with all line breaks.
	if (hint && isObj(at(raw, "flags", FOUNDRY_FLAG, "details"))) {
		const extra = at(raw, "flags", FOUNDRY_FLAG, "details");
		for (const k of ["allies", "notes", "player"]) {
			const v = own(extra, k);
			if (typeof v === "string" && v) char.details[k] = text(v, 20000);
		}
	}

	// Play state. Exhaustion comes first, because it can lower the maximum of the hit points, the Modes, because they give
	// counters, and the active effects, because they can change the maximum of the hit points.
	const state = {...newState(), exhaustion: int(at(system, "attributes", "exhaustion"), 0, 10, 0), ...(hint?.state.modes ? {modes: hint.state.modes} : {}), activeEffects: hint?.state.activeEffects || []};
	let result = evaluate({...char, state}, idx);
	const sheet = result.sheet;
	const hpNow = at(system, "attributes", "hp", "value");
	if (hpNow != null) state.hp.current = int(hpNow, 0, Math.max(0, sheet.hp.max), null);
	state.hp.temp = int(at(system, "attributes", "hp", "temp"), 0, 9999, 0);
	state.deathSaves = {success: int(at(system, "attributes", "death", "success"), 0, 3, 0), fail: int(at(system, "attributes", "death", "failure"), 0, 3, 0)};
	const xp = int(at(system, "details", "xp", "value"), 0, MAX_XP, 0);
	if (xp) state.xp = xp; // Foundry has 0 also for a group that does not count them
	state.inspiration = bool(at(system, "attributes", "inspiration"));
	state.slotsUsed = sheet.spellcasting.slots.slice(0, 9).map((max, i) => {
		const left = at(system, "spells", `spell${i + 1}`, "value");
		return left == null ? 0 : Math.max(0, Math.min(20, max - int(left, 0, 99, max)));
	});
	const pactLeft = at(system, "spells", "pact", "value");
	if (pactLeft != null && sheet.spellcasting.pact?.count) state.pactUsed = Math.max(0, Math.min(10, sheet.spellcasting.pact.count - int(pactLeft, 0, 99, sheet.spellcasting.pact.count)));
	for (const it of classItems) {
		const cls = findByName(idx.classes, it.name, ctx, it.book);
		const spent = int(at(it.system, "hd", "spent"), 0, 40, 0);
		if (!cls || !spent) continue;
		const die = `d${cls.hd?.faces || 8}`;
		state.hitDiceUsed[die] = Math.min(40, (state.hitDiceUsed[die] || 0) + spent);
	}
	// The pool of the variant "spell points", from an export of this app.
	const pool = items.find(i => i.type === "feat" && Array.isArray(i.flags.spellPoints));
	if (pool) state.spellPoints = {used: int(at(pool.system, "uses", "spent"), 0, 9999, 0), high: pool.flags.spellPoints.filter(n => Number.isInteger(n) && n >= 6 && n <= 9)};
	for (const [counter, item] of placeCounters(sheet.resources, items.filter(i => i !== pool)).slice(0, MAX_COUNTERS)) {
		const spent = int(at(item.system, "uses", "spent"), 0, counter.max, 0);
		if (spent) state.resourcesUsed[counter.id] = spent;
	}
	// The charges of an item stay with its entry. `sources` has the Foundry item of each entry.
	let room = MAX_COUNTERS - Object.keys(state.resourcesUsed).length;
	char.inventory.forEach((entry, i) => {
		const charges = entryCharges(entry, resolveItem(idx, entry));
		const spent = charges ? int(at(sources[i].system, "uses", "spent"), 0, charges.max, 0) : 0;
		if (!spent || room <= 0) return;
		state.resourcesUsed[charges.id] = spent;
		--room;
	});
	if (hint?.state.scoreChange) state.scoreChange = hint.state.scoreChange;
	char.state = validateState(state);

	try {
		char = validateCharacter(char);
	} catch (e) {
		if (e instanceof ValidationError) throw new FoundryImportError("invalid", `The actor gives an invalid character: ${e.message}`);
		throw e;
	}
	result = evaluate(char, idx);
	return {char, result, report: {ruleset, flag: Boolean(hint), unmatched, notes: [...notes], pending: result.pending}};
}


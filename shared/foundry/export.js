// Foundry VTT export: builds an actor document for the "dnd5e" game system from a character document.
// Pure functions. No server or client code. Game text comes only from the data index at run time.
// The mapping and its limits are in docs/FOUNDRY.md. The importer is in foundry-import.js.

import {DMG_TYPE_CODES, SKILLS, entKey} from "../util.js";
import {abilitiesOf} from "../engine/more-abilities.js";
import {isMagic} from "../engine/item-rules.js";
import {resolveItem, itemTypeCode, propertyCodes, isArmor, isShield, itemLabel, baseNameOf, ruleNames} from "../engine/items.js";
import {spentUses} from "../engine/counters.js";
import {spentPoints} from "../engine/spell-points.js";
import {chargesField, entryCharges, placeCounters, usesField} from "./uses.js";
import {entriesToHtml, escapeHtml, textToHtml} from "./text.js";
import {PICTURES, classPicture, featurePicture, itemPicture, spellPicture} from "./pictures.js";
import {FIVETOOLS_PAGES, siteLink} from "../tags.js";

/** The Foundry dnd5e release that the field names follow (Foundry v14). The importer also reads 5.x (Foundry v13) files. */
export const FOUNDRY_TARGET = Object.freeze({system: "dnd5e", systemVersion: "6.1.1", foundry: "14"});
/** The module id that holds the flags of this app. Foundry ignores flags of unknown modules. */
export const FOUNDRY_FLAG = "adventurers-ledger";
export const FOUNDRY_FORMAT = 1;

export const SKILL_KEYS = Object.freeze({
	"acrobatics": "acr", "animal handling": "ani", "arcana": "arc", "athletics": "ath", "deception": "dec", "history": "his",
	"insight": "ins", "intimidation": "itm", "investigation": "inv", "medicine": "med", "nature": "nat", "perception": "prc",
	"performance": "prf", "persuasion": "per", "religion": "rel", "sleight of hand": "slt", "stealth": "ste", "survival": "sur",
});

/** Languages with a key in dnd5e. The data uses other names for a few of them. */
export const LANGUAGE_KEYS = Object.freeze({
	"common": "common", "draconic": "draconic", "dwarvish": "dwarvish", "elvish": "elvish", "giant": "giant", "gnomish": "gnomish",
	"goblin": "goblin", "halfling": "halfling", "orc": "orc", "common sign language": "sign", "abyssal": "abyssal", "celestial": "celestial",
	"deep speech": "deep", "druidic": "druidic", "infernal": "infernal", "sylvan": "sylvan", "undercommon": "undercommon", "thieves' cant": "cant",
	"aarakocra": "aarakocra", "gith": "gith", "gnoll": "gnoll",
});

// The keys of these tables come from the data. `__proto__: null` keeps "constructor" and the like out.
const ARMOR_PROF = Object.freeze({__proto__: null, light: "lgt", medium: "med", heavy: "hvy", shield: "shl"});
const WEAPON_PROP = Object.freeze({__proto__: null, A: "amm", AF: "amm", BF: "fir", F: "fin", H: "hvy", L: "lgt", LD: "lod", R: "rch", RLD: "lod", S: "spc", T: "thr", "2H": "two", V: "ver"});
const SCHOOLS = Object.freeze({__proto__: null, A: "abj", C: "con", D: "div", E: "enc", V: "evo", I: "ill", N: "nec", T: "trs"});
const SIZES = Object.freeze({__proto__: null, T: "tiny", S: "sm", M: "med", L: "lg", H: "huge", G: "grg"});
/** The squares that a token of a size takes, as the dnd5e system has them. */
const TOKEN_SQUARES = Object.freeze({tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4});

/**
 * The token of an actor. It names its size: the file has no core version, so Foundry migrates it like old data, and
 * one migration computes the depth from the width and the height. Without them, Foundry 14 refuses the actor.
 */
function prototypeToken (name, size) {
	const squares = TOKEN_SQUARES[size];
	return {name, actorLink: true, disposition: 1, width: squares, height: squares, depth: squares};
}
const DAMAGE_TRAITS = new Set(["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"]);
const CONDITION_TRAITS = new Set(["blinded", "charmed", "deafened", "diseased", "exhaustion", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious"]);
const SENSE_KEYS = new Set(["darkvision", "blindsight", "tremorsense", "truesight"]);
/** The equipment types of the dnd5e system for items with charges. */
const WORN_TYPES = Object.freeze({__proto__: null, WD: "wand", RD: "rod", RG: "ring"});
const CASTER_PROGRESSION = Object.freeze({__proto__: null, "full": "full", "1/2": "half", "1/3": "third", "artificer": "artificer", "pact": "pact"});

export const FOUNDRY_LIMITS = Object.freeze({fileBytes: 8 * 1024 * 1024, items: 800, descriptionChars: 8000, featureChars: 12000, features: 300});

const lc = s => String(s ?? "").toLowerCase();
export const slug = s => lc(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";

/** Deterministic 16 character document ids from a text. Foundry wants [A-Za-z0-9]{16}. */
function makeIds () {
	const used = new Set();
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
	return seed => {
		for (let salt = 0; ; ++salt) {
			let h1 = 0xdeadbeef ^ salt;
			let h2 = 0x41c6ce57 ^ salt;
			const s = String(seed);
			for (let i = 0; i < s.length; ++i) {
				const c = s.charCodeAt(i);
				h1 = Math.imul(h1 ^ c, 2654435761);
				h2 = Math.imul(h2 ^ c, 1597334677);
			}
			let a = (Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)) >>> 0;
			let id = "";
			for (let i = 0; i < 16; ++i) {
				a = (Math.imul(a ^ (a >>> 15), 2246822507) + 0x9e3779b9 + i) >>> 0;
				id += alphabet[a % 62];
			}
			if (!used.has(id)) {
				used.add(id);
				return id;
			}
		}
	};
}

const gp = cp => Math.round((Number(cp) || 0)) / 100;

/**
 * The damage and the magic bonus of an own weapon. Foundry finds a weapon of a book by its name, but nobody has this one.
 * Each part of the extra damage names its type, as Foundry writes it in a formula.
 */
function ownWeapon (item) {
	if (!item.rules) return {};
	const part = dice => {
		const m = /^(\d+)d(\d+)$/.exec(dice || "");
		return m ? {number: Number(m[1]), denomination: Number(m[2])} : null;
	};
	const types = DMG_TYPE_CODES[item.dmgType] ? [DMG_TYPE_CODES[item.dmgType]] : [];
	const [base, versatile] = [part(item.dmg1), part(item.dmg2)];
	const bonus = (item.rules.extra || []).map(x => `${x.dice.replace(/([+-])(\d+)$/, `[${x.type}] $1 $2`)}[${x.type}]`).join(" + ");
	return {
		...(item.rules.weapon ? {magicalBonus: item.rules.weapon} : {}),
		...(base ? {damage: {base: {...base, bonus, types}, ...(versatile ? {versatile: {...versatile, bonus, types}} : {})}} : {}),
	};
}

function sourceBlock (ent, ruleset) {
	return {book: String(ent?.source ?? "").slice(0, 80), page: Number.isInteger(ent?.page) && ent.page > 0 ? String(ent.page) : "", custom: "", license: "", rules: ruleset === "2014" ? "2014" : "2024"};
}

function spellcastingBlock (progression, ability) {
	return {progression: CASTER_PROGRESSION[progression] || "none", ability: ability || "", preparation: {formula: ""}};
}

function spellActivation (sp) {
	const t = Array.isArray(sp.time) ? sp.time[0] : null;
	const unit = lc(t?.unit);
	const type = {__proto__: null, action: "action", bonus: "bonus", reaction: "reaction", minute: "minute", hour: "hour"}[unit] || "special";
	return {type, value: Number(t?.number) || 1, condition: typeof t?.condition === "string" ? t.condition.slice(0, 200) : ""};
}

function spellRange (sp) {
	const r = sp.range;
	if (r?.type === "point" && r.distance?.type === "feet") return {value: String(Number(r.distance.amount) || 0), units: "ft", special: ""};
	if (r?.type === "point" && r.distance?.type === "miles") return {value: String(Number(r.distance.amount) || 0), units: "mi", special: ""};
	if (r?.type === "point" && r.distance?.type === "touch") return {value: "", units: "touch", special: ""};
	if (r?.type === "point" && r.distance?.type === "self") return {value: "", units: "self", special: ""};
	return {value: "", units: "spec", special: ""};
}

function spellDuration (sp) {
	const d = Array.isArray(sp.duration) ? sp.duration[0] : null;
	if (d?.type === "instant") return {value: "", units: "inst"};
	if (d?.type === "permanent") return {value: "", units: "perm"};
	if (d?.type === "timed") {
		const unit = {__proto__: null, round: "round", minute: "minute", hour: "hour", day: "day", turn: "turn"}[lc(d.duration?.type)];
		if (unit) return {value: String(Number(d.duration?.amount) || 1), units: unit};
	}
	return {value: "", units: "spec"};
}

function spellProperties (sp) {
	const out = [];
	if (sp.components?.v) out.push("vocal");
	if (sp.components?.s) out.push("somatic");
	if (sp.components?.m) out.push("material");
	if (sp.meta?.ritual) out.push("ritual");
	if (Array.isArray(sp.duration) && sp.duration.some(d => d?.concentration)) out.push("concentration");
	return out;
}

/** The spells of a character: key -> {method, prepared, classKey}. prepared: 0 not prepared, 1 prepared, 2 always prepared. */
function collectSpells (result) {
	const spells = new Map();
	const sc = result.sheet.spellcasting;
	const set = (key, patch) => {
		const prev = spells.get(key);
		spells.set(key, {method: "spell", prepared: 0, classKey: null, ...prev, ...patch, prepared: Math.max(prev?.prepared ?? 0, patch.prepared ?? 0)});
	};
	for (const block of sc.classes) {
		const method = block.progression === "pact" ? "pact" : "spell";
		for (const id of block.pools) {
			const pool = result.pools.find(p => p.id === id);
			if (!pool) continue;
			const kind = id.split(":").pop();
			for (const v of pool.value) set(v, {method, classKey: block.classKey, prepared: kind === "cantrips" || kind === "book" ? 0 : 1});
		}
		// The spellbook also has the spells that were copied into it.
		for (const v of block.spellbook || []) set(v, {method, classKey: block.classKey, prepared: 0});
		for (const v of block.alwaysPrepared) set(v, {method, classKey: block.classKey, prepared: 2});
		for (const v of block.bonusKnown) set(v, {method, classKey: block.classKey, prepared: 1});
	}
	for (const g of sc.other) {
		if (spells.has(g.key)) continue;
		set(g.key, {method: g.kind === "innate" ? "innate" : "spell", prepared: g.kind === "innate" ? 0 : 1});
	}
	return spells;
}

const baseFeatType = f => {
	const t = f.origin?.type;
	if (t === "feat") return "feat";
	if (t === "species") return "race";
	if (t === "background") return "background";
	return f.subclass ? "subclass" : "class";
};

/**
 * Build a Foundry actor (type "character") for the dnd5e system.
 * @param {object} char  A valid character document.
 * @param {object} result  `evaluate(char, idx)` for that document.
 * @param {object} idx  The data index. All game text comes from it.
 * @param {object} [options]
 * @param {string|null} [options.website]  The address of the user's own 5etools website, for the links in the texts.
 * @returns {object} A plain JSON object. Foundry reads it with "Import Data" on an actor.
 */
export function exportFoundryActor (char, result, idx, {website = null} = {}) {
	const sheet = result.sheet;
	const ruleset = char.ruleset === "2014" ? "2014" : "2024";
	const makeId = makeIds();
	const items = [];
	let sort = 0;
	const add = (type, name, system, flags = {}, img = PICTURES.item, idSeed = `${type}|${name}`) => {
		const item = {_id: makeId(idSeed), name: String(name).slice(0, 200), type, img, system, effects: [], folder: null, sort: (sort += 100000), ownership: {default: 0}, flags: {[FOUNDRY_FLAG]: flags}};
		items.push(item);
		return item;
	};
	const official = source => Boolean(idx.sourceById.get(lc(source))) && !idx.sourceById.get(lc(source)).homebrew;
	const site = website ? {base: website, official} : null;
	/** A line with a link to the page of an entry. `kind`: a tag of 5etools. Empty for homebrew and without a website. */
	const pageLine = (kind, ent) => {
		const href = site && ent?.name && official(ent.source) ? siteLink(site.base, FIVETOOLS_PAGES[kind], ent) : null;
		return href ? `<p><em><a href="${escapeHtml(href)}">${escapeHtml(ent.name)} (${escapeHtml(ent.source)}${ent.page ? `, p. ${escapeHtml(ent.page)}` : ""})</a></em></p>` : "";
	};
	/** The description of an item: the text of the entry and the link to its page. */
	const desc = (entries, kind = null, ent = null) => ({value: `${entriesToHtml(entries, FOUNDRY_LIMITS.descriptionChars, null, site)}${kind ? pageLine(kind, ent) : ""}`, chat: ""});
	/** What an entry is in the 5etools data. The macro for Plutonium finds the entry with it (foundry-macro.js). */
	const entity = (prop, ent, more = {}) => ({entity: {prop, name: ent.name, source: ent.source, ...more}});

	// Foundry lowers the speeds and the hit points for the exhaustion by itself, so the file has them without it.
	const speeds = sheet.speedWhole;
	// Foundry takes the speed of the species item when the actor has none, so a walking speed of 0 stands in both.
	const walk = Number.isFinite(speeds.walk) ? Math.max(0, speeds.walk) : null;

	// Species, background, classes, subclasses
	const raceEnt = char.species?.key ? idx.races.get(lc(char.species.key)) : null;
	let raceItem = null;
	if (raceEnt && sheet.species) {
		// The subrace or the version that the player chose has a text and a name of its own.
		const chosenKey = entKey(sheet.species.name, sheet.species.source);
		const chosen = idx.subraces.get(chosenKey) || idx.races.get(chosenKey) || raceEnt;
		raceItem = add("race", raceEnt.name, {identifier: slug(raceEnt.name), description: desc(chosen.entries, "race", chosen), source: sourceBlock(raceEnt, ruleset), type: {value: "humanoid", subtype: ""}, movement: {walk: walk ?? 30, units: "ft"}}, {key: entKey(raceEnt.name, raceEnt.source), ...entity("race", chosen)}, featurePicture({name: raceEnt.name}, "race"));
	}
	const bgEnt = char.background?.key ? idx.backgrounds.get(lc(char.background.key)) : null;
	let bgItem = null;
	if (bgEnt && sheet.background) {
		bgItem = add("background", sheet.background.name, {identifier: slug(sheet.background.name), description: desc(bgEnt.entries, "background", bgEnt), source: sourceBlock(bgEnt, ruleset)}, {key: entKey(bgEnt.name, bgEnt.source), ...(bgEnt._custom ? {} : entity("background", bgEnt))}, featurePicture({name: bgEnt.name}, "background"));
	}
	let spentLeft = {...(char.state?.hitDiceUsed || {})};
	const classItems = [];
	for (const c of sheet.classes) {
		const cls = idx.classes.get(c.key);
		if (!cls) continue;
		const die = `d${c.hitDie}`;
		const spent = Math.max(0, Math.min(c.level, Number(spentLeft[die]) || 0));
		spentLeft = {...spentLeft, [die]: (Number(spentLeft[die]) || 0) - spent};
		const block = sheet.spellcasting.classes.find(b => b.classKey === c.key);
		const ability = block?.ability || cls.spellcastingAbility || "";
		const item = add("class", c.name, {identifier: slug(c.name), levels: c.level, description: {value: pageLine("class", cls), chat: ""}, source: sourceBlock(cls, ruleset), hd: {denomination: die, spent, additional: ""}, spellcasting: spellcastingBlock(cls.casterProgression, cls.casterProgression ? ability : ""), primaryAbility: {value: [], all: true}}, {key: c.key, ...entity("class", cls)}, classPicture(cls));
		classItems.push(item);
		if (c.subclass) {
			const sc = idx.subclasses.get(lc(c.subclass.key));
			const features = result.features.filter(f => f.subclass && f.classKey === c.key);
			const scAbility = sc?.casterProgression ? ability : "";
			add("subclass", c.subclass.name, {identifier: slug(sc?.shortName || c.subclass.name), classIdentifier: slug(c.name), description: desc(features.map(f => ({name: f.name, entries: f.entries}))), source: sourceBlock(sc, ruleset), spellcasting: spellcastingBlock(sc?.casterProgression, scAbility)}, {key: c.subclass.key, classKey: c.key, ...(sc ? entity("subclass", sc, {shortName: sc.shortName, className: sc.className, classSource: sc.classSource}) : {})}, classPicture(sc?.casterProgression ? sc : cls));
		}
	}

	// Features and feats. A class feature is a "feat" item of subtype class, species, background or subclass.
	const seen = new Set();
	/** What a feature is in the data: [prop, entry]. Empty when it has no entry of its own. */
	const originalOf = f => {
		if (f.ref) return [f.ref.prop, f];
		const key = entKey(f.name, f.source);
		for (const [prop, map] of [["feat", idx.feats], ["optionalfeature", idx.optionalfeatures]]) if (map.has(key)) return [prop, map.get(key)];
		return [];
	};
	const addFeature = f => {
		const type = baseFeatType(f);
		// Two classes can have a feature with the same name, each with its own text and its own uses.
		const ofClass = (type === "class" || type === "subclass") && f.classKey ? f.classKey : null;
		const sig = `${type}|${lc(f.name)}|${lc(f.source)}${ofClass ? `|${ofClass}` : ""}`;
		if (seen.has(sig) || seen.size >= FOUNDRY_LIMITS.features) return;
		seen.add(sig);
		const cls = f.classKey ? idx.classes.get(f.classKey) : null;
		const requirements = type === "class" || type === "subclass" ? [cls?.name, f.origin?.level].filter(v => v != null && v !== "").join(" ") : "";
		const [prop, ent] = originalOf(f);
		const page = {__proto__: null, feat: "feat", optionalfeature: "optfeature"}[prop];
		add("feat", f.name, {identifier: slug(f.name), description: {value: `${entriesToHtml(f.entries, FOUNDRY_LIMITS.featureChars, idx, site)}${page ? pageLine(page, ent) : ""}`, chat: ""}, source: sourceBlock(ent || f, ruleset), type: {value: type, subtype: ""}, requirements}, {kind: type, source: f.source, ...(ofClass ? {classKey: ofClass} : {}), ...(prop ? {entity: {prop, ...f.ref, name: ent.name, source: ent.source}} : {})}, featurePicture(f, type), `feat|${sig}`);
	};
	for (const f of result.features) if (!f.hiddenInList) addFeature(f);

	// Spells
	for (const [key, info] of collectSpells(result)) {
		const sp = idx.spells.get(key);
		if (!sp) continue;
		const cls = info.classKey ? idx.classes.get(info.classKey) : null;
		add("spell", sp.name, {
			identifier: slug(sp.name), description: desc([...(sp.entries || []), ...(sp.entriesHigherLevel || [])], "spell", sp), source: sourceBlock(sp, ruleset),
			level: Number(sp.level) || 0, school: SCHOOLS[sp.school] || "evo", method: info.method, prepared: info.prepared, properties: spellProperties(sp),
			activation: spellActivation(sp), range: spellRange(sp), duration: spellDuration(sp),
			materials: {value: typeof sp.components?.m === "string" ? sp.components.m.slice(0, 500) : String(sp.components?.m?.text ?? "").slice(0, 500), consumed: false, cost: 0, supply: 0},
			sourceItem: cls ? `class:${slug(cls.name)}` : "",
		}, {key, ...entity("spell", sp)}, spellPicture(sp));
	}

	// A feature that only the text of another one names has an item when it has a counter. It comes after the other items,
	// so a counter goes to it only when no other item fits.
	const named = result.features.filter(f => f.hiddenInList).map(f => ({type: "feat", name: f.name, system: {type: {value: baseFeatType(f)}}, feature: f}));
	for (const [, {feature}] of placeCounters(sheet.resources, [...items, ...named])) if (feature) addFeature(feature);

	// The uses of features and free spells
	for (const [counter, item] of placeCounters(sheet.resources, items)) item.system.uses = usesField(counter, spentUses(char.state, counter));

	// Foundry has no spell points, so the pool of the variant is a feature with uses. The slots stay as they were.
	if (sheet.spellcasting.points) {
		const {used, high} = spentPoints(char.state, sheet.spellcasting.slots);
		add("feat", "Spell Points", {identifier: "spell-points", description: {value: "", chat: ""}, type: {value: "class", subtype: ""}, uses: usesField({max: sheet.spellcasting.points.max, recharge: "long"}, used)}, {kind: "class", spellPoints: high}, featurePicture({name: "Spell Points"}, "class"));
	}

	// Inventory. A bag becomes a container, and its contents point to it.
	const places = new Map(sheet.inventory.map(i => [i.id, i]));
	const containers = new Map(); // inventory id of a bag -> Foundry item
	const contained = []; // [Foundry item, inventory id of its bag]
	for (const entry of char.inventory || []) {
		const item = resolveItem(idx, entry);
		if (!item) continue;
		const code = itemTypeCode(item);
		const place = places.get(entry.id);
		const weight = Number(item.weight) || 0;
		const physical = {
			description: desc(item.entries, "item", item), source: sourceBlock(item, ruleset), quantity: Math.max(0, Number(entry.qty) || 0), weight: {value: weight, units: "lb"},
			price: {value: gp(item.value), denomination: "gp"}, equipped: Boolean(entry.equipped), attuned: Boolean(entry.attuned), attunement: item.reqAttune ? (entry.attuned ? "attuned" : "required") : "",
			identifier: slug(item.name),
		};
		const magic = isMagic(item.rules) || (item.rarity && item.rarity !== "none") ? ["mgc"] : [];
		// What the player changed about an item of the data comes back with an import of this app.
		const own = {...(entry.name ? {name: entry.name} : {}), ...(entry.weight === undefined ? {} : {weight: entry.weight}), ...(entry.notes ? {notes: entry.notes} : {})};
		const flags = entry.custom ? {custom: true, description: entry.custom.description || "", ...(item.rules ? {rules: item.rules} : {})} : {...(entry.variant ? {variant: entry.variant, base: entry.base} : {ref: entry.ref, ...(entry.spell ? {spell: entry.spell} : {})}), ...own, ...(entry.spell ? {} : entity("item", item))};
		// An own item without rules is only a thing to carry.
		const plain = entry.custom && !item.rules;
		const img = plain ? PICTURES.item : itemPicture(item, Boolean(place?.bag));
		// The note stands above the text of the item, so that Foundry shows it.
		if (!entry.custom && entry.notes) physical.description = {...physical.description, value: `${textToHtml(entry.notes)}${physical.description.value}`};
		const label = itemLabel(item);
		const charges = entryCharges(entry, item);
		const custom = entry.custom ? {description: {value: `${textToHtml(entry.custom.description || "")}${entriesToHtml(item.entries.slice(entry.custom.description ? 1 : 0), FOUNDRY_LIMITS.descriptionChars, idx, site)}`, chat: ""}, source: {book: "", page: "", custom: "", license: "", rules: ruleset}} : {};
		Object.assign(physical, custom);
		// A bag that is also a weapon or armor keeps that type. Its contents then stay outside.
		if (place?.bag && (entry.custom || !(item.weapon || ["M", "R"].includes(code) || isArmor(item) || isShield(item)))) {
			const total = list => (Array.isArray(list) ? list.reduce((a, n) => a + (Number(n) || 0), 0) : null);
			containers.set(entry.id, add("container", label, {...physical, properties: [...magic, ...(place.weightless ? ["weightlessContents"] : [])], capacity: {weight: {value: total(item.containerCapacity?.weight), units: "lb"}, volume: {value: total(item.containerCapacity?.volume), units: "cubicFoot"}}}, flags, img, `item|${entry.id}`));
		} else if (plain) {
			add("loot", label, {...physical, type: {value: "gear", subtype: ""}, properties: []}, flags, img, `item|${entry.id}`);
		} else if (item.weapon || ["M", "R"].includes(code)) {
			const props = propertyCodes(item).map(p => WEAPON_PROP[p]).filter(Boolean);
			const range = String(item.range || "").split("/").map(Number);
			// Foundry knows the proficiency with all simple or all martial weapons, but not one with some of them.
			const category = item.weaponCategory === "martial" ? "martial" : "simple";
			const proficient = place?.proficient && !sheet.proficiencies.weapons.includes(category) ? 1 : null;
			add("weapon", label, {...physical, ...ownWeapon(item), proficient, type: {value: `${category}${code === "R" ? "R" : "M"}`, baseItem: ruleNames(item).length ? slug(baseNameOf(item)) : ""}, properties: [...new Set([...props, ...magic])], mastery: Array.isArray(item.mastery) && item.mastery[0] ? lc(String(item.mastery[0]).split("|")[0]) : "", range: {value: Number.isFinite(range[0]) && range[0] > 0 ? range[0] : null, long: Number.isFinite(range[1]) && range[1] > 0 ? range[1] : null, units: "ft"}}, flags, img, `item|${entry.id}`);
		} else if (isArmor(item) || isShield(item)) {
			const kind = isShield(item) ? "shield" : {LA: "light", MA: "medium", HA: "heavy"}[code];
			add("equipment", label, {...physical, type: {value: kind, baseItem: ruleNames(item).length ? slug(baseNameOf(item)) : ""}, armor: {value: Number(item.ac) || 0, ...(item.rules?.ac ? {magicalBonus: item.rules.ac} : {}), dex: kind === "medium" ? 2 : kind === "heavy" ? 0 : null}, strength: Number(item.strength) || null, properties: [...(item.stealth ? ["stealthDisadvantage"] : []), ...magic]}, flags, img, `item|${entry.id}`);
		} else if (["GS", "AT", "INS", "T"].includes(code)) {
			add("tool", label, {...physical, type: {value: {GS: "game", AT: "art", INS: "music", T: ""}[code], baseItem: ""}, properties: magic}, flags, img, `item|${entry.id}`);
		} else if (["P", "SC", "A", "AF"].includes(code)) {
			add("consumable", label, {...physical, type: {value: {P: "potion", SC: "scroll", A: "ammo", AF: "ammo"}[code], subtype: ""}, properties: magic}, flags, img, `item|${entry.id}`);
		} else if (charges || entry.equipped || entry.attuned || item.reqAttune || item.wondrous || item.rules) {
			// Foundry has no uses for the type "loot". It also forgets there whether the character wears the item.
			add("equipment", label, {...physical, type: {value: WORN_TYPES[code] || (item.wondrous ? "wondrous" : "trinket"), baseItem: ""}, properties: magic}, flags, img, `item|${entry.id}`);
		} else {
			add("loot", label, {...physical, type: {value: "gear", subtype: ""}, properties: magic}, flags, img, `item|${entry.id}`);
		}
		// Each branch added exactly one item.
		if (charges) items[items.length - 1].system.uses = chargesField(charges, item, char.state);
		if (place?.container) contained.push([items[items.length - 1], place.container]);
	}
	for (const [foundryItem, bagId] of contained) {
		const bag = containers.get(bagId);
		if (bag) foundryItem.system.container = bag._id;
	}

	// Ability scores, skills, saving throws
	const abilities = {};
	// Foundry calls Honor and Sanity "hon" and "san" too. A world without its own setting for them leaves them out.
	// What the total of the sheet has more than Foundry computes, such as half the proficiency bonus or an aura. Foundry
	// 6 takes the exhaustion of the 2024 rules off by itself.
	const tired = ruleset === "2024" ? 2 * sheet.exhaustion : 0;
	const rest = (total, ability, times) => (Number.isFinite(total) ? total + tired - (sheet.mod[ability] || 0) - times * sheet.pb : 0);
	for (const ab of abilitiesOf(sheet)) {
		const save = sheet.saves[ab];
		const more = rest(save?.total, ab, save?.prof ? 1 : 0);
		abilities[ab] = {value: sheet.scores[ab], proficient: save?.prof ? 1 : 0, ...(more ? {bonuses: {save: String(more)}} : {})};
	}
	const skills = {};
	// Foundry has no place for the skills of homebrew. It takes Dexterity for a skill without an ability.
	for (const [sk, ability] of Object.entries(SKILLS)) {
		const own = sheet.skills[sk];
		const value = Math.min(2, Math.max(0, Number(own?.prof) || 0));
		const more = rest(own?.total, own?.ability, value);
		skills[SKILL_KEYS[sk]] = {value, ability: own?.ability || ability, ...(more ? {bonuses: {check: String(more)}} : {})};
	}

	// Foundry 6 also takes 10 feet off for worn armor that needs more Strength. The speeds of the sheet have this already,
	// or a rule of the character says that it does not count, so Foundry must not do it.
	const heavyArmor = items.some(i => i.type === "equipment" && i.system.equipped && i.system.armor && i.system.type.value !== "shield" && i.system.strength > abilities.str.value);

	// Traits
	const languages = [];
	const customLanguages = [];
	for (const l of sheet.proficiencies.languages) (Object.hasOwn(LANGUAGE_KEYS, l) ? languages : customLanguages).push(Object.hasOwn(LANGUAGE_KEYS, l) ? LANGUAGE_KEYS[l] : l);
	const weaponProf = sheet.proficiencies.weapons.filter(w => w === "simple" || w === "martial").map(w => (w === "simple" ? "sim" : "mar"));
	const customWeapons = [...sheet.proficiencies.weapons.filter(w => w !== "simple" && w !== "martial"), ...sheet.proficiencies.weaponNames];
	const armorProf = sheet.proficiencies.armor.map(a => ARMOR_PROF[a]).filter(Boolean);
	const trait = (list, allowed) => ({value: [...new Set(list.filter(v => allowed.has(v)))], custom: list.filter(v => !allowed.has(v)).join(";").slice(0, 200)});

	const movement = {units: "ft", ...(walk === null ? {} : {walk})};
	for (const k of ["burrow", "climb", "fly", "swim"]) if (Number(speeds[k]) > 0) movement[k] = Number(speeds[k]);
	// Foundry adds the Dexterity modifier, and it takes exhaustion of the 2024 rules off. The bonus has all the rest.
	const initBonus = sheet.initiative - sheet.mod.dex + tired;
	const senses = {units: "ft", special: ""};
	for (const [k, v] of Object.entries(sheet.senses)) if (SENSE_KEYS.has(k) && Number(v) > 0) senses[k] = Number(v);

	// Spell slots: "value" is what is left. "override" fixes the maximum, so that it needs no class advancement.
	const spellSlots = {};
	sheet.spellcasting.slots.slice(0, 9).forEach((n, i) => {
		const used = Math.min(n, Math.max(0, Number(char.state?.slotsUsed?.[i]) || 0));
		spellSlots[`spell${i + 1}`] = {value: n - used, override: n > 0 ? n : null};
	});
	const pact = sheet.spellcasting.pact;
	if (pact?.count) spellSlots.pact = {value: Math.max(0, pact.count - (Number(char.state?.pactUsed) || 0)), override: pact.count};
	else spellSlots.pact = {value: 0, override: null};

	const st = char.state || {};
	const d = char.details || {};
	const hpNow = Math.min(st.hp?.current ?? sheet.hp.max, sheet.hp.max);
	const firstCaster = sheet.spellcasting.classes.find(b => b.ability);
	const hint = {
		format: FOUNDRY_FORMAT, app: "adventurers-ledger", ruleset,
		abilities: {method: char.abilities?.method, base: char.abilities?.base, ...(Array.isArray(char.abilities?.rolled) ? {rolled: char.abilities.rolled} : {}), ...(char.abilities?.more ? {more: char.abilities.more} : {}), ...(char.abilities?.moreRolled ? {moreRolled: char.abilities.moreRolled} : {})},
		...(char.state?.scoreChange ? {scoreChange: char.state.scoreChange} : {}), ...(char.state?.modes ? {modes: char.state.modes} : {}),
		species: char.species?.key ?? null, background: char.background?.key ?? null, backgroundCustomName: char.background?.customName ?? null,
		levels: char.levels, subclasses: char.subclasses, choices: char.choices, pools: char.pools,
		customModifiers: char.customModifiers, ...(char.customDefenses?.length ? {customDefenses: char.customDefenses} : {}), ...(char.effects?.length ? {effects: char.effects} : {}), ...(st.activeEffects?.length ? {activeEffects: st.activeEffects} : {}), customResources: char.customResources, ...(char.copiedSpells ? {copiedSpells: char.copiedSpells} : {}),
		details: {allies: d.allies ?? null, notes: d.notes ?? null, player: d.player ?? null},
	};

	const size = SIZES[sheet.species?.size] || "med";
	const actor = {
		_id: makeId(`actor|${char.name}`),
		name: String(char.name || "Unnamed").slice(0, 200),
		type: "character",
		img: PICTURES.actor,
		system: {
			abilities, skills,
			attributes: {
				ac: {calc: "flat", flat: sheet.ac.value},
				hp: {value: Math.max(0, hpNow), max: sheet.hp.whole, temp: Math.max(0, Number(st.hp?.temp) || 0), tempmax: 0},
				death: {success: Number(st.deathSaves?.success) || 0, failure: Number(st.deathSaves?.fail) || 0},
				inspiration: Boolean(st.inspiration),
				exhaustion: Math.max(0, Number(st.exhaustion) || 0),
				...(initBonus ? {init: {bonus: String(initBonus)}} : {}),
				movement, senses,
				spellcasting: firstCaster?.ability || "",
				attunement: {max: sheet.attunement.max},
			},
			details: {
				biography: {value: textToHtml(d.backstory || ""), public: ""},
				alignment: d.alignment || "", ideal: d.ideals || "", bond: d.bonds || "", flaw: d.flaws || "", trait: d.personality || "", appearance: d.appearance || "",
				age: d.age || "", height: d.height || "", weight: d.weight || "", eyes: d.eyes || "", skin: d.skin || "", hair: d.hair || "", faith: d.faith || "",
				race: raceItem?._id ?? null, background: bgItem?._id ?? null, originalClass: classItems[0]?._id ?? "",
				xp: {value: st.xp || 0},
			},
			traits: {
				size,
				languages: {value: languages, custom: customLanguages.join(";").slice(0, 200)},
				weaponProf: {value: weaponProf, custom: [...new Set(customWeapons)].join(";").slice(0, 400), mastery: {value: sheet.masteries.map(slug), bonus: []}},
				armorProf: {value: armorProf, custom: ""},
				dr: trait(sheet.resist, DAMAGE_TRAITS),
				di: trait(sheet.immune, DAMAGE_TRAITS),
				dv: {value: [], custom: ""},
				// The data calls it "disease", Foundry calls it "diseased".
				ci: trait(sheet.conditionImmune.map(v => (v === "disease" ? "diseased" : v)), CONDITION_TRAITS),
			},
			currency: {pp: char.currency?.pp || 0, gp: char.currency?.gp || 0, ep: char.currency?.ep || 0, sp: char.currency?.sp || 0, cp: char.currency?.cp || 0},
			spells: spellSlots,
		},
		prototypeToken: prototypeToken(String(char.name || "Unnamed").slice(0, 200), size),
		items,
		effects: [],
		folder: null,
		sort: 0,
		ownership: {default: 0},
		flags: {[FOUNDRY_FLAG]: hint, ...(heavyArmor ? {dnd5e: {ignoreArmorSpeedReduction: true}} : {})},
		_stats: {systemId: FOUNDRY_TARGET.system},
	};
	return actor;
}

/** True for the JSON of a Foundry actor, false for a character file of this app. */
export function isFoundryActor (raw) {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return false;
	if (Object.hasOwn(raw, "app") || Object.hasOwn(raw, "schema")) return false;
	const system = Object.hasOwn(raw, "system") ? raw.system : null;
	return typeof raw.type === "string" && system !== null && typeof system === "object" && !Array.isArray(system) && Array.isArray(raw.items);
}

/** The file name for an exported actor. */
export function foundryFileName (name) {
	return `${String(name || "character").replace(/[^\w\- ]+/g, "_").trim() || "character"}.foundry-actor.json`;
}

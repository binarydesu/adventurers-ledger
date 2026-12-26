// Builds the normalised "compendium" bundle sent to clients from raw 5etools data + homebrew.
// The bundle keeps the native 5etools entity format (so the rules engine stays portable),
// but with `_copy`, `_versions` and subraces already resolved and unneeded fields stripped.

import crypto from "node:crypto";
import zlib from "node:zlib";
import {resolveCopies, expandVersions} from "./copy.js";
import {SOURCE_ABBREVIATIONS, SOURCE_NAMES} from "../../shared/source-names.js";
import {entKey, deepClone, crToNumber, crToPb, abilityMod} from "../../shared/util.js";
import {BrewImages} from "./brew-images.js";
import {buildMonsterStat, monsterListAnswer, speedNumbers} from "./monster-stat.js";
import {buildGameTables, levelXp} from "./game-tables.js";
import {missingCoreValues} from "../../shared/engine/core-values.js";
import {checkData, plainName} from "../../shared/engine/data-check.js";
import {sourceOf} from "../../shared/engine/data-index.js";
import {variantName} from "../../shared/engine/items.js";
import {basesFor} from "../../shared/engine/loot-generator.js";

const STRIP_PROPS = new Set([
	"page", "otherSources", "referenceSources", "additionalSources", "hasFluff", "hasFluffImages", "fluff",
	"soundClip", "lootTables", "hasToken", "tokenCredit", "tokenCustom", "altArt", "foundryImg", "foundryTokenScale",
	"optionalfeatures", "dbg_isCopied", "_isCopy", "isReprinted", "heightAndWeight", "age",
]);

function strip (ent) {
	if (!ent || typeof ent !== "object") return ent;
	const out = {};
	// A text in "age" is the age of a weapon ("modern"): the shop and the weapon list use it. A species has an object.
	for (const [k, v] of Object.entries(ent)) if (!STRIP_PROPS.has(k) || (k === "age" && typeof v === "string")) out[k] = v;
	return out;
}

const lc = s => String(s ?? "").toLowerCase();

const idNameSource = e => `${lc(e.name)}|${lc(e.source)}`;
const copyNameSource = c => `${lc(c.name)}|${lc(c.source)}`;
const idSubclass = e => `${lc(e.className)}|${lc(e.classSource || "PHB")}|${lc(e.shortName)}|${lc(e.source)}`;
const copySubclass = c => `${lc(c.className)}|${lc(c.classSource || "PHB")}|${lc(c.shortName)}|${lc(c.source)}`;
const idClassFeature = e => `${lc(e.name)}|${lc(e.className)}|${lc(e.classSource)}|${e.level}|${lc(e.source)}`;
const idSubclassFeature = e => `${lc(e.name)}|${lc(e.className)}|${lc(e.classSource)}|${lc(e.subclassShortName)}|${lc(e.subclassSource)}|${e.level}|${lc(e.source)}`;
const idSubrace = e => `${lc(e.name)}|${lc(e.source)}|${lc(e.raceName)}|${lc(e.raceSource)}`;
const idVariant = e => `${lc(e.name)}|${lc(sourceOf("magicvariant", e))}`;
const copySubrace = c => `${lc(c.name)}|${lc(c.source)}|${lc(c.raceName)}|${lc(c.raceSource)}`;

/**
 * A magic variant after its `_copy`. It keeps its own name and source, because the `inherits` of the other variant
 * names the source of that one. Characters store the key, and homebrew never gets an entry in an official source.
 */
function ownVariant (raw, out) {
	if (!raw._copy) return out;
	const kept = {...out, name: raw.name, source: raw.source};
	if (raw.source === undefined) delete kept.source;
	if (raw._brew) kept._brew = raw._brew;
	if (out.inherits && typeof out.inherits === "object" && !Array.isArray(out.inherits)) kept.inherits = {...out.inherits, source: raw.inherits?.source || raw.source};
	return kept;
}

// --- Subraces (port of 5etools Renderer.race._getMergedSubrace, MIT) ---------------------------------

export function getSubraceName (raceName, subraceName) {
	if (!subraceName) return raceName;
	const m = /^(.*?)(\(.*?\))$/.exec(raceName || "");
	if (!m) return `${raceName} (${subraceName})`;
	const inner = m[2].substring(1, m[2].length - 1);
	return `${m[1]}(${[inner, subraceName].join("; ")})`;
}

function mergeSubrace (race, srIn) {
	const cpy = deepClone(race);
	const sr = deepClone(srIn);
	cpy._baseName = race.name;
	cpy._baseSource = race.source;
	for (const k of ["subraces", "srd", "srd52", "basicRules", "basicRules2024", "_versions", "reprintedAs"]) delete cpy[k];
	delete sr.raceName;
	delete sr.raceSource;

	cpy._subraceName = sr.name || null;
	if (sr.name) cpy.name = getSubraceName(cpy.name, sr.name);
	delete sr.name;

	if (sr.ability) {
		if (sr.overwrite?.ability || !cpy.ability) cpy.ability = sr.ability.map(() => ({}));
		if (cpy.ability.length === sr.ability.length) sr.ability.forEach((obj, i) => Object.assign(cpy.ability[i], obj));
		else cpy.ability = sr.ability;
		delete sr.ability;
	}
	if (sr.entries) {
		cpy.entries = cpy.entries || [];
		sr.entries.forEach(ent => {
			const ow = ent?.data?.overwrite;
			if (!ow) return cpy.entries.push(ent);
			const ix = cpy.entries.findIndex(it => lc(it?.name).trim() === lc(ow).trim());
			if (ix >= 0) cpy.entries[ix] = ent;
			else cpy.entries.push(ent);
		});
		delete sr.entries;
	}
	for (const prop of ["traitTags", "languageProficiencies"]) {
		if (sr[prop]) {
			cpy[prop] = sr.overwrite?.[prop] ? sr[prop] : (cpy[prop] || []).concat(sr[prop]);
			delete sr[prop];
		}
	}
	if (sr.skillProficiencies) {
		if (!cpy.skillProficiencies || sr.overwrite?.skillProficiencies) cpy.skillProficiencies = sr.skillProficiencies;
		else if (cpy.skillProficiencies.length === 1 && sr.skillProficiencies.length === 1) Object.assign(cpy.skillProficiencies[0], sr.skillProficiencies[0]);
		else cpy.skillProficiencies = sr.skillProficiencies;
		delete sr.skillProficiencies;
	}
	delete sr.overwrite;
	Object.assign(cpy, sr);
	for (const [k, v] of Object.entries(cpy)) if (v == null) delete cpy[k];
	return cpy;
}

function applyLegacyLineage (race) {
	if (!race.lineage || race.lineage === true || !(race.edition === "classic" || race.edition == null)) return race;
	const r = deepClone(race);
	const ALL = ["str", "dex", "con", "int", "wis", "cha"];
	if (r.lineage === "VRGR") {
		r.ability = r.ability || [
			{choose: {weighted: {from: ALL, weights: [2, 1]}}},
			{choose: {weighted: {from: ALL, weights: [1, 1, 1]}}},
		];
	} else if (r.lineage === "UA1") {
		r.ability = r.ability || [{choose: {weighted: {from: ALL, weights: [2, 1]}}}];
	}
	if (!r.languageProficiencies) r.languageProficiencies = [{common: true, anyStandard: 1}];
	return r;
}

// --- Spell -> class lists ---------------------------------------------------------------------------

function buildSpellClassIndex (lookup) {
	// gendata-spell-source-lookup: {srcLower: {nameLower: {class: {CLS_SRC: {ClassName: true|{...}}}, classVariant: {...}, subclass: {...}}}}
	const out = new Map();
	for (const [src, byName] of Object.entries(lookup || {})) {
		for (const [name, info] of Object.entries(byName || {})) {
			const classes = new Set();
			const variants = new Set();
			const subclasses = new Set();
			for (const [clsSrc, byCls] of Object.entries(info.class || {})) {
				for (const clsName of Object.keys(byCls || {})) classes.add(`${lc(clsName)}|${lc(clsSrc)}`);
			}
			for (const [clsSrc, byCls] of Object.entries(info.classVariant || {})) {
				for (const clsName of Object.keys(byCls || {})) variants.add(`${lc(clsName)}|${lc(clsSrc)}`);
			}
			for (const [clsSrc, byCls] of Object.entries(info.subclass || {})) {
				for (const [clsName, bySubSrc] of Object.entries(byCls || {})) {
					for (const [subSrc, byShort] of Object.entries(bySubSrc || {})) {
						for (const shortName of Object.keys(byShort || {})) subclasses.add(`${lc(clsName)}|${lc(clsSrc)}|${lc(shortName)}|${lc(subSrc)}`);
					}
				}
			}
			out.set(`${lc(name)}|${lc(src)}`, {classes: [...classes], classVariants: [...variants], subclasses: [...subclasses]});
		}
	}
	return out;
}

/**
 * Older homebrew names the spells on the class (`classSpells`) or the subclass (`subclassSpells`), not on the spells.
 * Adds the classes to the spells, and gives such a subclass an expanded list. A name without a book means each spell
 * with that name: the rules year of the character decides later.
 */
function addSpellsOfClasses (out) {
	const byKey = new Map(out.spell.map(s => [idNameSource(s), s]));
	const byName = new Map();
	for (const s of out.spell) {
		const n = plainName(s.name);
		if (!byName.has(n)) byName.set(n, []);
		byName.get(n).push(s);
	}
	const find = ref => {
		const [name, source] = String(ref).split("|").map(x => x.trim());
		const exact = source ? byKey.get(`${lc(name)}|${lc(source)}`) : null;
		return exact ? [exact] : byName.get(plainName(name)) || [];
	};
	const names = list => (Array.isArray(list) ? list.filter(x => typeof x === "string") : []);
	for (const cls of out.class) {
		for (const s of names(cls.classSpells).flatMap(find)) s._classes = [...new Set([...s._classes, idNameSource(cls)])];
	}
	out.subclass = out.subclass.map(sc => {
		const listed = names(sc.subclassSpells);
		return listed.length && !sc.additionalSpells ? {...sc, additionalSpells: [{expanded: {_: listed}}]} : sc;
	});
}

/** The lists that a character needs, with their file in the 5etools data. An empty one means that the format changed. */
export const NEEDED_LISTS = {
	class: "class/*.json", subclass: "class/*.json", classFeature: "class/*.json", subclassFeature: "class/*.json", spell: "spells/*.json", race: "races.json",
	background: "backgrounds.json", feat: "feats.json", optionalfeature: "optionalfeatures.json", item: "items.json", baseitem: "items-base.json",
};

// --- Sources ---------------------------------------------------------------------------------------

function editionOf (ent) {
	if (ent.edition === "one") return "2024";
	if (ent.edition === "classic") return "2014";
	return null;
}

function buildSources ({lists, variants = [], conditions = [], monsters = [], monsterSources = [], books, adventures, brews}) {
	const meta = new Map();
	for (const b of books || []) meta.set(lc(b.id), {name: b.name, group: b.group || "supplement", published: b.published || null});
	for (const a of adventures || []) meta.set(lc(a.id), {name: a.name, group: "adventure", published: a.published || null});
	const brewMeta = new Map();
	for (const brew of brews) {
		const header = brew.data?._meta?.edition;
		const year = header === "one" ? "2024" : header === "classic" ? "2014" : null;
		for (const s of brew.data?._meta?.sources || []) {
			if (typeof s?.json === "string") brewMeta.set(lc(s.json), {name: String(s.full || s.json).slice(0, 200), abbreviation: String(s.abbreviation || s.json).slice(0, 40), brewId: brew.id, year, authors: Array.isArray(s.authors) ? s.authors.slice(0, 10).map(String) : []});
		}
	}

	const stats = new Map();
	const add = (type, list) => {
		for (const ent of list) {
			const source = sourceOf(type, ent);
			if (!source) continue;
			const id = String(source);
			const st = stats.get(lc(id)) || {id, counts: {}, editions: {2014: 0, 2024: 0}};
			st.counts[type] = (st.counts[type] || 0) + 1;
			const ed = editionOf(ent);
			if (ed) st.editions[ed]++;
			stats.set(lc(id), st);
		}
	};
	for (const [type, list] of Object.entries(lists)) add(type, list);
	// A source with magic variants only is listed too, as one with monsters only.
	add("magicvariant", variants.filter(v => !stats.has(lc(sourceOf("magicvariant", v)))));

	// Homebrew can have conditions only. Without its source in the list, nobody could allow it or switch it off.
	add("condition", conditions.filter(c => brewMeta.has(lc(sourceOf("condition", c))) && !stats.has(lc(sourceOf("condition", c)))));

	// A source with monsters only is listed too: otherwise no block and no import could reach its monsters.
	for (const m of monsters) {
		if (typeof m?.source !== "string" || !m.source) continue;
		const key = lc(m.source);
		if (!stats.has(key)) stats.set(key, {id: m.source, counts: {monster: 0}, editions: {2014: 0, 2024: 0}, monstersOnly: true});
		const st = stats.get(key);
		if (st.monstersOnly) st.counts.monster++;
	}
	for (const id of monsterSources) if (!stats.has(lc(id))) stats.set(lc(id), {id, counts: {}, editions: {2014: 0, 2024: 0}, monstersOnly: true});

	const out = [];
	for (const [key, st] of stats) {
		const m = meta.get(key);
		const brew = brewMeta.get(key);
		const isUa = key.startsWith("ua");
		// The tables have another case for some ids. Only their own keys count.
		const known = table => table[Object.keys(table).find(k => lc(k) === key)];
		const short = brew?.abbreviation || known(SOURCE_ABBREVIATIONS);
		let group = brew ? "homebrew" : isUa ? "ua" : m?.group || "other";
		const published = m?.published || null;
		let edition = null;
		if (st.editions[2024] && !st.editions[2014]) edition = "2024";
		else if (st.editions[2014] && !st.editions[2024]) edition = "2014";
		else if (st.editions[2014] && st.editions[2024]) edition = "both";
		else if (!brew && published) edition = published >= "2024-09-01" ? "2024" : "2014";
		else if (brew?.year) edition = brew.year;
		out.push({
			id: st.id,
			name: brew?.name || m?.name || known(SOURCE_NAMES) || st.id,
			group,
			published,
			edition,
			homebrew: brew ? {brewId: brew.brewId, authors: brew.authors} : null,
			// The short name that the 5etools site shows, for example "PHB'24". It is null where the id is the short name.
			abbreviation: short && short !== st.id ? short : null,
			counts: st.counts,
			monstersOnly: Boolean(st.monstersOnly),
		});
	}
	const groupOrder = {__proto__: null, core: 0, supplement: 1, setting: 2, "supplement-alt": 3, adventure: 4, ua: 5, other: 6, homebrew: 7};
	out.sort((a, b) => (groupOrder[a.group] ?? 6) - (groupOrder[b.group] ?? 6) || String(a.published || "").localeCompare(String(b.published || "")) || a.name.localeCompare(b.name));
	return out;
}

// --- Monsters (initiative tracker) -----------------------------------------------------------------

function acNumber (ac) {
	if (!Array.isArray(ac) || !ac.length) return null;
	const first = ac[0];
	if (typeof first === "number") return first;
	if (first && typeof first.ac === "number") return first.ac;
	return null;
}

function monsterInitBonus (m) {
	const dexMod = abilityMod(m.dex ?? 10);
	const ini = m.initiative;
	if (typeof ini === "number") return ini;
	if (ini && typeof ini.initiative === "number") return ini.initiative;
	if (ini && typeof ini.proficiency === "number") return dexMod + ini.proficiency * crToPb(m.cr);
	return dexMod;
}

function toAscii (str) {
	return String(str).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/Æ/g, "AE").replace(/æ/g, "ae").replace(/"/g, "");
}

function monsterToken (m) {
	if (m.tokenHref?.type === "internal" && typeof m.tokenHref.path === "string") return m.tokenHref.path;
	if (m.token?.name && m.token?.source) return `bestiary/tokens/${m.token.source}/${toAscii(m.token.name)}.webp`;
	if (m.hasToken) return `bestiary/tokens/${m.source}/${toAscii(m.name)}.webp`;
	return null;
}

function internalImagePaths (images, max = 3) {
	const out = [];
	for (const im of images || []) {
		if (im?.href?.type === "internal" && typeof im.href.path === "string") out.push(im.href.path);
		if (out.length >= max) break;
	}
	return out;
}

/**
 * {kind|name|source (lower case): [img paths]} from fluff files, and from the `fluff` that an entry itself has.
 * `entries` has the lists of these entries by kind.
 */
function buildImageIndex (fluffLists, entries) {
	const out = {};
	for (const [kind, list] of Object.entries(entries)) {
		for (const e of list) {
			const paths = internalImagePaths(Array.isArray(e?.fluff?.images) ? e.fluff.images : []);
			if (paths.length) out[`${kind}|${lc(kind === "race" && e.raceName ? getSubraceName(e.raceName, e.name) : e.name)}|${lc(e.source)}`] = paths;
		}
	}
	for (const [kind, list] of Object.entries(fluffLists)) {
		const byId = new Map((list || []).map(f => [`${lc(f.name)}|${lc(f.source)}`, f]));
		for (const f of list || []) {
			let images = f.images;
			if (!images && f._copy) images = byId.get(`${lc(f._copy.name)}|${lc(f._copy.source)}`)?.images;
			const paths = internalImagePaths(images);
			if (paths.length) out[`${kind}|${lc(f.name)}|${lc(f.source)}`] = paths;
		}
	}
	return out;
}

/** Speed for the monster index: only the kinds of movement the monster has, e.g. {walk: 30, fly: 60}. */
function compactSpeed (speed) {
	const sp = speedNumbers(speed);
	const out = {};
	for (const k of ["walk", "fly", "swim", "climb", "burrow"]) if (sp[k]) out[k] = sp[k];
	return out;
}

function buildMonsterIndex (monsters) {
	return monsters
		.filter(m => m?.name && m?.source)
		.map(m => ({
			k: entKey(m.name, m.source),
			name: m.name,
			source: m.source,
			cr: typeof m.cr === "object" ? m.cr?.cr ?? null : m.cr ?? null,
			crNum: crToNumber(m.cr),
			size: Array.isArray(m.size) ? m.size.join("/") : m.size || null,
			type: typeof m.type === "object" ? m.type?.type : m.type || null,
			ac: acNumber(m.ac),
			hp: m.hp?.average ?? null,
			hpFormula: m.hp?.formula ?? null,
			dex: m.dex ?? 10,
			init: monsterInitBonus(m),
			speed: compactSpeed(m.speed),
			abil: ["str", "dex", "con", "int", "wis", "cha"].map(a => (Number.isInteger(m[a]) ? m[a] : 10)),
			passive: m.passive ?? null,
			edition: editionOf(m),
			token: monsterToken(m),
			places: m.environment,
			treasure: m.treasure,
			named: Boolean(m.isNpc || m.isNamedCreature),
			legendary: Array.isArray(m.legendary) && m.legendary.length > 0,
		}));
}

// --- Main ------------------------------------------------------------------------------------------

/**
 * @param {import("./loader.js").DataLoader} loader
 * @param {{id: string, name: string, data: object}[]} brews validated homebrew documents
 */
/** `monsterSources` are the sources of a bestiary that `loader` leaves out. The source list still names them. */
export async function buildCompendium (loader, brews = [], log = () => {}, {onPhase = () => {}, contentPolicy = null, imageHosts = [], monsterSources = []} = {}) {
	const warnings = [];
	const t0 = Date.now();

	const [classFiles, spellFiles, races, backgrounds, feats, optfeats, items, itemsBase, magicVariants,
		languages, skills, conditions, senses, books, adventures, spellLookup, names, life,
		fluffRaces, fluffBackgrounds, fluffFeats, fluffItems, fluffOptfeats, fluffClassFiles, fluffSpellFiles, bestiaryFiles, actions, loot, bookXdmg, bookDmg, bookXmm, bookXphb, bookPhb] = await Promise.all([
		loader.loadIndexed("class"),
		loader.loadIndexed("spells"),
		loader.loadJson("races.json"),
		loader.loadJson("backgrounds.json"),
		loader.loadJson("feats.json"),
		loader.loadJson("optionalfeatures.json"),
		loader.loadJson("items.json"),
		loader.loadJson("items-base.json"),
		loader.loadJson("magicvariants.json", {optional: true}),
		loader.loadJson("languages.json", {optional: true}),
		loader.loadJson("skills.json", {optional: true}),
		loader.loadJson("conditionsdiseases.json", {optional: true}),
		loader.loadJson("senses.json", {optional: true}),
		loader.loadJson("books.json", {optional: true}),
		loader.loadJson("adventures.json", {optional: true}),
		loader.loadJson("generated/gendata-spell-source-lookup.json", {optional: true}),
		loader.loadJson("names.json", {optional: true}),
		loader.loadJson("life.json", {optional: true}),
		loader.loadJson("fluff-races.json", {optional: true}),
		loader.loadJson("fluff-backgrounds.json", {optional: true}),
		loader.loadJson("fluff-feats.json", {optional: true}),
		loader.loadJson("fluff-items.json", {optional: true}),
		loader.loadJson("fluff-optionalfeatures.json", {optional: true}),
		loader.loadIndexed("class", "fluff-index.json").catch(() => []),
		loader.loadIndexed("spells", "fluff-index.json").catch(() => []),
		loader.loadIndexed("bestiary").catch(e => ({error: e})),
		loader.loadJson("actions.json", {optional: true}),
		loader.loadJson("loot.json", {optional: true}),
		loader.loadJson("book/book-xdmg.json", {optional: true}),
		loader.loadJson("book/book-dmg.json", {optional: true}),
		loader.loadJson("book/book-xmm.json", {optional: true}),
		loader.loadJson("book/book-xphb.json", {optional: true}),
		loader.loadJson("book/book-phb.json", {optional: true}),
	]);
	log(`5etools data loaded (${Date.now() - t0} ms)`);
	// Everything below is CPU work on data in memory (the build worker applies a time budget to it).
	onPhase("process");

	const raw = {
		class: [], subclass: [], classFeature: [], subclassFeature: [], race: [], subrace: [], background: [], feat: [],
		optionalfeature: [], spell: [], item: [], baseitem: [], itemGroup: [], magicvariant: [], itemProperty: [], itemType: [], itemMastery: [],
		language: [], condition: [], status: [], disease: [], sense: [], skill: [], action: [],
	};
	const push = (prop, arr, brewId) => {
		if (!Array.isArray(arr)) return;
		for (const ent of arr) {
			if (!ent || typeof ent !== "object") continue;
			raw[prop].push(brewId ? {...ent, _brew: brewId} : ent);
		}
	};
	for (const f of classFiles) for (const p of ["class", "subclass", "classFeature", "subclassFeature"]) push(p, f[p]);
	for (const f of spellFiles) push("spell", f.spell);
	push("race", races?.race);
	push("subrace", races?.subrace);
	push("background", backgrounds?.background);
	push("feat", feats?.feat);
	push("optionalfeature", optfeats?.optionalfeature);
	push("item", items?.item);
	push("baseitem", itemsBase?.baseitem);
	// Item groups ("Druidic Focus", "Holy Symbol"): starting equipment names them; the player picks one item.
	push("itemGroup", items?.itemGroup);
	push("itemProperty", itemsBase?.itemProperty);
	push("itemType", itemsBase?.itemType);
	push("itemMastery", itemsBase?.itemMastery);
	push("magicvariant", magicVariants?.magicvariant);
	push("language", languages?.language);
	push("condition", conditions?.condition);
	push("status", conditions?.status);
	push("disease", conditions?.disease);
	push("sense", senses?.sense);
	push("skill", skills?.skill);
	push("action", actions?.action);

	const officialCounts = Object.fromEntries(Object.keys(NEEDED_LISTS).map(kind => [kind, raw[kind].length]));

	// Homebrew may only add entities under its own sources. A brew source that matches an official
	// source (known by name, or present in the loaded data) is ignored, so a brew can never replace
	// official entries - even if it was uploaded before the official data was available.
	const official = new Set(Object.keys(SOURCE_NAMES).map(lc));
	for (const [prop, list] of Object.entries(raw)) for (const ent of list) if (typeof sourceOf(prop, ent) === "string") official.add(lc(sourceOf(prop, ent)));
	for (const b of books?.book || []) if (typeof b?.id === "string") official.add(lc(b.id));
	for (const a of adventures?.adventure || []) if (typeof a?.id === "string") official.add(lc(a.id));
	const safeBrews = [];
	const ownSources = new Map(); // id of a brew -> its sources
	/** An entry that comes from a brew entry, such as a version of it. It has a source of the same file, and it stays marked. */
	const fromBrew = (child, {_brew, source}) => (_brew ? {...child, _brew, source: ownSources.get(_brew)?.has(typeof child.source === "string" ? lc(child.source) : "") ? child.source : source} : child);
	const copiesOf = (list, ...rest) => resolveCopies(list, ...rest).map((e, i) => (list[i]._brew && e !== list[i] ? {...e, _brew: list[i]._brew, source: list[i].source} : e));
	const clashes = new Map();
	const brewImages = new BrewImages(imageHosts);
	const brewFluff = prop => safeBrews.flatMap(b => {
		const own = new Set((b.data?._meta?.sources || []).map(s => lc(s?.json)));
		return (Array.isArray(b.data?.[prop]) ? b.data[prop] : []).filter(f => f && own.has(lc(f.source)));
	});
	for (const brew of brews) {
		const own = (brew.data?._meta?.sources || []).map(s => lc(s?.json)).filter(Boolean);
		const clash = own.find(s => official.has(s));
		if (clash) {
			warnings.push(`Homebrew "${brew.name}" ignored: source "${clash}" collides with an official source`);
			clashes.set(brew.id, clash);
			continue;
		}
		const ownSet = new Set(own);
		ownSources.set(brew.id, ownSet);
		brewImages.localize(brew.data);
		for (const prop of Object.keys(raw)) {
			const list = brew.data?.[prop];
			if (Array.isArray(list)) push(prop, list.filter(e => e && ownSet.has(lc(sourceOf(prop, e)))), brew.id);
		}
		safeBrews.push(brew);
	}
	brews = safeBrews;

	// --- _copy resolution
	const out = {};
	out.class = copiesOf(raw.class, idNameSource, copyNameSource, warnings);
	out.subclass = copiesOf(raw.subclass, idSubclass, copySubclass, warnings);
	out.classFeature = copiesOf(raw.classFeature, idClassFeature, c => idClassFeature(c), warnings);
	out.subclassFeature = copiesOf(raw.subclassFeature, idSubclassFeature, c => idSubclassFeature(c), warnings);
	for (const prop of ["background", "feat", "optionalfeature", "spell", "item", "baseitem", "itemGroup", "language", "condition", "status", "disease", "sense", "skill", "action"]) {
		out[prop] = copiesOf(raw[prop], idNameSource, copyNameSource, warnings);
	}
	// Expand `_versions` (e.g. "Magic Initiate; Wizard") for entity types that use them.
	for (const prop of ["feat", "background", "optionalfeature"]) {
		const extra = [];
		for (const ent of out[prop]) for (const ver of expandVersions(ent, warnings)) extra.push(fromBrew(ver, ent));
		out[prop] = out[prop].map(e => {
			const c = {...e};
			delete c._versions;
			return c;
		}).concat(extra);
	}
	out.itemProperty = raw.itemProperty;
	out.itemType = raw.itemType;
	out.itemMastery = raw.itemMastery;
	out.magicvariant = resolveCopies(raw.magicvariant, idVariant, copyNameSource, warnings).map((v, i) => ownVariant(raw.magicvariant[i], v));

	// --- Races: _copy, versions, subraces
	const racesResolved = copiesOf(raw.race, idNameSource, copyNameSource, warnings).map(applyLegacyLineage);
	const subracesResolved = copiesOf(raw.subrace, idSubrace, copySubrace, warnings);
	const subracesByRace = new Map();
	for (const sr of subracesResolved) {
		const k = `${lc(sr.raceName)}|${lc(sr.raceSource)}`;
		if (!subracesByRace.has(k)) subracesByRace.set(k, []);
		subracesByRace.get(k).push(sr);
	}
	const raceList = [];
	const subraceList = [];
	for (const race of racesResolved) {
		const k = idNameSource(race);
		const subs = (subracesByRace.get(k) || []).concat((race.subraces || []).map(sr => fromBrew(sr, race)));
		const base = {...race};
		delete base.subraces;
		if (subs.length) {
			base._hasSubraces = true;
			for (const sr of subs) {
				const srWithSource = {...sr, source: sr.source || race.source};
				const merged = mergeSubrace(base, srWithSource);
				merged._baseKey = k;
				delete merged._hasSubraces;
				subraceList.push(strip(merged));
			}
		}
		raceList.push(strip(base));
		for (const ver of expandVersions(race, warnings)) {
			const v = {...fromBrew(ver, race)};
			delete v.subraces;
			v._baseKey = k;
			raceList.push(strip(v));
		}
	}
	out.race = raceList;
	out.subrace = subraceList;

	// --- Spells: attach class lists
	const spellIdx = buildSpellClassIndex(spellLookup);
	out.spell = out.spell.map(sp => {
		const info = spellIdx.get(idNameSource(sp)) || {classes: [], classVariants: [], subclasses: []};
		const classes = new Set(info.classes);
		// Homebrew / legacy format
		for (const c of sp.classes?.fromClassList || []) classes.add(`${lc(c.name)}|${lc(c.source)}`);
		for (const c of sp.classes?.fromClassListVariant || []) info.classVariants.push(`${lc(c.name)}|${lc(c.source)}`);
		const s = strip(sp);
		s._classes = [...classes];
		if (info.classVariants.length) s._classVariants = [...new Set(info.classVariants)];
		if (info.subclasses.length) s._subclasses = info.subclasses;
		return s;
	});
	addSpellsOfClasses(out);

	for (const prop of ["class", "subclass", "classFeature", "subclassFeature", "background", "feat", "optionalfeature", "item", "baseitem", "itemGroup", "language", "condition", "status", "disease", "sense", "skill", "action", "itemProperty", "itemType", "itemMastery", "magicvariant"]) {
		out[prop] = out[prop].map(strip);
	}

	// Repair or take out what the engine cannot read. This is before the content policy, so a blocked entry is not missing.
	const {lists: checked, report} = checkData(out);
	Object.assign(out, checked);
	const emptyLists = Object.entries(NEEDED_LISTS).filter(([kind]) => !officialCounts[kind]).map(([kind, file]) => ({code: "list", kind, field: file, n: 1, names: []}));
	report.official = {total: report.official.total + emptyLists.length, rows: [...emptyLists, ...report.official.rows]};
	const unused = [...clashes].map(([id, source]) => [id, {total: 1, rows: [{code: "clash", kind: "", field: "source", value: source, n: 1, names: []}]}]);
	report.brews = Object.fromEntries([...Object.entries(report.brews), ...unused]);
	const found = report.official.total + Object.values(report.brews).reduce((n, b) => n + b.total, 0);
	if (found) log(`Data check: ${found} findings (${report.official.total} in the 5etools data)`);

	// The bestiary is no part of the bundle, but its sources belong in the source list. As for every other kind,
	// a brew gives only entries of its own sources.
	let monsters = [];
	let bestiaryError = null;
	try {
		if (bestiaryFiles?.error) throw bestiaryFiles.error;
		const monstersRaw = [];
		for (const f of bestiaryFiles) for (const m of f.monster || []) monstersRaw.push(m);
		for (const brew of brews) {
			const own = new Set((brew.data?._meta?.sources || []).map(s => lc(s?.json)).filter(Boolean));
			for (const m of brew.data?.monster || []) if (m && typeof m === "object" && own.has(lc(m.source))) monstersRaw.push({...m, _brew: brew.id});
		}
		monsters = copiesOf(monstersRaw, idNameSource, copyNameSource, []);
	} catch (e) {
		bestiaryError = e;
	}

	const sources = buildSources({
		monsters,
		monsterSources,
		lists: {class: out.class, subclass: out.subclass, race: out.race.concat(out.subrace), background: out.background, feat: out.feat, optionalfeature: out.optionalfeature, spell: out.spell, item: out.item.concat(out.baseitem)},
		variants: out.magicvariant,
		conditions: out.condition,
		books: books?.book,
		adventures: adventures?.adventure,
		brews,
	});

	// What the engine cannot find in the data any more. The app shows it, because the sheet would only be empty there.
	// An empty list stands alone: a check of its entries has nothing to say.
	const missing = [...emptyLists.map(({kind}) => ({what: `list.${kind}`, rules: []})), ...missingCoreValues(out, sources)];
	if (missing.length) log(`The format of the 5etools data has changed. Not found: ${missing.map(m => m.what).join(", ")}`);

	const images = buildImageIndex({
		race: [...(fluffRaces?.raceFluff || []), ...brewFluff("raceFluff"), ...brewFluff("subraceFluff")],
		background: [...(fluffBackgrounds?.backgroundFluff || []), ...brewFluff("backgroundFluff")],
		feat: [...(fluffFeats?.featFluff || []), ...brewFluff("featFluff")],
		item: [...(fluffItems?.itemFluff || []), ...brewFluff("itemFluff")],
		optionalfeature: [...(fluffOptfeats?.optionalfeatureFluff || []), ...brewFluff("optionalfeatureFluff")],
		class: [...fluffClassFiles.flatMap(f => f.classFluff || []), ...brewFluff("classFluff")],
		subclass: [...fluffClassFiles.flatMap(f => f.subclassFluff || []), ...brewFluff("subclassFluff")],
		spell: [...fluffSpellFiles.flatMap(f => f.spellFluff || []), ...brewFluff("spellFluff")],
	}, {race: [...raw.race, ...raw.subrace], background: raw.background, feat: raw.feat, item: [...raw.item, ...raw.baseitem], optionalfeature: raw.optionalfeature, class: raw.class, subclass: raw.subclass, spell: raw.spell});
	const nameTables = (names?.name || []).map(n => ({
		name: n.name,
		source: n.source,
		tables: (n.tables || []).map(t => ({option: t.option, table: (t.table || []).map(r => ({min: r.min, max: r.max ?? r.min, result: r.result}))})),
	}));
	// The 2024 Dungeon Master's Guide rule "Creating a Background" is not a data entry: add it as one.
	if (Array.isArray(out.background) && !out.background.some(b => lc(b.name) === "custom background" && lc(b.source) === "xdmg")) out.background.push(customBackground2024());

	// The admin's global content policy: blocked sources and entries never reach the clients.
	const policy = normaliseContentPolicy(contentPolicy);
	const blockedItems = blockedFinishedItems(out, policy);
	const removed = applyContentPolicy(out, policy);
	for (const src of sources) src.blocked = !policy.allowSource(src.id);
	if (removed) log(`Content policy: ${removed} entries hidden`);
	// Pictures of blocked entries go too.
	for (const key of Object.keys(images)) {
		const [kind, name, source] = key.split("|");
		const blocked = policy.blocks(kind, {name, source}) || (kind === "item" && policy.blocks("baseitem", {name, source})) || (kind === "race" && policy.blocksBaseRace(name, source));
		if (!policy.allowSource(source) || blocked) delete images[key];
	}

	const typeNames = new Map(brews.flatMap(b => Object.entries(b.data?._meta?.optionalFeatureTypes || {})).filter(([, label]) => typeof label === "string"));
	if (typeNames.size) out.optionalfeature = (out.optionalfeature || []).map(of => (Array.isArray(of.featureType) && of.featureType.some(x => typeNames.has(x)) ? {...of, _typeNames: of.featureType.map(x => typeNames.get(x) || x)} : of));

	const bundle = {
		meta: {builtAt: new Date().toISOString(), warnings: warnings.slice(0, 200), missing, brews: brews.map(b => ({id: b.id, name: b.name})), contentPolicy: {mode: policy.mode, sources: policy.sources.length, entities: policy.entities.length}},
		sources,
		images,
		names: nameTables,
		levelXp: levelXp({xphb: bookXphb, phb: bookPhb}),
		life: life ? {lifeClass: life.lifeClass || [], lifeBackground: life.lifeBackground || [], lifeTrinket: life.lifeTrinket || []} : null,
		...out,
	};
	const {json, gzip, etag} = precompressed(JSON.stringify(bundle));
	log(`Compendium built: ${(json.length / 1e6).toFixed(1)} MB (${(gzip.length / 1e6).toFixed(1)} MB gzip), ${warnings.length} warnings, ${Date.now() - t0} ms`);

	// Monsters for the initiative tracker (server-side search only).
	let monsterIndex = [];
	let monsterStats = [];
	const rawMonsters = new Map(); // key -> the raw entry, for the filters of the monster browser
	try {
		if (bestiaryError) throw bestiaryError;
		const allowed = monsters.filter(m => m?.source && policy.allowSource(m.source) && !policy.blocks("monster", m));
		monsterIndex = buildMonsterIndex(allowed);
		// Stat blocks for companion cards and Wild Shape forms (served one by one, never in the bundle).
		for (const m of allowed) if (m.name) rawMonsters.set(entKey(m.name, m.source), m);
		monsterStats = allowed.filter(m => m?.name && m?.source).map(m => buildMonsterStat(m, entKey(m.name, m.source))).filter(Boolean);
		log(`Bestiary: ${monsterIndex.length} monsters indexed`);
	} catch (e) {
		warnings.push(`Bestiary not loaded: ${e.message}`);
	}

	// The monster browser gets this list in one request.
	const monsterList = precompressed(JSON.stringify(monsterListAnswer(monsterIndex, rawMonsters)));

	// The tables of the encounter planner and the loot generator. A copy of the data without the books has none.
	let gameTables = {};
	try {
		gameTables = buildGameTables({xdmg: bookXdmg, dmg: bookDmg, xmm: bookXmm, loot, itemGroups: raw.itemGroup}, {...policy, blocks: (kind, e) => policy.blocks(kind, e) || (kind === "item" && blockedItems.has(idNameSource(e)))});
	} catch (e) {
		warnings.push(`Encounter and loot tables not loaded: ${e.message}`);
	}
	gameTables = precompressed(JSON.stringify({tables: gameTables}));

	// The image endpoint serves only pictures that the served data refers to.
	const imagePaths = new Set();
	for (const list of Object.values(images)) for (const p of list) imagePaths.add(p);
	collectImagePaths(out, imagePaths);
	for (const m of monsterIndex) if (m.token) imagePaths.add(m.token);

	return {bundle, json, gzip, etag, sources, monsterIndex, monsterStats, monsterList, gameTables, imagePaths: [...imagePaths], imageUrls: [...brewImages.urls], warnings, report, officialCounts};
}

/** An answer that is compressed once per build, with an ETag for the browser cache. */
function precompressed (json) {
	return {json, gzip: zlib.gzipSync(json, {level: 9}), etag: `"${crypto.createHash("sha256").update(json).digest("base64url").slice(0, 32)}"`};
}

// ---------------------------------------------------------------------------------------------
// Global content policy (admin): like the 5etools block list.

export const POLICY_KINDS = ["class", "subclass", "race", "background", "feat", "optionalfeature", "spell", "item", "baseitem", "monster"];

export function normaliseContentPolicy (p) {
	const mode = p?.mode === "whitelist" ? "whitelist" : "blacklist";
	const sources = Array.isArray(p?.sources) ? [...new Set(p.sources.filter(x => typeof x === "string" && x.length <= 80).map(lc))].slice(0, 2000) : [];
	const entities = Array.isArray(p?.entities)
		? p.entities.filter(e => e && POLICY_KINDS.includes(e.kind) && typeof e.name === "string" && typeof e.source === "string").slice(0, 5000)
			.map(e => ({kind: e.kind, name: e.name.slice(0, 200), source: e.source.slice(0, 80)}))
		: [];
	const srcSet = new Set(sources);
	const entSet = new Set(entities.map(e => `${e.kind}|${lc(e.name)}|${lc(e.source)}`));
	return {
		mode, sources, entities,
		// An empty allow list would hide everything; it means "no policy" until sources are chosen.
		allowSource: src => (mode === "whitelist" ? !srcSet.size || srcSet.has(lc(src)) : !srcSet.has(lc(src))),
		// Like 5etools, a block of the kind "item" also counts for a base item, such as a longsword.
		blocks: (kind, e) => [kind, ...(kind === "baseitem" ? ["item"] : [])].some(k => entSet.has(`${k}|${lc(e.name)}|${lc(e.source)}`)),
		// "Elf (High)" or "Elf; High Elf Lineage" belong to a blocked "Elf".
		blocksBaseRace: (name, source) => {
			const base = String(name).split(/ \(|; /)[0];
			return base !== name && entSet.has(`race|${lc(base)}|${lc(source)}`);
		},
	};
}

/** Paths of internal images ({type: "image", href: {type: "internal", path}}) anywhere in the data. */
function collectImagePaths (root, out) {
	const stack = [root];
	while (stack.length) {
		const v = stack.pop();
		if (!v || typeof v !== "object") continue;
		if (Array.isArray(v)) {
			for (const x of v) if (x && typeof x === "object") stack.push(x);
			continue;
		}
		const href = v.href;
		if (href && href.type === "internal" && typeof href.path === "string" && href.path.length <= 300) out.add(href.path);
		for (const x of Object.values(v)) if (x && typeof x === "object") stack.push(x);
	}
	return out;
}

/** Whether the admin blocked this magic variant: as an item, by its name and one of its sources. */
const blocksVariant = (policy, v) => [v.source, v.inherits?.source].some(source => typeof source === "string" && policy.blocks("item", {name: v.name, source}));

/** The rules version of a book with treasure tables. Its variants only make items from the base items of this version. */
const RULESET_OF_BOOK = new Map([["xdmg", ["2024"]], ["dmg", ["2014"]]]);

/**
 * The finished items that nothing can make any more because the admin blocked the magic variant or the base item, such as
 * "+1 shield|xdmg". The tables of the books name such items, and the bundle has no entry for them.
 */
function blockedFinishedItems ({magicvariant, baseitem, item}, policy) {
	const idx = {baseitems: new Map(baseitem.map((b, i) => [i, b]))};
	const blockedBases = new Set(baseitem.filter(b => policy.blocks("baseitem", b) || (typeof b.source === "string" && !policy.allowSource(b.source))));
	const blockedVariants = new Set(magicvariant.filter(v => blocksVariant(policy, v)));
	const [blocked, left] = [new Set(), new Set(item.map(idNameSource))];
	if (!blockedBases.size && !blockedVariants.size) return blocked;
	for (const v of magicvariant) {
		const source = lc(v.inherits?.source);
		for (const base of (RULESET_OF_BOOK.get(source) || ["2014", "2024"]).flatMap(ruleset => basesFor(idx, v, ruleset))) {
			(blockedVariants.has(v) || blockedBases.has(base) ? blocked : left).add(`${lc(variantName(base, v))}|${source}`);
		}
	}
	return new Set([...blocked].filter(form => !left.has(form)));
}

/** Remove blocked entries from the bundle lists. Returns the number of removed entries. */
function applyContentPolicy (out, policy) {
	if (!policy.sources.length && !policy.entities.length) return 0;
	let removed = 0;
	for (const [prop, list] of Object.entries(out)) {
		if (!Array.isArray(list)) continue;
		const kind = prop === "subrace" ? "race" : prop === "itemGroup" ? "item" : prop;
		const kept = list.filter(e => {
			if (!e || typeof e !== "object") return true;
			// A magic variant can name two sources. The item shows the one in `inherits`.
			if (kind === "magicvariant" && ((typeof e.inherits?.source === "string" && !policy.allowSource(e.inherits.source)) || blocksVariant(policy, e))) return false;
			if (typeof e.source !== "string") return true;
			if (!policy.allowSource(e.source)) return false;
			if (policy.blocks(kind, e)) return false;
			// A blocked base species also hides its subraces and lineages.
			if (kind === "race" && (e._baseName || e._versionOf) && policy.blocks("race", {name: e._baseName || String(e._versionOf).split("|")[0], source: e._baseSource || String(e._versionOf).split("|")[1] || e.source})) return false;
			return true;
		});
		removed += list.length - kept.length;
		out[prop] = kept;
	}
	return removed;
}

function customBackground2024 () {
	const all = ["str", "dex", "con", "int", "wis", "cha"];
	return {
		name: "Custom Background",
		source: "XDMG",
		edition: "one",
		_custom: true,
		ability: [{choose: {weighted: {from: all, weights: [2, 1]}}}, {choose: {weighted: {from: all, weights: [1, 1, 1]}}}],
		feats: [{anyFromCategory: {category: ["O"], count: 1}}],
		skillProficiencies: [{any: 2}],
		toolProficiencies: [{any: 1}],
		startingEquipment: [{_: [{value: 5000}]}],
		entries: [
			"Build your own background, following the Dungeon Master's Guide (2024), with your Dungeon Master's approval.",
			{type: "list", style: "list-hang-notitle", items: [
				{type: "item", name: "Ability Scores:", entry: "Choose three abilities. Increase one by 2 and another by 1, or all three by 1."},
				{type: "item", name: "Feat:", entry: "One Origin feat of your choice."},
				{type: "item", name: "Skill Proficiencies:", entry: "Two skills of your choice."},
				{type: "item", name: "Tool Proficiency:", entry: "One tool of your choice."},
				{type: "item", name: "Equipment:", entry: "Equipment worth 50 GP from the equipment lists (no Martial weapons or armor). Unspent money stays with you."},
			]},
		],
	};
}

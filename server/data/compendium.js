// Builds the normalised "compendium" bundle sent to clients from raw 5etools data + homebrew.
// The bundle keeps the native 5etools entity format (so the rules engine stays portable),
// but with `_copy`, `_versions` and subraces already resolved and unneeded fields stripped.

import crypto from "node:crypto";
import zlib from "node:zlib";
import {resolveCopies, expandVersions} from "./copy.js";
import {nameSource, strip} from "./entries.js";
import {allowedImages, applyContentPolicy, blockedFinishedItems, normaliseContentPolicy} from "./content-policy.js";
import {HomebrewEntries} from "./homebrew-entries.js";
import {BrewImages} from "./brew-images.js";
import {buildImageIndex, imagePathsIn} from "./image-index.js";
import {buildMonsterIndex} from "./monster-index.js";
import {buildMonsterStat, monsterListAnswer} from "./monster-stat.js";
import {monsterAverages} from "./monster-averages.js";
import {buildGameTables, levelXp} from "./game-tables.js";
import {buildSources} from "./source-list.js";
import {buildSpecies, weighted} from "./species-lists.js";
import {linkSpells} from "./spell-classes.js";
import {readSourceColors} from "../../shared/source-colors.js";
import {SOURCE_NAMES} from "../../shared/source-names.js";
import {entKey, lc} from "../../shared/util.js";
import {missingCoreValues} from "../../shared/engine/core-values.js";
import {checkData} from "../../shared/engine/data-check.js";
import {sourceOf} from "../../shared/engine/data-index.js";

// --- The files -------------------------------------------------------------------------------------

/** The lists that a character needs, with their file in the 5etools data. An empty one means that the format changed. */
export const NEEDED_LISTS = {
	class: "class/*.json", subclass: "class/*.json", classFeature: "class/*.json", subclassFeature: "class/*.json",
	spell: "spells/*.json", race: "races.json", background: "backgrounds.json", feat: "feats.json",
	optionalfeature: "optionalfeatures.json", item: "items.json", baseitem: "items-base.json",
};

const needed = file => loader => loader.loadJson(file);
const optional = file => loader => loader.loadJson(file, {optional: true});
const fluffOf = folder => loader => loader.loadIndexed(folder, "fluff-index.json").catch(() => []);

/** What the build reads, with the names that it has below. */
const FILES = {
	classes: loader => loader.loadIndexed("class"),
	spells: loader => loader.loadIndexed("spells"),
	races: needed("races.json"),
	backgrounds: needed("backgrounds.json"),
	feats: needed("feats.json"),
	optionalfeatures: needed("optionalfeatures.json"),
	items: needed("items.json"),
	itemsBase: needed("items-base.json"),
	magicvariants: optional("magicvariants.json"),
	languages: optional("languages.json"),
	skills: optional("skills.json"),
	conditions: optional("conditionsdiseases.json"),
	senses: optional("senses.json"),
	books: optional("books.json"),
	adventures: optional("adventures.json"),
	spellLookup: optional("generated/gendata-spell-source-lookup.json"),
	names: optional("names.json"),
	life: optional("life.json"),
	fluffRaces: optional("fluff-races.json"),
	fluffBackgrounds: optional("fluff-backgrounds.json"),
	fluffFeats: optional("fluff-feats.json"),
	fluffItems: optional("fluff-items.json"),
	fluffOptionalfeatures: optional("fluff-optionalfeatures.json"),
	fluffClasses: fluffOf("class"),
	fluffSpells: fluffOf("spells"),
	bestiary: loader => loader.loadIndexed("bestiary").catch(e => ({error: e})),
	monsterTemplates: optional("bestiary/template.json"),
	actions: optional("actions.json"),
	loot: optional("loot.json"),
	bookXdmg: optional("book/book-xdmg.json"),
	bookDmg: optional("book/book-dmg.json"),
	bookXmm: optional("book/book-xmm.json"),
	bookXphb: optional("book/book-xphb.json"),
	bookPhb: optional("book/book-phb.json"),
	styles: loader => loader.loadStyles(),
};

async function loadFiles (loader) {
	const files = await Promise.all(Object.values(FILES).map(load => load(loader)));
	return Object.fromEntries(Object.keys(FILES).map((name, i) => [name, files[i]]));
}

/** The lists of the official data by kind, as the files have them. */
function officialLists (files) {
	const {classes, items, itemsBase, conditions} = files;
	const lists = {
		class: classes.map(f => f.class),
		subclass: classes.map(f => f.subclass),
		classFeature: classes.map(f => f.classFeature),
		subclassFeature: classes.map(f => f.subclassFeature),
		race: [files.races?.race],
		subrace: [files.races?.subrace],
		background: [files.backgrounds?.background],
		feat: [files.feats?.feat],
		optionalfeature: [files.optionalfeatures?.optionalfeature],
		spell: files.spells.map(f => f.spell),
		item: [items?.item],
		baseitem: [itemsBase?.baseitem],
		// Item groups ("Druidic Focus", "Holy Symbol"): starting equipment names them; the player picks one item.
		itemGroup: [items?.itemGroup],
		magicvariant: [files.magicvariants?.magicvariant],
		itemProperty: [itemsBase?.itemProperty],
		itemType: [itemsBase?.itemType],
		itemMastery: [itemsBase?.itemMastery],
		language: [files.languages?.language],
		condition: [conditions?.condition],
		status: [conditions?.status],
		disease: [conditions?.disease],
		sense: [files.senses?.sense],
		skill: [files.skills?.skill],
		action: [files.actions?.action],
	};
	const isEntry = e => e && typeof e === "object";
	return mapLists(lists, parts => parts.filter(Array.isArray).flat().filter(isEntry));
}

const mapLists = (lists, change) => Object.fromEntries(Object.entries(lists).map(([kind, list]) => [kind, change(list, kind)]));

/** All sources that count as official, in lower case: the known ones and the ones of the loaded data. */
function officialSources (lists, {books, adventures}) {
	const ids = [
		...Object.keys(SOURCE_NAMES),
		...Object.entries(lists).flatMap(([kind, list]) => list.map(e => sourceOf(kind, e))),
		...[...(books?.book || []), ...(adventures?.adventure || [])].map(b => b?.id),
	];
	return new Set(ids.filter(id => typeof id === "string").map(lc));
}

// --- Copies, versions and links ----------------------------------------------------------------------

const keyOf = (...parts) => parts.map(lc).join("|");
const subclassKey = e => keyOf(e.className, e.classSource || "PHB", e.shortName, e.source);
const classFeatureKey = e => keyOf(e.name, e.className, e.classSource, e.level, e.source);
const subclassFeatureKey = e => keyOf(e.name, e.className, e.classSource, e.subclassShortName, e.subclassSource, e.level, e.source);
const subraceKey = e => keyOf(e.name, e.source, e.raceName, e.raceSource);
const variantKey = e => keyOf(e.name, sourceOf("magicvariant", e));

/** The key of an entry, and of what its `_copy` names. All other kinds have `nameSource`. */
const COPY_KEYS = new Map(Object.entries({
	subclass: subclassKey, classFeature: classFeatureKey, subclassFeature: subclassFeatureKey, subrace: subraceKey,
}));

/** The entries of a kind after their `_copy`. A homebrew entry keeps its mark and its source: a copy can bring the ones of its origin. */
function withoutCopies (list, kind, warnings, creatures = null) {
	const key = COPY_KEYS.get(kind) || nameSource;
	return resolveCopies(list, key, key, warnings, creatures).map((e, i) => {
		const {_brew, source} = list[i];
		return _brew && e !== list[i] ? {...e, _brew, source} : e;
	});
}

/**
 * The magic variants after their `_copy`. Each one keeps its own name and source, because the `inherits` of the other
 * variant names the source of that one. Characters store the key, and homebrew never gets an entry in an official source.
 */
function resolveVariants (list, warnings) {
	return resolveCopies(list, variantKey, nameSource, warnings).map((variant, i) => {
		const raw = list[i];
		if (!raw._copy) return variant;
		const kept = {...variant, name: raw.name, source: raw.source};
		if (raw.source === undefined) delete kept.source;
		if (raw._brew) kept._brew = raw._brew;
		const {inherits} = variant;
		if (inherits && typeof inherits === "object" && !Array.isArray(inherits)) kept.inherits = {...inherits, source: raw.inherits?.source || raw.source};
		return kept;
	});
}

/** The entries without `_versions`, and behind them the versions, such as "Magic Initiate; Wizard". */
function withVersions (list, homebrew, warnings) {
	const versions = list.flatMap(ent => expandVersions(ent, warnings).map(version => homebrew.markLike(version, ent)));
	return [...list.map(({_versions, ...ent}) => ent), ...versions];
}

const COPIED = [
	"class", "subclass", "classFeature", "subclassFeature",
	"background", "feat", "optionalfeature", "spell", "item", "baseitem", "itemGroup", "language", "condition", "status", "disease", "sense", "skill", "action",
];

/** The lists as the bundle has them, before the check of the data. */
function resolveLists (raw, {homebrew, spellLookup, warnings}) {
	const lists = {};
	for (const kind of COPIED) lists[kind] = withoutCopies(raw[kind], kind, warnings);
	for (const kind of ["feat", "background", "optionalfeature"]) lists[kind] = withVersions(lists[kind], homebrew, warnings);
	lists.itemProperty = raw.itemProperty;
	lists.itemType = raw.itemType;
	lists.itemMastery = raw.itemMastery;
	lists.magicvariant = resolveVariants(raw.magicvariant, warnings);
	const [races, subraces] = ["race", "subrace"].map(kind => withoutCopies(raw[kind], kind, warnings));
	Object.assign(lists, buildSpecies(races, subraces, {markLike: (child, parent) => homebrew.markLike(child, parent), warnings}));
	return mapLists({...lists, ...linkSpells(lists, spellLookup)}, list => list.map(strip));
}

// --- What the build says about the data ----------------------------------------------------------------

/** The report of the data check, with the empty lists of the official data and the homebrew files that are out. */
function fullReport ({official, brews}, emptyLists, clashes) {
	const missing = emptyLists.map(kind => ({code: "list", kind, field: NEEDED_LISTS[kind], n: 1, names: []}));
	const unused = [...clashes].map(([id, source]) => {
		const row = {code: "clash", kind: "", field: "source", value: source, n: 1, names: []};
		return [id, {total: 1, rows: [row]}];
	});
	return {
		official: {total: official.total + missing.length, rows: [...missing, ...official.rows]},
		brews: Object.fromEntries([...Object.entries(brews), ...unused]),
	};
}

function logFindings ({official, brews}, log) {
	const found = official.total + Object.values(brews).reduce((n, b) => n + b.total, 0);
	if (found) log(`Data check: ${found} findings (${official.total} in the 5etools data)`);
}

// --- Parts of the bundle ---------------------------------------------------------------------------------

/** The pictures of all entries, from the fluff files and from homebrew. */
function imagesOf (files, homebrew, raw) {
	const fluff = {
		race: [...(files.fluffRaces?.raceFluff || []), ...homebrew.fluff("raceFluff"), ...homebrew.fluff("subraceFluff")],
		background: [...(files.fluffBackgrounds?.backgroundFluff || []), ...homebrew.fluff("backgroundFluff")],
		feat: [...(files.fluffFeats?.featFluff || []), ...homebrew.fluff("featFluff")],
		item: [...(files.fluffItems?.itemFluff || []), ...homebrew.fluff("itemFluff")],
		optionalfeature: [...(files.fluffOptionalfeatures?.optionalfeatureFluff || []), ...homebrew.fluff("optionalfeatureFluff")],
		class: [...files.fluffClasses.flatMap(f => f.classFluff || []), ...homebrew.fluff("classFluff")],
		subclass: [...files.fluffClasses.flatMap(f => f.subclassFluff || []), ...homebrew.fluff("subclassFluff")],
		spell: [...files.fluffSpells.flatMap(f => f.spellFluff || []), ...homebrew.fluff("spellFluff")],
	};
	return buildImageIndex(fluff, {
		race: [...raw.race, ...raw.subrace],
		background: raw.background,
		feat: raw.feat,
		item: [...raw.item, ...raw.baseitem],
		optionalfeature: raw.optionalfeature,
		class: raw.class,
		subclass: raw.subclass,
		spell: raw.spell,
	});
}

/** The tables for the random names. */
function nameTables (names) {
	const row = r => ({min: r.min, max: r.max ?? r.min, result: r.result});
	return (names?.name || []).map(n => ({
		name: n.name,
		source: n.source,
		tables: (n.tables || []).map(t => ({option: t.option, table: (t.table || []).map(row)})),
	}));
}

/** The tables for a random life. */
function lifeTables (life) {
	return life ? {lifeClass: life.lifeClass || [], lifeBackground: life.lifeBackground || [], lifeTrinket: life.lifeTrinket || []} : null;
}

/** The 2024 Dungeon Master's Guide rule "Creating a Background" is not a data entry: add it as one. */
function withCustomBackground (backgrounds) {
	const isThere = backgrounds.some(b => lc(b.name) === "custom background" && lc(b.source) === "xdmg");
	return isThere ? backgrounds : [...backgrounds, customBackground2024()];
}

function customBackground2024 () {
	return {
		name: "Custom Background",
		source: "XDMG",
		edition: "one",
		_custom: true,
		ability: [weighted([2, 1]), weighted([1, 1, 1])],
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
				{
					type: "item", name: "Equipment:",
					entry: "Equipment worth 50 GP from the equipment lists (no Martial weapons or armor). Unspent money stays with you.",
				},
			]},
		],
	};
}

/** The optional features with the names that homebrew gives to its own types of them. */
function withTypeNames (features, brews) {
	const names = new Map(brews.flatMap(b => Object.entries(b.data?._meta?.optionalFeatureTypes || {})).filter(([, label]) => typeof label === "string"));
	const isNamed = of => Array.isArray(of.featureType) && of.featureType.some(type => names.has(type));
	return features.map(of => (isNamed(of) ? {...of, _typeNames: of.featureType.map(type => names.get(type) || type)} : of));
}

// --- Monsters and tables: they are not in the bundle -------------------------------------------------------

/** All monsters after their `_copy`, or the reason why there are none: {monsters, error}. */
function readBestiary (files, templateFile, homebrew) {
	try {
		if (files?.error) throw files.error;
		const raw = [...files.flatMap(f => f.monster || []), ...homebrew.entries("monster")];
		// Official templates come last: homebrew cannot replace one.
		const allTemplates = withoutCopies([...homebrew.entries("monsterTemplate"), ...templateFile?.monsterTemplate || []], "monsterTemplate", []);
		const templates = new Map(allTemplates.map(t => [entKey(t.name, t.source), t]));
		return {monsters: withoutCopies(raw, "monster", [], {templates}), error: null};
	} catch (error) {
		return {monsters: [], error};
	}
}

/**
 * The monsters that the policy allows: {index, stats, raws}. `index` is for the search, `stats` has the stat blocks for
 * companion cards and Wild Shape forms (served one by one), and `raws` maps the key of a monster to its raw entry.
 */
function allowedMonsters ({monsters, error}, policy, {log, warnings}) {
	const out = {index: [], stats: [], raws: new Map()};
	try {
		if (error) throw error;
		const allowed = monsters.filter(m => m?.source && policy.allowSource(m.source) && !policy.blocks("monster", m));
		out.index = buildMonsterIndex(allowed);
		const named = allowed.filter(m => m.name);
		for (const m of named) out.raws.set(entKey(m.name, m.source), m);
		out.stats = named.map(m => buildMonsterStat(m, entKey(m.name, m.source))).filter(Boolean);
		log(`Bestiary: ${out.index.length} monsters indexed`);
	} catch (e) {
		warnings.push(`Bestiary not loaded: ${e.message}`);
	}
	return out;
}

/** The tables of the encounter planner and the loot generator. A copy of the data without the books has none. */
function gameTablesOf (files, {itemGroups, monsterStats, sources, policy, blockedItems, warnings}) {
	const {bookXdmg: xdmg, bookDmg: dmg, bookXmm: xmm, loot} = files;
	const blocks = (kind, e) => policy.blocks(kind, e) || (kind === "item" && blockedItems.has(nameSource(e)));
	let tables = {};
	try {
		tables = buildGameTables({xdmg, dmg, xmm, loot, itemGroups}, {...policy, blocks});
	} catch (e) {
		warnings.push(`Encounter and loot tables not loaded: ${e.message}`);
	}
	try {
		tables = {...tables, monsterAverages: monsterAverages(monsterStats, sources)};
	} catch (e) {
		warnings.push(`Averages of the monsters not computed: ${e.message}`);
	}
	return tables;
}

// --- Main ------------------------------------------------------------------------------------------

/** An answer that is compressed once per build, with an ETag for the browser cache. */
function precompressed (json) {
	const hash = crypto.createHash("sha256").update(json).digest("base64url").slice(0, 32);
	return {json, gzip: zlib.gzipSync(json, {level: 9}), etag: `"${hash}"`};
}

const megabytes = bytes => `${(bytes.length / 1e6).toFixed(1)} MB`;

/**
 * @param {import("./loader.js").DataLoader} loader
 * @param {{id: string, name: string, data: object}[]} brews validated homebrew documents
 * `onPhase("process")` says that all files are loaded: the build worker applies a time budget to the rest. `monsterSources`
 * are the sources of a bestiary that `loader` leaves out. The source list still names them.
 */
export async function buildCompendium (loader, brews = [], log = () => {}, options = {}) {
	const {onPhase = () => {}, contentPolicy = null, imageHosts = [], monsterSources = []} = options;
	const warnings = [];
	const start = Date.now();
	const files = await loadFiles(loader);
	log(`5etools data loaded (${Date.now() - start} ms)`);
	onPhase("process");

	const official = officialLists(files);
	const officialCounts = Object.fromEntries(Object.keys(NEEDED_LISTS).map(kind => [kind, official[kind].length]));
	const homebrew = new HomebrewEntries(brews, officialSources(official, files));
	for (const {id, name} of brews) {
		if (homebrew.clashes.has(id)) warnings.push(`Homebrew "${name}" ignored: source "${homebrew.clashes.get(id)}" collides with an official source`);
	}
	const brewImages = new BrewImages(imageHosts);
	for (const file of homebrew.files) brewImages.localize(file.data);
	const raw = mapLists(official, (list, kind) => list.concat(homebrew.entries(kind)));

	// Repair or take out what the engine cannot read. This is before the content policy, so a blocked entry is not missing.
	const resolved = resolveLists(raw, {homebrew, spellLookup: files.spellLookup, warnings});
	const {lists: checked, report: findings} = checkData(resolved);
	const all = {...resolved, ...checked};
	const emptyLists = Object.keys(NEEDED_LISTS).filter(kind => !officialCounts[kind]);
	const report = fullReport(findings, emptyLists, homebrew.clashes);
	logFindings(report, log);

	// The bestiary is no part of the bundle, but its sources belong in the source list.
	const bestiary = readBestiary(files.bestiary, files.monsterTemplates, homebrew);
	const {subclass, background, feat, optionalfeature, spell} = all;
	const allSources = buildSources({
		lists: {class: all.class, subclass, race: all.race.concat(all.subrace), background, feat, optionalfeature, spell, item: all.item.concat(all.baseitem)},
		variants: all.magicvariant,
		conditions: all.condition,
		monsters: bestiary.monsters,
		monsterSources,
		books: files.books?.book,
		adventures: files.adventures?.adventure,
		brews: homebrew.files,
		colors: readSourceColors(files.styles),
	});

	// What the engine cannot find in the data any more. The app shows it, because the sheet would only be empty there.
	// An empty list stands alone: a check of its entries has nothing to say.
	const missing = [...emptyLists.map(kind => ({what: `list.${kind}`, rules: []})), ...missingCoreValues(all, allSources)];
	if (missing.length) log(`The format of the 5etools data has changed. Not found: ${missing.map(m => m.what).join(", ")}`);

	// The admin's global content policy: blocked sources and entries never reach the clients. Their pictures go too.
	const policy = normaliseContentPolicy(contentPolicy);
	const blockedItems = blockedFinishedItems(all, policy);
	const {lists, removed} = applyContentPolicy({...all, background: withCustomBackground(all.background)}, policy);
	const sources = allSources.map(src => ({...src, blocked: !policy.allowSource(src.id)}));
	if (removed) log(`Content policy: ${removed} entries hidden`);
	const images = allowedImages(imagesOf(files, homebrew, raw), policy);

	const bundle = {
		meta: {
			builtAt: new Date().toISOString(),
			warnings: warnings.slice(0, 200),
			missing,
			brews: homebrew.files.map(b => ({id: b.id, name: b.name})),
			contentPolicy: {mode: policy.mode, sources: policy.sources.length, entities: policy.entities.length},
		},
		sources,
		images,
		names: nameTables(files.names),
		levelXp: levelXp({xphb: files.bookXphb, phb: files.bookPhb}),
		life: lifeTables(files.life),
		...lists,
		optionalfeature: withTypeNames(lists.optionalfeature, homebrew.files),
	};
	const {json, gzip, etag} = precompressed(JSON.stringify(bundle));
	log(`Compendium built: ${megabytes(json)} (${megabytes(gzip)} gzip), ${warnings.length} warnings, ${Date.now() - start} ms`);

	const {index: monsterIndex, stats: monsterStats, raws} = allowedMonsters(bestiary, policy, {log, warnings});
	const tables = gameTablesOf(files, {itemGroups: raw.itemGroup, monsterStats, sources, policy, blockedItems, warnings});
	const tokens = monsterIndex.map(m => m.token).filter(Boolean);
	return {
		bundle, json, gzip, etag, sources, monsterIndex, monsterStats,
		// The monster browser gets this list in one request.
		monsterList: precompressed(JSON.stringify(monsterListAnswer(monsterIndex, raws, tables.xp))),
		gameTables: precompressed(JSON.stringify({tables})),
		// The image endpoint serves only pictures that the served data refers to.
		imagePaths: [...new Set([...Object.values(images).flat(), ...imagePathsIn(lists), ...tokens])],
		imageUrls: [...brewImages.urls],
		warnings, report, officialCounts,
	};
}

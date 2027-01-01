// The list of the sources of a build: the books and the homebrew files that the entries of the data name.

import {sourceOf} from "../../shared/engine/data-index.js";
import {markedVersion} from "../../shared/engine/rules-version.js";
import {colorsOfSource} from "../../shared/source-colors.js";
import {SOURCE_ABBREVIATIONS, SOURCE_NAMES} from "../../shared/source-names.js";
import {lc} from "../../shared/util.js";

const GROUPS = {__proto__: null, core: 0, supplement: 1, setting: 2, "supplement-alt": 3, adventure: 4, ua: 5, other: 6, homebrew: 7};
/** A book from this day on is one of the 2024 rules. */
const FIRST_2024 = "2024-09-01";

/** The tables have another case for some ids. Only their own keys count. */
const known = (table, id) => table[Object.keys(table).find(k => lc(k) === id)];

/** What the books and the adventures of the data say about their sources: id -> {name, group, published}. */
function bookInfo (books, adventures) {
	const info = new Map();
	for (const b of books || []) info.set(lc(b.id), {name: b.name, group: b.group || "supplement", published: b.published || null});
	for (const a of adventures || []) info.set(lc(a.id), {name: a.name, group: "adventure", published: a.published || null});
	return info;
}

const EDITION_OF_FILE = new Map([["one", "2024"], ["classic", "2014"]]);

/** What the homebrew files say about their sources: id -> {name, abbreviation, brewId, year, authors, colors}. */
function brewInfo (brews) {
	const info = new Map();
	for (const brew of brews) {
		const meta = brew.data?._meta;
		for (const s of meta?.sources || []) {
			if (typeof s?.json !== "string") continue;
			info.set(lc(s.json), {
				name: String(s.full || s.json).slice(0, 200),
				abbreviation: String(s.abbreviation || s.json).slice(0, 40),
				brewId: brew.id,
				year: EDITION_OF_FILE.get(meta.edition) || null,
				colors: s.color || s.colorNight ? {day: s.color, night: s.colorNight} : null,
				authors: Array.isArray(s.authors) ? s.authors.slice(0, 10).map(String) : [],
			});
		}
	}
	return info;
}

/** How many entries each source has: id -> {id, counts by kind, editions, monstersOnly}. The keys are in lower case. */
function countEntries ({lists, variants, conditions, monsters, monsterSources, isBrew}) {
	const stats = new Map();
	const start = (id, more = {}) => {
		const stat = {id, counts: {}, editions: {2014: 0, 2024: 0}, ...more};
		stats.set(lc(id), stat);
		return stat;
	};
	const add = (type, list) => {
		for (const ent of list) {
			const source = sourceOf(type, ent);
			if (!source) continue;
			const stat = stats.get(lc(source)) || start(String(source));
			stat.counts[type] = (stat.counts[type] || 0) + 1;
			const edition = markedVersion(ent);
			if (edition) stat.editions[edition]++;
		}
	};
	const isNew = (type, ent) => !stats.has(lc(sourceOf(type, ent)));
	for (const [type, list] of Object.entries(lists)) add(type, list);
	// A source with magic variants only is listed too, as one with monsters only.
	add("magicvariant", variants.filter(v => isNew("magicvariant", v)));
	// Homebrew can have conditions only. Without its source in the list, nobody could allow it or switch it off.
	add("condition", conditions.filter(c => isBrew(sourceOf("condition", c)) && isNew("condition", c)));
	// A source with monsters only is listed too: otherwise no block and no import could reach its monsters.
	for (const m of monsters) {
		if (typeof m?.source !== "string" || !m.source) continue;
		const stat = stats.get(lc(m.source)) || start(m.source, {counts: {monster: 0}, monstersOnly: true});
		if (stat.monstersOnly) stat.counts.monster++;
	}
	for (const id of monsterSources) if (!stats.has(lc(id))) start(id, {monstersOnly: true});
	return stats;
}

/** The rules version of a source. What its entries say counts before the day of the book or the year of the homebrew file. */
function sourceEdition ({editions}, published, brew) {
	const [has2014, has2024] = [editions[2014] > 0, editions[2024] > 0];
	if (has2014 && has2024) return "both";
	if (has2024) return "2024";
	if (has2014) return "2014";
	if (!brew && published) return published >= FIRST_2024 ? "2024" : "2014";
	return brew?.year || null;
}

function groupOf (key, book, brew) {
	if (brew) return "homebrew";
	return key.startsWith("ua") ? "ua" : book?.group || "other";
}

function bySourceOrder (a, b) {
	return (GROUPS[a.group] ?? GROUPS.other) - (GROUPS[b.group] ?? GROUPS.other)
		|| String(a.published || "").localeCompare(String(b.published || ""))
		|| a.name.localeCompare(b.name);
}

/**
 * The sources with their name, their group and the numbers of their entries. `lists` has the entries that count.
 * `monsterSources` are the ones of a bestiary that is not loaded: the list still names them. `colors` comes from
 * readSourceColors.
 */
export function buildSources ({lists, variants, conditions, monsters, monsterSources, books, adventures, brews, colors = new Map()}) {
	const ofBooks = bookInfo(books, adventures);
	const ofBrews = brewInfo(brews);
	const isBrew = source => ofBrews.has(lc(source));
	const stats = countEntries({lists, variants, conditions, monsters, monsterSources, isBrew});
	const sources = [...stats].map(([key, stat]) => {
		const book = ofBooks.get(key);
		const brew = ofBrews.get(key);
		const published = book?.published || null;
		const short = brew?.abbreviation || known(SOURCE_ABBREVIATIONS, key);
		const group = groupOf(key, book, brew);
		return {
			id: stat.id,
			name: brew?.name || book?.name || known(SOURCE_NAMES, key) || stat.id,
			group,
			colors: colorsOfSource({id: stat.id, group}, colors, brew?.colors),
			published,
			edition: sourceEdition(stat, published, brew),
			homebrew: brew ? {brewId: brew.brewId, authors: brew.authors} : null,
			// The short name that the 5etools site shows, for example "PHB'24". It is null where the id is the short name.
			abbreviation: short && short !== stat.id ? short : null,
			counts: stat.counts,
			monstersOnly: Boolean(stat.monstersOnly),
		};
	});
	return sources.sort(bySourceOrder);
}

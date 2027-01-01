// The filter of the 5etools site over a list of the Ledger. The site has the groups, the window and the summary. The Ledger
// has the list, and it says which entries belong to which version of the rules. All that this file expects of the site is in
// the table of docs/STATIC.md.

import {FAMILIAR, NO_CR} from "../../lib/monster-list.js";

/** The kinds of lists that the site has a filter for: its script, its class, and the page that has the entries. */
const KINDS = {
	spell: {script: "js/filter-spells.js", name: "PageFilterSpells", page: "spells.html"},
	item: {script: "js/filter-items.js", name: "PageFilterItems", page: "items.html"},
	feat: {script: "js/filter-feats.js", name: "PageFilterFeats", page: "feats.html"},
	optionalfeature: {script: "js/filter-optionalfeatures.js", name: "PageFilterOptionalFeatures", page: "optionalfeatures.html"},
	monster: {script: "js/filter-bestiary.js", name: "PageFilterBestiary", page: "bestiary.html"},
};
const COMMON = "js/filter-common.js";
const PARTS = ["FilterBox", "Filter", "PageFilterBase", "DataLoader", "veE"];
const RULES = "Rules";
const IN = 1;
const OUT = 2;

/** Whether the site around this page has the parts for a filter of this kind. */
export const hasSiteFilter = (kind, site = globalThis) => Object.hasOwn(KINDS, kind ?? "") && PARTS.every(name => typeof site[name] === "function");

const scripts = new Map(); // address -> promise
/** Load a script of the site once. Such a script puts its class into the page. */
function loadScript (address) {
	if (!scripts.has(address)) scripts.set(address, new Promise((resolve, reject) => {
		const script = document.createElement("script");
		script.src = new URL(address, document.baseURI).href;
		script.onload = resolve;
		script.onerror = () => {
			scripts.delete(address);
			reject(new Error(`The site has no ${address}`));
		};
		document.head.append(script);
	}));
	return scripts.get(address);
}

/** A group and the groups in it. */
const withChildren = filter => [filter, ...(filter.getChildFilters?.() || [])];

const keyOf = ({name, source}) => `${name}|${source}`.toLowerCase();

/** The entries of a page of the site, with its homebrew and its prerelease content: key -> entry. */
async function siteEntries (page, {DataLoader}) {
	const lists = [
		await DataLoader.pCacheAndGetAllSite(page), await DataLoader.pCacheAndGetAllPrerelease?.(page), await DataLoader.pCacheAndGetAllBrew?.(page),
	];
	return new Map(lists.flatMap(list => list || []).map(entry => [keyOf(entry), entry]));
}

/**
 * An entry that the site does not have, without the signs of HTML and of the tags of 5etools. Such an entry can come from a party,
 * and the site writes the values of its groups as HTML into the page.
 */
export function harmless (value) {
	if (typeof value === "string") return value.replace(/[<>&"`{}]/g, " ");
	if (Array.isArray(value)) return value.map(harmless);
	if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, part]) => [harmless(key), harmless(part)]));
	return value;
}

/** A monster that the site does not know, such as an NPC of the DM: an entry with what the list of the Ledger shows. */
const listedMonster = ({name, source, cr, type, sizes, hp, numbers}) => ({
	name, source, page: 0, cr: cr ?? undefined, type: [type].flat()[0] || "humanoid", size: sizes?.length ? sizes : ["M"],
	hp: {average: hp ?? 0}, ac: [numbers?.ac ?? 10], speed: {walk: 30}, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, passive: 10,
});

/** The groups of the Ledger that a list can start with, in the words of the filter of the site. */
const PRESETS = {
	type: picked => ({Type: words(picked)}),
	move: picked => ({"Speed Type": words(picked)}),
	// A limit of the challenge rating leaves out a monster without one in the filter of the site.
	misc: ({[NO_CR]: _none, ...picked}) => ({Miscellaneous: words(picked)}),
};
const words = picked => Object.fromEntries(Object.entries(picked).map(([value, side]) => [value, side === "in" ? IN : OUT]));

/** The choice of the user in the values of the filter: {header: {value: 1 | 2}, or {min, max} for a range}. */
export function activeValues (values) {
	const active = {};
	for (const [header, state] of Object.entries(values)) {
		if (header.startsWith("_") || !state || typeof state !== "object" || state._isActive === false) continue;
		if ("isMinVal" in state) {
			if (!state.isMinVal || !state.isMaxVal) active[header] = {min: state.min, max: state.max};
			continue;
		}
		const picked = Object.entries(state).filter(([key, side]) => !key.startsWith("_") && (side === IN || side === OUT));
		if (picked.length) active[header] = Object.fromEntries(picked.sort(([a], [b]) => (a < b ? -1 : 1)));
	}
	return active;
}

const withoutRules = ({[RULES]: _rules, ...others}) => others;
/** Whether two filters have the same choices, see `active`. */
export const sameChoice = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The filter of the site for one list, or an error when the site lacks a part.
 * rows:     the rows of the list. `entryOf(row)` gives {name, source, ...} of a row, or null
 * versions: {all, start}: the versions of the rules and the one that the list starts with, or null without such a filter
 */
export async function createSiteFilter ({kind, rows, entryOf, versions = null, site = globalThis, load = loadScript}) {
	const {script, name, page} = KINDS[kind];
	await load(COMMON);
	await load(script);
	const PageFilter = site[name];
	const known = await siteEntries(page, site);
	if (kind === "spell") await fillSpellLookups(site);

	const pageFilter = new PageFilter();
	const rulesFilter = versions ? new site.Filter({header: RULES, items: versions.all, itemSortFn: null, selFn: version => version === versions.start}) : null;
	startOpen(pageFilter, rulesFilter);
	const summary = document.createElement("div");
	const box = await pageFilter.pInitFilterBox({wrpMiniPills: site.veE({ele: summary}), namespace: `ledger.${kind}`});

	const entries = new Map(); // key of a row -> the entry with the values for the filter, or null
	const prepare = row => {
		const wanted = entryOf(row);
		if (!wanted) return null;
		try {
			const found = known.get(keyOf(wanted));
			const entry = found ? structuredClone(found) : harmless(kind === "monster" ? listedMonster(wanted) : wanted);
			if (row.values?.misc?.includes(FAMILIAR)) entry.familiar = true;
			PageFilter.mutateForFilters(entry);
			pageFilter.addToFilters(entry);
			return entry;
		} catch {
			return null; // the filter of the site cannot read it, so it never hides it
		}
	};
	const add = list => {
		const fresh = list.filter(row => !entries.has(row.key));
		for (const row of fresh) entries.set(row.key, prepare(row));
		return fresh.length > 0;
	};

	add(rows);
	pageFilter.trimState();
	box.reset({isResetAll: true}); // the site keeps the last filter, and a new list starts without it

	const filterOf = header => box.filters.flatMap(withChildren).find(f => f.header === header);
	const setCrLimit = to => {
		const filter = filterOf("Challenge Rating");
		const saved = filter.getSaveableState();
		const at = site.Parser.CRS.indexOf(site.Parser.numberToCr(to));
		if (at >= 0) filter.setStateFromLoaded({...saved, [filter.header]: {...saved[filter.header], state: {...saved[filter.header].state, curMax: at}}});
	};
	/** Set the filter to a state of the Ledger: {rules, type, move, misc, cr}. An empty state shows everything. */
	const set = (state = {}) => {
		box.reset();
		const values = {[RULES]: words(state.rules || {})};
		for (const [id, translate] of Object.entries(PRESETS)) if (state[id]) Object.assign(values, translate(state[id]));
		box.setFromValues(values);
		if (Number.isFinite(state.cr?.to)) setCrLimit(state.cr.to);
		box.fireChangeEvent();
	};
	const read = () => {
		const values = box.getValues();
		return {values: {...values, _filtersActive: {...values._filtersActive, [RULES]: false}}, active: activeValues(values)};
	};

	return {
		summary, set,
		/** Show the entries of all versions of the rules. */
		allRules () {
			box.setFromValues({[RULES]: {}});
			box.fireChangeEvent();
		},
		add: list => {
			if (add(list)) box.render();
		},
		/** {active, passes(row), rules}: the filter as it is now. The rules version is not in `passes`. */
		now () {
			const {values, active} = read();
			return {
				active: withoutRules(active),
				rules: active[RULES] && Object.fromEntries(Object.entries(active[RULES]).map(([version, side]) => [version, side === IN ? "in" : "out"])),
				passes: row => {
					const entry = entries.get(row.key);
					return !entry || pageFilter.toDisplay(values, entry);
				},
			};
		},
		/** `onChange` runs after each change of the filter. */
		listen: onChange => box.on(`${site.FILTER_BOX_EVNT_VALCHANGE || "valchange"}.ledger`, onChange),
		draw: () => box.render(),
		show: () => box.show(),
		close: () => box.teardown(),
	};
}

/** The spell lists of homebrew and prerelease classes. Without them, the filter does not know who has a spell. */
async function fillSpellLookups ({Renderer, PrereleaseUtil, BrewUtil2}) {
	Renderer?.spell?.populatePrereleaseLookup?.(await PrereleaseUtil?.pGetBrewProcessed?.() || {});
	Renderer?.spell?.populateBrewLookup?.(await BrewUtil2?.pGetBrewProcessed?.() || {});
}

/**
 * Let the filter start with every entry, and put the group of the Ledger behind those of the page. The site itself hides some
 * entries at the start, such as every entry with a newer print, and a character of the 2014 rules needs these. The site compares
 * the groups with the values of an entry by their place, so an entry needs a value more.
 */
function startOpen (pageFilter, own) {
	const fill = pageFilter._pPopulateBoxOptions.bind(pageFilter);
	pageFilter._pPopulateBoxOptions = async opts => {
		await fill(opts);
		for (const filter of opts.filters.flatMap(withChildren)) Object.assign(filter, {_selFn: null, _deselFn: null});
		if (own) opts.filters.push(own);
	};
	if (!own) return;
	const init = pageFilter.pInitFilterBox.bind(pageFilter);
	pageFilter.pInitFilterBox = async opts => {
		const box = await init(opts);
		const toDisplay = box.toDisplay.bind(box);
		box.toDisplay = (values, ...entry) => toDisplay(values, ...entry, []);
		return box;
	};
}

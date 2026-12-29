// The global content policy of the admin, like the 5etools block list: blocked sources and entries never reach the clients.

import {nameSource} from "./entries.js";
import {basesFor} from "../../shared/engine/loot-generator.js";
import {variantName} from "../../shared/engine/items.js";
import {POLICY_KINDS} from "../../shared/engine/sources.js";
import {lc} from "../../shared/util.js";

const LIMITS = {sources: 2000, sourceId: 80, entities: 5000, name: 200};

function policyEntities (list) {
	if (!Array.isArray(list)) return [];
	return list
		.filter(e => e && POLICY_KINDS.includes(e.kind) && typeof e.name === "string" && typeof e.source === "string")
		.slice(0, LIMITS.entities)
		.map(e => ({kind: e.kind, name: e.name.slice(0, LIMITS.name), source: e.source.slice(0, LIMITS.sourceId)}));
}

export function normaliseContentPolicy (p) {
	const mode = p?.mode === "whitelist" ? "whitelist" : "blacklist";
	const ids = Array.isArray(p?.sources) ? p.sources.filter(x => typeof x === "string" && x.length <= LIMITS.sourceId) : [];
	const sources = [...new Set(ids.map(lc))].slice(0, LIMITS.sources);
	const entities = policyEntities(p?.entities);
	const srcSet = new Set(sources);
	const entSet = new Set(entities.map(e => `${e.kind}|${nameSource(e)}`));
	return {
		mode, sources, entities,
		// An empty allow list would hide everything; it means "no policy" until sources are chosen.
		allowSource: src => (mode === "whitelist" ? !srcSet.size || srcSet.has(lc(src)) : !srcSet.has(lc(src))),
		// Like 5etools, a block of the kind "item" also counts for a base item, such as a longsword.
		blocks: (kind, e) => [kind, ...(kind === "baseitem" ? ["item"] : [])].some(k => entSet.has(`${k}|${nameSource(e)}`)),
		// "Elf (High)" or "Elf; High Elf Lineage" belong to a blocked "Elf".
		blocksBaseRace: (name, source) => {
			const base = String(name).split(/ \(|; /)[0];
			return base !== name && entSet.has(`race|${lc(base)}|${lc(source)}`);
		},
	};
}

/** Whether the admin blocked this magic variant: as an item, by its name and one of its sources. */
const blocksVariant = (policy, v) => [v.source, v.inherits?.source].some(source => typeof source === "string" && policy.blocks("item", {name: v.name, source}));

/** The rules version of a book with treasure tables. Its variants only make items from the base items of this version. */
const RULESET_OF_BOOK = new Map([["xdmg", ["2024"]], ["dmg", ["2014"]]]);

/**
 * The finished items that nothing can make any more because the admin blocked the magic variant or the base item, such as
 * "+1 shield|xdmg". The tables of the books name such items, and the bundle has no entry for them.
 */
export function blockedFinishedItems ({magicvariant, baseitem, item}, policy) {
	const idx = {baseitems: new Map(baseitem.map((b, i) => [i, b]))};
	const isBlockedBase = b => policy.blocks("baseitem", b) || (typeof b.source === "string" && !policy.allowSource(b.source));
	const blockedBases = new Set(baseitem.filter(isBlockedBase));
	const blockedVariants = new Set(magicvariant.filter(v => blocksVariant(policy, v)));
	const [blocked, left] = [new Set(), new Set(item.map(nameSource))];
	if (!blockedBases.size && !blockedVariants.size) return blocked;
	for (const v of magicvariant) {
		const source = lc(v.inherits?.source);
		const rulesets = RULESET_OF_BOOK.get(source) || ["2014", "2024"];
		for (const base of rulesets.flatMap(ruleset => basesFor(idx, v, ruleset))) {
			const isBlocked = blockedVariants.has(v) || blockedBases.has(base);
			(isBlocked ? blocked : left).add(`${lc(variantName(base, v))}|${source}`);
		}
	}
	return new Set([...blocked].filter(form => !left.has(form)));
}

/** The list names that have another kind in the policy. */
const KIND_OF_LIST = new Map([["subrace", "race"], ["itemGroup", "item"]]);

function isAllowed (kind, e, policy) {
	if (!e || typeof e !== "object") return true;
	if (kind === "magicvariant") {
		// A magic variant can name two sources. The item shows the one in `inherits`.
		if (typeof e.inherits?.source === "string" && !policy.allowSource(e.inherits.source)) return false;
		if (blocksVariant(policy, e)) return false;
	}
	if (typeof e.source !== "string") return true;
	if (!policy.allowSource(e.source) || policy.blocks(kind, e)) return false;
	// A blocked base species also hides its subraces and lineages.
	if (kind !== "race" || !(e._baseName || e._versionOf)) return true;
	const [name, source] = String(e._versionOf).split("|");
	return !policy.blocks("race", {name: e._baseName || name, source: e._baseSource || source || e.source});
}

/** The lists without the blocked entries, and how many these are: {lists, removed}. */
export function applyContentPolicy (lists, policy) {
	if (!policy.sources.length && !policy.entities.length) return {lists, removed: 0};
	let removed = 0;
	const kept = Object.entries(lists).map(([prop, list]) => {
		const allowed = list.filter(e => isAllowed(KIND_OF_LIST.get(prop) || prop, e, policy));
		removed += list.length - allowed.length;
		return [prop, allowed];
	});
	return {lists: Object.fromEntries(kept), removed};
}

/** The pictures ("kind|name|source" -> paths) without the ones of blocked entries. */
export function allowedImages (images, policy) {
	const isBlocked = (kind, name, source) => policy.blocks(kind, {name, source})
		|| (kind === "item" && policy.blocks("baseitem", {name, source}))
		|| (kind === "race" && policy.blocksBaseRace(name, source));
	return Object.fromEntries(Object.entries(images).filter(([key]) => {
		const [kind, name, source] = key.split("|");
		return policy.allowSource(source) && !isBlocked(kind, name, source);
	}));
}

// Import of a 5etools "Blocklist" export (file type "content-blocklist") into the content settings of the
// server or into the sources of a party. The file comes from outside: every field is checked, and no text of
// the file becomes a property name. The server checks the result again when it is saved.

import {SOURCE_ID_RE, addSources} from "./sources.js";

export const BLOCKLIST_LIMITS = Object.freeze({bytes: 2 * 1024 * 1024, entries: 10000});

// The limits of PUT /api/admin/content and of the source policy of a party (server/api.js).
export const POLICY_LIMITS = Object.freeze({sources: 2000, entities: 5000, partySources: 300});

// The entity kinds of the content policy. A unit test compares them with the list of the server.
const KINDS = new Set(["class", "subclass", "race", "background", "feat", "optionalfeature", "spell", "item", "baseitem", "monster"]);
// The same rule as in server/api.js.
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f-\x9f\u{200e}\u{200f}\u{202a}-\u{202e}\u{2066}-\u{2069}]/u;
// A block of the kind "item" counts for magic variants too.
const kindOf = category => (category === "magicvariant" ? "item" : category);
const CATEGORY_MAX = 60;
const NAME_MAX = 200;

export class BlocklistError extends Error {
	/** @param {"tooLarge"|"notJson"|"notBlocklist"|"tooMany"} code */
	constructor (code) {
		super(code);
		this.code = code;
	}
}

const lc = s => String(s ?? "").toLowerCase();
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
// "constructor", "__proto__" and the like name members of every object. No source, kind or entry has such a name.
const isProtoName = s => s === "prototype" || s in Object.prototype;
const isCleanText = (s, max) => s.length <= max && Boolean(s.trim()) && !CONTROL_CHARS_RE.test(s) && !isProtoName(s);
const entityKey = e => `${e.kind}|${lc(e.name)}|${lc(e.source)}`;

/**
 * One entry of the file: a whole source `{source}`, a single entry `{source, entity}`, or `{reason}` when
 * the app cannot use it.
 */
function readEntry (raw) {
	if (!isObj(raw)) return {reason: "invalid"};
	const {displayName: name, hash, category, source} = raw;
	if ([name, hash, category, source].some(v => typeof v !== "string")) return {reason: "invalid"};
	if (!isCleanText(category, CATEGORY_MAX)) return {reason: "invalid"};
	if (source !== "*" && (!SOURCE_ID_RE.test(source) || isProtoName(source))) return {reason: "invalid"};
	// Category "*" with hash "*" blocks a whole source.
	if (category === "*") return hash === "*" && source !== "*" ? {source} : {reason: "wildcard"};
	if (!KINDS.has(kindOf(category))) return {reason: "category", category};
	// For example "all spells of a source": the content policy has no such rule.
	if (hash === "*" || name === "*" || source === "*") return {reason: "wildcard"};
	if (!isCleanText(name, NAME_MAX)) return {reason: "invalid"};
	return {source, entity: {kind: kindOf(category), name}};
}

/**
 * @param {*} json the parsed file
 * @param {string[]} knownSourceIds the ids of the sources in the data (ids, not abbreviations)
 * @returns {{sources: string[], entities: {kind: string, name: string, source: string}[],
 *   skipped: {reason: "invalid"|"wildcard"|"category"|"unknownSource", category?: string}[], unknownSources: string[]}}
 *   Source ids have the spelling of the data. `skipped` has one element for each entry that is not used.
 *   A whole source that is not in the data is in `unknownSources` only.
 */
export function parseBlocklist (json, knownSourceIds) {
	if (!isObj(json) || json.fileType !== "content-blocklist" || !Array.isArray(json.blocklist)) throw new BlocklistError("notBlocklist");
	if (json.blocklist.length > BLOCKLIST_LIMITS.entries) throw new BlocklistError("tooMany");

	const known = new Map((knownSourceIds || []).map(id => [lc(id), id]));
	const sources = new Set();
	const entities = new Map();
	const unknown = new Map();
	const skipped = [];
	for (const raw of json.blocklist) {
		const entry = readEntry(raw);
		if (entry.reason) {
			skipped.push(entry);
			continue;
		}
		const id = known.get(lc(entry.source));
		if (id === undefined) {
			if (!unknown.has(lc(entry.source))) unknown.set(lc(entry.source), entry.source);
			if (entry.entity) skipped.push({reason: "unknownSource"});
		} else if (entry.entity) {
			const entity = {...entry.entity, source: id};
			entities.set(entityKey(entity), entities.get(entityKey(entity)) || entity);
		} else sources.add(id);
	}
	return {sources: [...sources], entities: [...entities.values()], skipped, unknownSources: [...unknown.values()]};
}

/** `parseBlocklist` for the text of a file. */
export function parseBlocklistText (text, knownSourceIds) {
	if (new TextEncoder().encode(text).length > BLOCKLIST_LIMITS.bytes) throw new BlocklistError("tooLarge");
	let json;
	try {
		json = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
	} catch {
		throw new BlocklistError("notJson");
	}
	return parseBlocklist(json, knownSourceIds);
}

// --- Merge -------------------------------------------------------------------------------------------
// `problem`: "allowListOpen" or "allowListEmptied" (the sources stay as they are), "tooLong" (nothing
// changes), or null. `blocked` counts what the import blocks, `already` what was blocked before.

const NOTHING = Object.freeze({blocked: 0, already: 0});

/** A block list gets the sources, an allow list loses them. */
function mergeSources (mode, list, ids) {
	if (mode === "whitelist") {
		const have = new Set(list.map(lc));
		const gone = new Set(ids.map(lc));
		const blocked = ids.filter(id => have.has(lc(id))).length;
		return {next: list.filter(id => !gone.has(lc(id))), count: {blocked, already: ids.length - blocked}};
	}
	const next = addSources(list, ids);
	const blocked = next.length - list.length;
	return {next, count: {blocked, already: ids.length - blocked}};
}

/**
 * The content policy of the server with the imported blocklist. Single entries are blocked in both modes.
 * @param {{mode: "blacklist"|"whitelist", sources: string[], entities: object[]}} policy
 * @param {{sources: string[], entities: object[]}} parsed
 */
export function mergeIntoContentPolicy (policy, parsed) {
	let problem = null;
	let src = mergeSources(policy.mode, policy.sources, parsed.sources);
	if (policy.mode === "whitelist" && parsed.sources.length) {
		// The server reads an empty allow list as "every source is allowed". An import must not end there.
		if (!policy.sources.length) problem = "allowListOpen";
		else if (!src.next.length) problem = "allowListEmptied";
		if (problem) src = {next: policy.sources, count: NOTHING};
	}
	const have = new Set(policy.entities.map(entityKey));
	const added = parsed.entities.filter(e => !have.has(entityKey(e)));
	const entities = [...policy.entities, ...added];
	if (src.next.length > POLICY_LIMITS.sources || entities.length > POLICY_LIMITS.entities) return {policy, sources: NOTHING, entities: NOTHING, problem: "tooLong"};
	return {
		policy: {...policy, sources: src.next, entities},
		sources: src.count,
		entities: {blocked: added.length, already: parsed.entities.length - added.length},
		problem,
	};
}

/**
 * The source policy of a party with the imported sources. A party has no single entries.
 * @param {{mode: "all"|"whitelist"|"blacklist", list: string[]}} policy
 * @param {string[]} sourceIds
 */
export function mergeIntoSourcePolicy (policy, sourceIds) {
	const unchanged = problem => ({policy, sources: NOTHING, problem});
	if (!sourceIds.length) return unchanged(null);
	const mode = policy.mode === "whitelist" ? "whitelist" : "blacklist";
	// With "all sources" the list is not in use. Old checks in it must not come back.
	const {next, count} = mergeSources(mode, policy.mode === "all" ? [] : policy.list || [], sourceIds);
	if (mode === "whitelist" && count.blocked && !next.length) return unchanged("allowListEmptied");
	if (next.length > POLICY_LIMITS.partySources) return unchanged("tooLong");
	return {policy: {...policy, mode, list: next}, sources: count, problem: null};
}

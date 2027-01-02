// Resolution of 5etools `_copy` / `_mod` / `_versions` data inheritance.
// Behaviour follows the reference implementation in 5etools (js/utils.js, DataUtil.generic.copyApplier),
// MIT License, (c) TheGiddyLimit and contributors. Re-implemented here without 5etools runtime dependencies.

import {deepClone, entKey} from "../../shared/util.js";
import {CREATURE_MODS, fillVariables} from "./copy-creature.js";

// Properties that are only inherited when explicitly listed in `_preserve`.
const PRESERVE_ONLY = new Set([
	"page", "otherSources", "referenceSources", "srd", "srd52", "basicRules", "basicRules2024", "reprintedAs",
	"hasFluff", "hasFluffImages", "hasToken", "tokenCredit", "tokenCustom", "foundryTokenScale", "altArt", "_versions",
]);

/** What a creature also inherits only with `_preserve`. */
const CREATURE_PRESERVE_ONLY = new Set(["legendaryGroup", "environment", "soundClip", "variant", "dragonCastingColor", "familiar"]);

// Props targeted by the "*" wildcard (creature-centric in 5etools).
const COPY_ENTRY_PROPS = ["action", "bonus", "reaction", "trait", "legendary", "mythic", "variant", "spellcasting",
	"actionHeader", "bonusHeader", "reactionHeader", "legendaryHeader", "mythicHeader"];

// Property paths in `_mod` come from data (homebrew is untrusted). They may only address the
// data object's own properties: these names would reach prototypes instead.
const UNSAFE_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

export function isSafePath (path) {
	return Array.isArray(path) && path.length > 0 && path.length <= 16
		&& path.every(p => typeof p === "string" && p.length > 0 && p.length <= 100 && !UNSAFE_SEGMENTS.has(p));
}

function getPath (obj, path) {
	if (!isSafePath(path)) return undefined;
	let cur = obj;
	for (const p of path) {
		if (cur == null || typeof cur !== "object" || !Object.hasOwn(cur, p)) return undefined;
		cur = cur[p];
	}
	return cur;
}

function setPath (obj, path, value) {
	if (!isSafePath(path)) throw new Error("unsafe property path");
	let cur = obj;
	for (let i = 0; i < path.length - 1; ++i) {
		const p = path[i];
		if (!Object.hasOwn(cur, p) || cur[p] == null || typeof cur[p] !== "object") {
			Object.defineProperty(cur, p, {value: {}, writable: true, enumerable: true, configurable: true});
		}
		cur = cur[p];
	}
	Object.defineProperty(cur, path[path.length - 1], {value, writable: true, enumerable: true, configurable: true});
}

function deletePath (obj, path) {
	if (!isSafePath(path)) return;
	const parent = path.length > 1 ? getPath(obj, path.slice(0, -1)) : obj;
	if (parent && typeof parent === "object" && Object.hasOwn(parent, path[path.length - 1])) delete parent[path[path.length - 1]];
}

function asArray (v) {
	return Array.isArray(v) ? v : [v];
}

/** Split a string into plain text and `{@tag ...}` segments (handles nesting). */
export function splitByTags (str) {
	const out = [];
	let depth = 0;
	let cur = "";
	for (let i = 0; i < str.length; ++i) {
		const ch = str[i];
		if (ch === "{" && str[i + 1] === "@") {
			if (depth === 0 && cur) {
				out.push(cur);
				cur = "";
			}
			depth++;
			cur += ch;
		} else if (ch === "}" && depth > 0) {
			cur += ch;
			depth--;
			if (depth === 0) {
				out.push(cur);
				cur = "";
			}
		} else cur += ch;
	}
	if (cur) out.push(cur);
	return out;
}

const escapeRegex = str => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** So many ways through a pattern are allowed. Each list of alternatives multiplies them. */
const MAX_PATHS = 200;

/** An upper limit for the ways that a match can take through the alternatives of a pattern without quantifiers. */
function countPaths (stripped) {
	const open = [1];
	let paths = 1;
	for (const ch of stripped) {
		if (ch === "(") open.push(1);
		else if (ch === "|") open[open.length - 1]++;
		else if (ch === ")") paths *= open.length > 1 ? open.pop() : 1;
	}
	return open.reduce((a, b) => a * b, paths);
}

/**
 * True if a pattern has no quantifiers, no backreferences and few ways through its alternatives, so matching takes
 * linear time whatever the input. Escaped characters, character classes and group prefixes are ignored.
 */
export function isLinearRegex (pattern) {
	if (/\\[1-9]|\\k</.test(pattern)) return false;
	const stripped = pattern
		.replace(/\\./g, "_")
		.replace(/\[[^\]]*\]/g, "_")
		.replace(/\(\?(?:[:=!]|<[=!])/g, "(");
	return !/[*+?{}]/.test(stripped) && countPaths(stripped) <= MAX_PATHS;
}

/**
 * Compile a `_mod` pattern. Official 5etools data is trusted apart from an obvious ReDoS shape.
 * Homebrew (untrusted) patterns are used as regular expressions only when they run in linear time;
 * otherwise they are matched as plain text.
 */
function makeSafeRegex (pattern, flags, untrusted = false) {
	if (typeof pattern !== "string" || !pattern || pattern.length > 200) return null;
	let src = pattern;
	if (untrusted) {
		if (!isLinearRegex(src)) src = escapeRegex(src);
	} else if (/\([^)]*[+*][^)]*\)[+*{]/.test(src)) return null; // nested quantifiers (ReDoS shape)
	try {
		return new RegExp(src, `g${String(flags || "").replace(/[^imsu]/g, "")}`);
	} catch {
		return null;
	}
}

/** A replacement in homebrew cannot make a text longer than this. */
const MAX_TEXT = 50_000;

/**
 * The replacement of a homebrew `_mod` as a function. It knows `$1`, `$&` and `$$`, but not the forms that insert the
 * text before or after the match. It throws when the text gets too long, and the data check then names the entry.
 */
function limitedReplacement (str, withStr) {
	const text = String(withStr ?? "");
	let room = Math.max(0, MAX_TEXT - str.length);
	const take = piece => {
		room -= piece.length;
		if (room < 0) throw new Error("the text gets too long");
		return piece;
	};
	return (match, ...args) => {
		// After the groups come the position and the whole text.
		const groups = args.slice(0, args.findIndex(a => typeof a === "number"));
		const group = n => (n >= 1 && n <= groups.length ? groups[n - 1] ?? "" : null);
		room += match.length;
		take(text);
		return text.replace(/\$(?:([$&])|(\d)(\d)?)/g, (m, sign, first, second) => {
			if (sign) return take(sign === "$" ? "$" : match);
			const both = second === undefined ? null : group(Number(first + second));
			if (both !== null) return take(both);
			const one = group(Number(first));
			return one === null ? m : take(one + (second ?? ""));
		});
	};
}

function replaceInStringTagAware (str, re, {with: withStr, tagInsensitive}, untrusted) {
	const by = untrusted ? limitedReplacement(str, withStr) : withStr;
	if (tagInsensitive) return str.replace(re, by);
	return splitByTags(str).map(seg => (seg.startsWith("{@") ? seg : seg.replace(re, by))).join("");
}

function walkStrings (node, fn) {
	if (typeof node === "string") return fn(node);
	if (Array.isArray(node)) return node.map(n => walkStrings(n, fn));
	if (node && typeof node === "object") {
		const out = {};
		for (const [k, v] of Object.entries(node)) {
			if (!UNSAFE_SEGMENTS.has(k)) out[k] = walkStrings(v, fn);
		}
		return out;
	}
	return node;
}

const MODS = {
	__proto__: null,
	appendStr ({copyTo, modInfo, propPath}) {
		const existing = getPath(copyTo, propPath);
		setPath(copyTo, propPath, existing ? `${existing}${modInfo.joiner || ""}${modInfo.str}` : modInfo.str);
	},
	replaceName ({copyTo, modInfo, propPath, untrusted}) {
		const ents = getPath(copyTo, propPath);
		const re = makeSafeRegex(modInfo.replace, modInfo.flags, untrusted);
		if (!Array.isArray(ents) || !re) return;
		ents.forEach(ent => {
			if (ent?.name) ent.name = replaceInStringTagAware(ent.name, re, modInfo, untrusted);
		});
	},
	replaceTxt ({copyTo, modInfo, propPath, untrusted}) {
		const ents = getPath(copyTo, propPath);
		const re = makeSafeRegex(modInfo.replace, modInfo.flags, untrusted);
		if (!Array.isArray(ents) || !re) return;
		const fn = s => replaceInStringTagAware(s, re, modInfo, untrusted);
		const props = modInfo.props || [null, "entries", "headerEntries", "footerEntries"];
		if (props.includes(null)) setPath(copyTo, propPath, ents.map(it => (typeof it === "string" ? fn(it) : it)));
		const updated = getPath(copyTo, propPath);
		updated.forEach(ent => {
			if (!ent || typeof ent !== "object") return;
			props.forEach(prop => {
				if (prop != null && ent[prop]) ent[prop] = walkStrings(ent[prop], fn);
			});
		});
	},
	prependArr ({copyTo, modInfo, propPath}) {
		const items = asArray(modInfo.items);
		const existing = getPath(copyTo, propPath);
		setPath(copyTo, propPath, existing ? items.concat(existing) : items);
	},
	appendArr ({copyTo, modInfo, propPath}) {
		const items = asArray(modInfo.items);
		const existing = getPath(copyTo, propPath);
		setPath(copyTo, propPath, existing ? existing.concat(items) : items);
	},
	appendIfNotExistsArr ({copyTo, modInfo, propPath}) {
		const items = asArray(modInfo.items);
		const existing = getPath(copyTo, propPath);
		if (!existing) return setPath(copyTo, propPath, items);
		const sig = new Set(existing.map(x => JSON.stringify(x)));
		setPath(copyTo, propPath, existing.concat(items.filter(it => !sig.has(JSON.stringify(it)))));
	},
	replaceArr ({copyTo, modInfo, propPath, untrusted}) {
		const items = asArray(modInfo.items);
		const existing = getPath(copyTo, propPath);
		if (!Array.isArray(existing)) return false;
		let ix = -1;
		if (modInfo.replace?.regex) {
			const re = makeSafeRegex(modInfo.replace.regex, modInfo.replace.flags, untrusted);
			if (re) ix = existing.findIndex(it => {
				re.lastIndex = 0;
				return it?.name ? re.test(it.name) : typeof it === "string" ? re.test(it) : false;
			});
		} else if (modInfo.replace?.index != null) ix = Number(modInfo.replace.index);
		else ix = existing.findIndex(it => (it?.name ? it.name === modInfo.replace : it === modInfo.replace));
		if (ix < 0 || ix >= existing.length) return false;
		existing.splice(ix, 1, ...items);
		return true;
	},
	replaceOrAppendArr (args) {
		if (!MODS.replaceArr(args)) MODS.appendArr(args);
	},
	insertArr ({copyTo, modInfo, propPath}) {
		const items = asArray(modInfo.items);
		const existing = getPath(copyTo, propPath);
		if (!Array.isArray(existing)) return;
		existing.splice(modInfo.index >= 0 ? modInfo.index : existing.length, 0, ...items);
	},
	removeArr ({copyTo, modInfo, propPath}) {
		const existing = getPath(copyTo, propPath);
		if (!Array.isArray(existing)) return;
		if (modInfo.names) {
			asArray(modInfo.names).forEach(name => {
				const ix = existing.findIndex(it => it?.name === name);
				if (ix >= 0) existing.splice(ix, 1);
			});
		} else if (modInfo.items) {
			asArray(modInfo.items).forEach(item => {
				const sig = JSON.stringify(item);
				const ix = existing.findIndex(it => JSON.stringify(it) === sig);
				if (ix >= 0) existing.splice(ix, 1);
			});
		}
	},
	renameArr ({copyTo, modInfo, propPath}) {
		const existing = getPath(copyTo, propPath);
		if (!Array.isArray(existing)) return;
		asArray(modInfo.renames).forEach(r => {
			const ent = existing.find(e => e?.name === r.rename);
			if (ent) ent.name = r.with;
		});
	},
	setProp ({copyTo, modInfo, propPath}) {
		const combined = typeof modInfo.prop === "string" && modInfo.prop ? modInfo.prop.split(".") : [];
		if (propPath && !(propPath.length === 1 && propPath[0] === "*")) combined.unshift(...propPath);
		if (combined.length) setPath(copyTo, combined, deepClone(modInfo.value));
	},
	prefixSuffixStringProp ({copyTo, modInfo, propPath}) {
		const combined = typeof modInfo.prop === "string" && modInfo.prop ? modInfo.prop.split(".") : [];
		if (propPath && !(propPath.length === 1 && propPath[0] === "*")) combined.unshift(...propPath);
		const str = getPath(copyTo, combined);
		if (typeof str === "string") setPath(copyTo, combined, `${modInfo.prefix || ""}${str}${modInfo.suffix || ""}`);
	},
	scalarAddProp ({copyTo, modInfo, propPath}) {
		const target = getPath(copyTo, propPath);
		if (!target || typeof target !== "object") return;
		const apply = k => {
			if (!Object.hasOwn(target, k)) return;
			const sum = Number(target[k]) + (Number(modInfo.scalar) || 0);
			// The bonus of a save or a skill is a text, such as "+6".
			if (typeof target[k] === "number") target[k] = sum;
			else if (typeof target[k] === "string" && Number.isFinite(sum)) target[k] = sum >= 0 ? `+${sum}` : String(sum);
		};
		if (modInfo.prop === "*") Object.keys(target).forEach(apply);
		else apply(modInfo.prop);
	},
	scalarMultProp ({copyTo, modInfo, propPath}) {
		const target = getPath(copyTo, propPath);
		if (!target || typeof target !== "object") return;
		const apply = k => {
			if (Object.hasOwn(target, k) && typeof target[k] === "number") {
				target[k] *= Number(modInfo.scalar) || 1;
				if (modInfo.floor) target[k] = Math.floor(target[k]);
			}
		};
		if (modInfo.prop === "*") Object.keys(target).forEach(apply);
		else apply(modInfo.prop);
	},
};

function applyModsForProp ({copyTo, modInfos, prop, warnings, label, untrusted}) {
	const propPath = prop ? String(prop).split(".") : null;
	if (propPath && !isSafePath(propPath)) {
		warnings?.push(`${label}: _mod on "${String(prop).slice(0, 60)}" ignored (unsafe property path)`);
		return;
	}
	for (const modInfo of asArray(modInfos)) {
		if (typeof modInfo === "string") {
			if (modInfo === "remove" && propPath) deletePath(copyTo, propPath);
			continue;
		}
		const fn = MODS[modInfo?.mode] || CREATURE_MODS[modInfo?.mode];
		if (!fn) {
			warnings?.push(`${label}: _mod "${modInfo?.mode}" not supported`);
			continue;
		}
		try {
			const place = {at: () => getPath(copyTo, propPath), set: value => setPath(copyTo, propPath, value)};
			fn({copyTo, modInfo, propPath, untrusted, ...place, mapTexts: walkStrings});
		} catch (e) {
			warnings?.push(`${label}: _mod "${modInfo.mode}" failed (${e.message})`);
		}
	}
}

/** The templates that a `_copy` names, such as "Skeleton" of the DMG: {applied, missing}. `missing` has the names without a template. */
function templatesOf (meta, templates) {
	const named = asArray(meta._templates ?? []).filter(t => t && typeof t === "object");
	const applied = [];
	const missing = [];
	for (const {name, source} of named) {
		const found = templates?.get(entKey(name, source))?.apply;
		if (found) applied.push(deepClone(found));
		else missing.push(`${name}|${source}`);
	}
	return {applied, missing};
}

/** All `_mod` of a copy by property: first its own, then the ones of its templates. "*" and "_" come last. */
function modsOf (meta, applied) {
	const all = new Map();
	for (const mods of [meta._mod, ...applied.map(t => t._mod)]) {
		for (const [prop, infos] of Object.entries(mods || {})) all.set(prop, [...all.get(prop) || [], ...asArray(infos)]);
	}
	const isLast = prop => (prop === "*" || prop === "_" ? 1 : 0);
	return [...all].sort(([a], [b]) => isLast(a) - isLast(b));
}

/**
 * Apply a `_copy` block: `copyTo` inherits from a deep copy of `copyFrom`. `creatures` is set for monsters: {templates}, with
 * the key of each template -> template. Returns a new object; inputs are not mutated.
 */
export function applyCopy (copyFrom, copyToIn, warnings, creatures = null) {
	const copyTo = deepClone(copyToIn);
	const meta = copyTo._copy || {};
	const preserve = meta._preserve || {};
	const parent = deepClone(copyFrom);
	const label = `${copyTo.name} (${copyTo.source})`;
	// Entities from homebrew uploads carry `_brew`; their `_mod` patterns are treated as untrusted.
	const untrusted = Boolean(copyToIn._brew || copyFrom?._brew);

	for (const k of Object.keys(parent)) {
		if (UNSAFE_SEGMENTS.has(k)) continue;
		if (copyTo[k] === null) {
			delete copyTo[k];
			continue;
		}
		if (copyTo[k] == null) {
			if (PRESERVE_ONLY.has(k) || (creatures && CREATURE_PRESERVE_ONLY.has(k))) {
				if (preserve["*"] || preserve[k]) copyTo[k] = parent[k];
			} else copyTo[k] = parent[k];
		}
	}

	const {applied, missing} = templatesOf(meta, creatures?.templates);
	for (const {_root} of applied) {
		// What the copy itself says counts more than its template.
		for (const [k, v] of Object.entries(_root || {})) if (!UNSAFE_SEGMENTS.has(k) && !Object.hasOwn(copyToIn, k)) copyTo[k] = v;
	}

	const found = missing.map(name => `${label}: template "${name}" not found`);
	const mods = modsOf(meta, applied).map(([prop, infos]) => [prop, creatures ? walkStrings(infos, s => fillVariables(s, copyTo)) : infos]);
	for (const [prop, modInfos] of mods) {
		const props = prop === "*" ? COPY_ENTRY_PROPS : [prop === "_" ? null : prop];
		props.forEach(p => applyModsForProp({copyTo, modInfos, prop: p, warnings: found, label, untrusted}));
	}
	// The data check reports the entry that is not complete (see shared/engine/data-check.js).
	if (found.length) {
		warnings?.push(...found);
		copyTo._copyIssue = found[0].slice(label.length + 2, label.length + 82);
	}

	delete copyTo._copy;
	copyTo._isCopy = true;
	return copyTo;
}

/**
 * Resolve `_copy` for a list of entities of the same type.
 * @param {object[]} list
 * @param {(ent: object) => string} identity   identity of an entity
 * @param {(copyMeta: object, ent: object) => string} copyIdentity identity of the `_copy` target
 * @param {{templates: Map}} [creatures] for monsters, see `applyCopy`
 */
export function resolveCopies (list, identity, copyIdentity, warnings, creatures = null) {
	const byId = new Map();
	list.forEach(ent => {
		const id = identity(ent);
		if (!byId.has(id)) byId.set(id, ent);
	});
	const resolved = new Map();
	const resolving = new Set();

	const resolve = ent => {
		if (!ent._copy) return ent;
		const id = identity(ent);
		if (resolved.has(id)) return resolved.get(id);
		if (resolving.has(id)) {
			warnings?.push(`Circular _copy at ${id}`);
			return ent;
		}
		resolving.add(id);
		const parentRaw = byId.get(copyIdentity(ent._copy, ent));
		let out;
		if (!parentRaw) {
			warnings?.push(`_copy target not found for ${id}`);
			out = {...ent, _copyIssue: `${ent._copy.name}|${ent._copy.source || ""}`.slice(0, 80)};
			delete out._copy;
		} else out = applyCopy(resolve(parentRaw), ent, warnings, creatures);
		resolving.delete(id);
		resolved.set(id, out);
		return out;
	};

	return list.map(ent => (ent._copy ? resolve(ent) : ent));
}

/** Expand `_versions` of an entity into standalone variant entities (5etools DataUtil.generic.getVersions). */
export function expandVersions (parent, warnings) {
	if (!Array.isArray(parent?._versions) || !parent._versions.length) return [];
	const out = [];
	for (const ver of parent._versions) {
		const variants = [];
		if (ver._abstract && Array.isArray(ver._implementations)) {
			for (const impl of ver._implementations) {
				let tpl = deepClone(ver._abstract);
				const implCopy = deepClone(impl);
				if (implCopy._variables) {
					const vars = implCopy._variables;
					tpl = walkStrings(tpl, s => s.replace(/\{\{([^}]+)\}\}/g, (m, name) => (vars[name] != null ? String(vars[name]) : m)));
					// A list is no text to put in: the chromatic dragonborn have the field "resist" of their color in this place.
					for (const [name, value] of Object.entries(vars)) if (Array.isArray(value)) implCopy[name] ??= value;
					delete implCopy._variables;
				}
				for (const [k, v] of Object.entries(implCopy)) if (!UNSAFE_SEGMENTS.has(k)) tpl[k] = v;
				variants.push(tpl);
			}
		} else variants.push(deepClone(ver));

		for (const v of variants) {
			const withCopy = {...v, _copy: {_mod: v._mod, _preserve: v._preserve || {"*": true}}};
			delete withCopy._mod;
			delete withCopy._preserve;
			const base = deepClone(parent);
			delete base._versions;
			const res = applyCopy(base, withCopy, warnings);
			res._versionOf = {name: parent.name, source: parent.source};
			out.push(res);
		}
	}
	return out;
}

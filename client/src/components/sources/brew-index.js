// The index files of a homebrew repository, in the format of the 5etools homebrew manager. The repository can be one that
// the user names, so its index can have anything in it.
import {useEffect, useState} from "react";
import {HOMEBREW_INDEXES} from "../../lib/public-repos.js";

// Content types that the Ledger uses. Files with none of them are left out of the list.
const USED_PROPS = [
	"class", "subclass", "race", "subrace", "background", "feat", "optionalfeature", "spell", "item", "baseitem", "itemGroup", "magicvariant", "monster",
];

/** A file of the repository, without cookies and without the address of this page. */
export async function fetchRepo (repo, path, {as = "json", headers} = {}) {
	const url = repo + path.split("/").map(encodeURIComponent).join("/");
	const res = await fetch(url, {credentials: "omit", referrerPolicy: "no-referrer", cache: "no-cache", headers});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return as === "json" ? res.json() : res.text();
}

/** The index files of the repository as {index: {meta, props, sources, times}, error}. Both are null while they load. */
export function useBrewIndex (repo, headers) {
	const [index, setIndex] = useState(null);
	const [error, setError] = useState(null);
	useEffect(() => {
		let alive = true;
		Promise.all(HOMEBREW_INDEXES.map(path => fetchRepo(repo, path, {headers})))
			.then(([meta, props, sources, times]) => alive && setIndex({meta, props, sources, times}))
			.catch(e => alive && setError(e.message));
		return () => {
			alive = false;
		};
	}, [repo, headers]);
	return {index, error};
}

/** For each key, the values that `pairs` gives for it, in their order. */
function grouped (pairs) {
	const map = new Map();
	for (const [key, value] of pairs) {
		if (!map.has(key)) map.set(key, []);
		map.get(key).push(value);
	}
	return map;
}

/** What one file is, from its path and from its entries in the index files. */
function brewOf (index, path, ts, contains, ids, installedSources) {
	const slash = path.indexOf("/");
	const folder = path.slice(0, slash);
	const base = path.slice(slash + 1).replace(/\.json$/i, "");
	const semi = base.indexOf("; ");
	const author = semi >= 0 ? base.slice(0, semi) : "";
	const title = semi >= 0 ? base.slice(semi + 2) : base;
	const m = index.meta?.[path.slice(slash + 1)] || {};
	const abbrs = Array.isArray(m.a) ? m.a.map(String) : [];
	const installed = [...ids, ...abbrs].some(id => installedSources.has(String(id).toLowerCase()));
	const edition = m.e === 1 ? "2024" : "2014";
	const status = typeof m.s === "string" ? m.s : "";
	const names = Array.isArray(m.n) ? m.n : [];
	return {path, folder, title, author, names, abbrs, contains, edition, status, partnered: Boolean(m.p), added: ts?.a, modified: ts?.m, installed};
}

/**
 * The files of the index that the Ledger can use, and how many it leaves out, as {brews, hidden}. `installedSources` has
 * the lower-case source abbreviations that are there already.
 */
export function readBrews (index, installedSources) {
	const props = Object.entries(index.props || {}).filter(([prop, files]) => USED_PROPS.includes(prop) && files && typeof files === "object");
	const used = grouped(props.flatMap(([prop, files]) => Object.keys(files).map(path => [path, prop]))); // path -> props that the Ledger uses
	// The source ids of each file. The server stores these ids. The short names in the metadata often differ
	// ("GH:PG'24" for "GrimHollowPG24"), so they cannot tell whether a file is on the server.
	const idsOf = grouped(Object.entries(index.sources || {}).map(([id, path]) => [path, id]));
	let hidden = 0;
	const brews = [];
	for (const [path, ts] of Object.entries(index.times || {})) {
		const contains = used.get(path) || [];
		if (!contains.length) {
			hidden++;
			continue;
		}
		brews.push(brewOf(index, path, ts, contains, idsOf.get(path) || [], installedSources));
	}
	return {brews, hidden};
}

/** The day of a time of the index, in seconds since 1970. */
export const day = sec => (sec > 0 && sec < 1e11 ? new Date(sec * 1000).toISOString().slice(0, 10) : "");

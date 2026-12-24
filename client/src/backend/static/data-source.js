// The data source of the hosted edition: the address of a 5etools copy, or a 5etools ZIP from the device. This file
// has no browser code, so tests can run it in Node.
import {isAllowedDataPath} from "../../../../server/data/loader.js";
import {ZipError, listZip, readPacked, unpack} from "./zip.js";

/** Every 5etools copy has this file. */
const MARKER = "class/index.json";
const MAX_URL = 300;
/** The address that the files of a ZIP seem to have. Nothing ever asks a server for it. */
export const ZIP_BASE = "https://zip.invalid/data/";
/** All wanted files of a ZIP together, still packed. The real data needs much less. */
const MAX_PACKED = 200 * 1024 * 1024;

/** `code` names the text for the user: "source.error.<code>" in en.js. */
export class SourceError extends Error {
	constructor (code) {
		super(`Data source: ${code}`);
		this.code = code;
	}
}

/**
 * The folder of a 5etools copy from what the user typed or copied, for example the address of one of its pages. A
 * page with HTTPS cannot load from HTTP, except from the own device.
 */
export function cleanSourceUrl (text) {
	const typed = String(text ?? "").trim();
	let url;
	try {
		url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
	} catch {
		throw new SourceError("address");
	}
	if (!typed || typed.length > MAX_URL || !["http:", "https:"].includes(url.protocol)) throw new SourceError("address");
	if (url.username || url.password) throw new SourceError("login");
	if (url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw new SourceError("https");
	const folder = url.pathname.replace(/[^/]+\.html?$/i, "").replace(/\/*$/, "/").replace(/\/data\/$/, "/");
	return `${url.origin}${folder}`;
}

const isIndex = json => Boolean(json) && typeof json === "object" && !Array.isArray(json) && Object.values(json).length > 0 && Object.values(json).every(v => typeof v === "string");

/** Load one small file, so that a wrong address says at once what is wrong. A browser does not tell a missing CORS header from a host that is not there. */
export async function checkSourceUrl (url, fetchFile = (...args) => fetch(...args)) {
	let res;
	try {
		res = await fetchFile(`${url}data/${MARKER}`, {credentials: "omit"});
	} catch {
		throw new SourceError("blocked");
	}
	if (!res.ok) throw new SourceError(res.status === 401 || res.status === 403 ? "login" : "noData");
	if (!isIndex(await res.json().catch(() => null))) throw new SourceError("noData");
}

/** The data files of a ZIP, still packed: [{path, method, size, bytes}]. `path` is the one below `data/`. */
export async function readDataZip (blob) {
	const list = await listZip(blob);
	// The ZIP of a repository has everything in one more folder.
	const found = list.map(f => f.path).filter(p => p === `data/${MARKER}` || p.endsWith(`/data/${MARKER}`)).sort((a, b) => a.length - b.length)[0];
	if (!found) throw new ZipError("noData");
	const root = found.slice(0, -MARKER.length);
	const wanted = list.filter(f => f.path.startsWith(root) && isAllowedDataPath(f.path.slice(root.length)));
	if (wanted.reduce((sum, f) => sum + f.packed, 0) > MAX_PACKED) throw new ZipError("tooLarge");
	const files = [];
	for (const f of wanted) files.push({path: f.path.slice(root.length), ...await readPacked(blob, f)});
	let index = null;
	try {
		index = JSON.parse(await unpack(files.find(f => f.path === MARKER)));
	} catch { /* the same message */ }
	if (!isIndex(index)) throw new ZipError("noData");
	return files;
}

/** Stands in for `fetch` in FetchLoader. `read(path)` gives a file of `readDataZip` or nothing. */
export const packedFetch = (base, read) => async href => {
	const file = await read(href.slice(base.length));
	return file ? {ok: true, status: 200, text: () => unpack(file)} : {ok: false, status: 404};
};

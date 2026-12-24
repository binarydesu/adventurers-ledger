// The place of the hosted edition: a page of its own, for example on GitHub Pages. The user selects the data source: the
// address of a 5etools copy, or a ZIP. See `site-place.js` for the exports that both places have.
import {ZIP_BASE, checkSourceUrl, cleanSourceUrl, readDataZip} from "./data-source.js";
import {addBrews, putFiles, readBrews, removeBrew} from "./source-store.js";

const KEY = "ledger.source";
const MAX_BREW_BYTES = 8 * 1024 * 1024;

function read () {
	try {
		const {kind, url, name, at} = JSON.parse(localStorage.getItem(KEY)) || {};
		// Everything on this address can write here, so the address goes through the same check again.
		if (kind === "url") return {kind, url: cleanSourceUrl(url)};
		if (kind === "zip") return {kind, name: String(name), at: String(at)};
	} catch { /* no source, or a damaged one */ }
	return null;
}
const source = read();

export const siteUrl = source?.url || "";
export const hasSource = () => Boolean(source);
export const dataSource = () => (source.kind === "zip" ? {base: ZIP_BASE, saved: true} : {base: `${source.url}data/`});

export async function readContent () {
	return {files: (await readBrews()).map(({name, text}) => ({name, text})), blocklist: [], problems: []};
}

/** A ZIP brings no pictures. This address fails at once, and the pages hide a picture that fails. */
export const pictureUrl = path => (siteUrl ? `${siteUrl}img/${path}` : "data:,");

export async function loadPeer () {
	if (globalThis.Peer) return globalThis.Peer;
	throw Object.assign(new Error("PeerJS is missing"), {type: "library"});
}

// ------------------------------------------------------------------------------------------------
// The page "Backup & data"

/** The rules data belongs to many parts of the app, so a new source or new homebrew starts the page again. */
const restart = () => location.reload();
const save = value => localStorage.setItem(KEY, JSON.stringify(value));

export const setup = {
	source,
	async useUrl (text) {
		const url = cleanSourceUrl(text);
		await checkSourceUrl(url);
		save({kind: "url", url});
		await putFiles([]);
		restart();
	},
	async useZip (file) {
		await putFiles(await readDataZip(file));
		save({kind: "zip", name: file.name.slice(0, 120), at: new Date().toISOString()});
		restart();
	},
	brews: async () => (await readBrews()).map(({id, name, text}) => ({id, name, size: text.length})),
	/** The worker checks the content. Here, only a file that is no homebrew at all gets an answer at once. */
	async addBrews (files) {
		const brews = [];
		for (const file of files) {
			if (file.size > MAX_BREW_BYTES) throw Object.assign(new Error("too large"), {code: "brewTooLarge", file: file.name});
			const text = await file.text();
			let sources;
			try {
				sources = JSON.parse(text)?._meta?.sources;
			} catch { /* the same message */ }
			if (!Array.isArray(sources)) throw Object.assign(new Error("no homebrew"), {code: "notBrew", file: file.name});
			const {full} = sources[0] || {};
			brews.push({name: String(typeof full === "string" && full ? full : file.name).slice(0, 120), text});
		}
		await addBrews(brews);
		restart();
	},
	async removeBrew (id) {
		await removeBrew(id);
		restart();
	},
};

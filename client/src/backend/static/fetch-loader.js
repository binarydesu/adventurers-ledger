// Reads the data files of a 5etools copy in the browser. It has the three methods of DataLoader (server/data/loader.js)
// that the data build uses. There is no cache here.
import {STYLES_FILE} from "../../../../server/data/loader.js";
import {safeJsonParse} from "../../../../server/data/sanitize.js";
import {markOf} from "./built-data.js";

const FILE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.json$/;
const PARALLEL = 8;
/** The code of the error when a host gives no answer at all, for example without a connection. */
export const NO_ANSWER = "no_answer";

// The bestiary and the rule books are more than half of all the data, and only companions, Wild Shape and the pages of a
// DM need them. So the first build leaves them out.
export const BIG = ["bestiary", "bestiary/template.json", "loot.json", "book/book-xdmg.json", "book/book-dmg.json", "book/book-xmm.json"];

/** The books of the bestiary, from its small index. The source list names them, also when the monsters are not loaded. */
export const monsterSources = async loader => Object.keys(await loader.loadJson("bestiary/index.json", {optional: true}) || {});

/** The header for an address with Basic Auth. `login` is {user, pass} or null. */
export function loginHeaders (login) {
	if (!login) return {};
	const bytes = new TextEncoder().encode(`${login.user}:${login.pass}`);
	return {Authorization: `Basic ${btoa(String.fromCharCode(...bytes))}`};
}

export class FetchLoader {
	#free = PARALLEL;
	#queue = [];
	/** What the host said about each file: {name: mark}. See built-data.js. */
	marks = new Map();
	/** False after a file did not load. The data build goes on without some files, but nobody must keep such data. */
	whole = true;

	/**
	 * `skip` lists folders that count as empty and files that count as missing. `styles` is false for data
	 * without a site. `login` is {user, pass} for Basic Auth.
	 * The app keeps what it builds, so the browser asks the host each time whether its own copy of a file is still the
	 * newest. `fresh` is for a build in the background. Nobody keeps it when a file is missing, so it stops at the first
	 * one that does not load.
	 */
	constructor (base, options = {}) {
		const {skip = [], login = null, styles = true, fresh = false, fetchFile = (...args) => fetch(...args)} = options;
		const request = {credentials: "same-origin", headers: loginHeaders(login), cache: "no-cache"};
		Object.assign(this, {base, skip: new Set(skip), styles, fresh, fetchFile, options: request});
	}

	/** Ask only for the mark of a file. */
	async look (rel) {
		return markOf(await this.fetchFile(new URL(rel, this.base).href, {...this.options, method: "HEAD"}));
	}

	async #limited (run) {
		if (this.#free > 0) this.#free--;
		else await new Promise(resolve => this.#queue.push(resolve));
		try {
			return await run();
		} finally {
			const next = this.#queue.shift();
			if (next) next();
			else this.#free++;
		}
	}

	/** An optional file can be missing or damaged. A failed connection is always an error: a class would be missing without a word. */
	async loadJson (rel, {optional = false} = {}) {
		if (this.skip.has(rel)) return null;
		let text;
		try {
			text = await this.#limited(async () => {
				if (this.fresh && !this.whole) throw new Error("Stopped");
				const res = await this.fetchFile(new URL(rel, this.base).href, this.options).catch(e => {
					throw Object.assign(new Error(e.message), {code: NO_ANSWER});
				});
				this.marks.set(rel, markOf(res));
				if (res.status === 404 && optional) return null;
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				return res.text();
			});
			if (text == null) return null;
		} catch (e) {
			this.whole &&= this.marks.get(rel)?.status === 404;
			throw Object.assign(new Error(`${rel}: ${e.message}`), {code: e.code});
		}
		try {
			return safeJsonParse(text, {maxDepth: 80});
		} catch (e) {
			if (optional) return null;
			throw new Error(`${rel}: ${e.message}`, {cause: e});
		}
	}

	/** The style sheet of the site beside the data, or null. The data is whole without it. */
	async loadStyles () {
		if (!this.styles) return null;
		return this.#limited(async () => {
			const res = await this.fetchFile(new URL(`../${STYLES_FILE}`, this.base).href, this.options);
			return res.ok ? res.text() : null;
		}).catch(() => null);
	}

	/** Load all files that the index of a folder lists. */
	async loadIndexed (dir, indexName = "index.json") {
		if (this.skip.has(dir)) return [];
		const index = await this.loadJson(`${dir}/${indexName}`, {optional: indexName !== "index.json"});
		const files = [...new Set(Object.values(index || {}).filter(f => typeof f === "string" && FILE_NAME_RE.test(f)))];
		return (await Promise.all(files.map(f => this.loadJson(`${dir}/${f}`, {optional: true})))).filter(Boolean);
	}
}

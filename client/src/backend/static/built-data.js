// The finished rules data of the last start, so that the next one does not build it again. The hosted edition uses this.
// There are two parts, as in the data build: "bundle", and "monsters" for the pages that need the bestiary.
//
// A part counts only with the same stamp: the build of the app, the source and the homebrew files. For a source with an
// address, a check in the background looks for new data, at most once a day. An open page keeps its data, and the user
// gets a message.
// This file has no browser code, so tests can run it.
import {safeJsonParse} from "../../../../server/data/sanitize.js";
import {MAX_FILE_BYTES, packText, unpackText} from "./zip.js";

/** The files of 5etools can have 80 levels (fetch-loader.js). The finished data puts some more around them. */
const MAX_DEPTH = 100;
/** The list of the versions of 5etools. It changes with each version, also on a host that says little about its files. */
export const VERSIONS_FILE = "changelog.json";

const HOUR = 3600e3;
/** From one check of a source to the next, as in the server edition. Each check asks for all files. */
export const CHECK_EVERY = 24 * HOUR;
/** After a check that did not work. A host that has too many requests gets no more of them at each start. */
export const TRY_AGAIN = HOUR;

/** The page needs these lists of the bundle at once. The data build always makes them (NEEDED_LISTS of the server). */
const LISTS = ["class", "subclass", "classFeature", "subclassFeature", "spell", "race", "subrace", "background", "feat", "optionalfeature", "item", "baseitem"];

/** What a host says about a file. A page can read the ETag of another host only when the host allows it. */
export const markOf = ({status, headers}) => ({
	status,
	tag: headers?.get("ETag")?.replace(/^W\//, "") || null,
	date: headers?.get("Last-Modified") || null,
	length: headers?.get("Content-Length") || null,
});

/** The host is too busy to say anything about its files. Without the method HEAD (501), another question is fine. */
const isBusy = ({status}) => status === 429 || (status >= 500 && status !== 501);

/** True or false, or null when the two marks have nothing in common. */
export function sameMark (a, b) {
	if (a.status !== b.status) return false;
	if (a.status !== 200) return true;
	if (a.tag && b.tag) return a.tag === b.tag;
	// The date has only full seconds, so the size counts too.
	const common = ["date", "length"].filter(f => a[f] && b[f]);
	return common.length ? common.every(f => a[f] === b[f]) : null;
}

/** The result of the data build as plain JSON. The time of the build is no difference. */
export async function pack ({bundle, monsterStats, ...rest}) {
	const {meta, ...lists} = bundle || {};
	return packText(JSON.stringify({
		...rest,
		...(bundle ? {bundle: {...lists, meta: {...meta, builtAt: undefined}}} : {}),
		...(monsterStats ? {monsterStats: [...monsterStats.values()]} : {}),
	}));
}

const isText = x => typeof x === "string";
const isObject = x => Boolean(x) && typeof x === "object" && !Array.isArray(x);

/** The other way. Everything in the browser storage is untrusted, so another form gives an error. */
export async function unpack (part, row) {
	if (!(row.bytes instanceof Uint8Array) || !(row.size <= MAX_FILE_BYTES)) throw new Error("Not the finished data");
	const data = safeJsonParse(await unpackText(row), {maxDepth: MAX_DEPTH});
	const urls = Array.isArray(data?.imageUrls) && data.imageUrls.every(x => Array.isArray(x) && isText(x[0]) && isText(x[1]));
	const {bundle, content, monsterIndex, monsterStats, monsterList, gameTables} = data || {};
	const good = part === "bundle"
		? isObject(bundle?.meta) && Array.isArray(bundle.sources) && LISTS.every(k => Array.isArray(bundle[k]))
			&& Array.isArray(content?.problems)
		: Array.isArray(monsterIndex) && Array.isArray(monsterStats) && monsterStats.every(m => isText(m?.k))
			&& isText(monsterList?.json) && isText(gameTables?.json);
	if (!urls || !good) throw new Error("Not the finished data");
	return part === "bundle" ? data : {...data, monsterStats: new Map(monsterStats.map(m => [m.k, m]))};
}

const sameBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

export class BuiltData {
	#mine;
	#bundle = null; // the id of the bundle that the page has, or that took its place. The monsters must belong to it.
	#checks = Promise.resolve();

	/**
	 * `stamp()` gives the text that a part must have. `db` has read(part), save(rows, dropped) and clear().
	 * `build(part)` builds a part again and gives {packed, marks}. `look(name)` asks the source for the mark of a file.
	 * It is null for a source that cannot change. `onNew()` says that the next start has other data. `now()` is for tests.
	 */
	constructor ({stamp, db, build, look, onNew, now = Date.now}) {
		Object.assign(this, {stamp, db, build, look, onNew, now});
		this.#mine = stamp();
		this.#mine.catch(() => {}); // each use handles it
	}

	/** The row of a part that counts, or null. Another tab can have another source or other homebrew in the meantime. */
	async #row (part) {
		const row = await this.db.read(part);
		return row && row.stamp === await this.#mine ? row : null;
	}

	/** The finished data of a part, or null. A fault in the storage only means that the app builds the data again. */
	async read (part) {
		try {
			const row = await this.#row(part);
			if (!row || (part === "monsters" && (!this.#bundle || row.bundle !== this.#bundle))) return null;
			const data = await unpack(part, row);
			if (part === "bundle") this.#bundle = row.id;
			return data;
		} catch {
			return null;
		}
	}

	async #save (rows, dropped = []) {
		if (await this.stamp() !== await this.#mine) return false;
		await this.db.save(rows, dropped);
		return true;
	}

	async #newRow (part, {packed, marks}) {
		return {...packed, part, marks, next: this.now() + CHECK_EVERY, stamp: await this.#mine, id: `${Date.now()}-${Math.random()}`};
	}

	/** Store what the page has just built. When it does not work, for example in a full storage, the app goes on without it. */
	async keep (part, built) {
		try {
			if (part === "monsters" && (!this.#bundle || (await this.#row("bundle"))?.id !== this.#bundle)) return;
			const row = await this.#newRow(part, built);
			if (part === "monsters") row.bundle = this.#bundle;
			if (await this.#save([row]) && part === "bundle") this.#bundle = row.id;
		} catch { /* the next start builds the data again */ }
	}

	/** Whether the source has other files. Without an answer to compare, it can have some. */
	async #hasChanged (marks) {
		let changed = false;
		let unsure = false;
		const rest = [...marks];
		await Promise.all(Array.from({length: 8}, async () => {
			while (rest.length && !changed) {
				const [name, mark] = rest.pop();
				const seen = await this.look(name);
				if (isBusy(seen)) {
					rest.length = 0;
					throw new Error(`${name}: HTTP ${seen.status}`);
				}
				const same = sameMark(mark, seen);
				if (same === false) changed = true;
				if (same === null) unsure = true;
			}
		}));
		return changed || unsure;
	}

	/** Look for new data in the background, one part after the other, when it is time. */
	check (part) {
		if (this.look) this.#checks = this.#checks.then(() => this.#check(part)).catch(() => {});
		return this.#checks;
	}

	async #check (part) {
		const bundle = await this.#row("bundle");
		const row = part === "bundle" ? bundle : await this.#row(part);
		if (!row || bundle?.id !== this.#bundle || (row !== bundle && row.bundle !== bundle.id)) return;
		// A time that is too far away comes from a wrong clock.
		if (row.next > this.now() && row.next <= this.now() + CHECK_EVERY) return;
		// The check of the bundle has looked at its files already.
		const known = new Set(row === bundle ? [] : bundle.marks.map(([name]) => name));
		let built;
		try {
			built = await this.#hasChanged(row.marks.filter(([name]) => !known.has(name))) ? await this.build(part) : null;
		} catch {
			return void await this.#save([{...row, next: this.now() + TRY_AGAIN}]);
		}
		if (!built || sameBytes(built.packed.bytes, row.bytes)) {
			return void await this.#save([{...row, marks: built?.marks || row.marks, next: this.now() + CHECK_EVERY}]);
		}
		const next = await this.#newRow(part, built);
		const rows = [next];
		if (row !== bundle) next.bundle = bundle.id;
		else if ((await this.#row("monsters"))?.bundle === row.id) {
			const monsters = await this.build("monsters").catch(() => null);
			if (monsters) rows.push({...await this.#newRow("monsters", monsters), bundle: next.id});
		}
		try {
			if (!await this.#save(rows, row === bundle ? ["monsters"] : [])) return;
			if (row === bundle) this.#bundle = next.id;
		} catch {
			// The storage has no room for the new data. Without the old one, the next start builds it.
			await this.db.clear();
			this.#bundle = null;
		}
		this.onNew();
	}
}

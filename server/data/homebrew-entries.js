// What the homebrew files of a build give to the lists of the data. A file gives only entries of its own sources, and
// none of these is an official source. So a file can never replace an official entry, also not when it was uploaded
// before the official data was there.

import {sourceOf} from "../../shared/engine/data-index.js";
import {lc} from "../../shared/util.js";

const sourcesOf = brew => new Set((brew.data?._meta?.sources || []).map(s => lc(s?.json)).filter(Boolean));

export class HomebrewEntries {
	/** `official` has the official sources in lower case. A file with one of them is out: its id and the source are in `clashes`. */
	constructor (brews, official) {
		this.files = [];
		this.clashes = new Map();
		this.sources = new Map(); // id of a file -> its sources
		for (const brew of brews) {
			const own = sourcesOf(brew);
			const clash = [...own].find(s => official.has(s));
			if (clash) this.clashes.set(brew.id, clash);
			else {
				this.files.push(brew);
				this.sources.set(brew.id, own);
			}
		}
	}

	/** The entries of a list, of all files. `_brew` is the id of the file. */
	entries (prop) {
		return this.files.flatMap(brew => this.#own(brew, prop).map(e => ({...e, _brew: brew.id})));
	}

	/** The entries with the pictures of a kind, such as "raceFluff". They are no entries of the data and get no mark. */
	fluff (prop) {
		return this.files.flatMap(brew => this.#own(brew, prop));
	}

	#own (brew, prop) {
		const list = brew.data?.[prop];
		if (!Array.isArray(list)) return [];
		const own = this.sources.get(brew.id);
		return list.filter(e => e && typeof e === "object" && own.has(lc(sourceOf(prop, e))));
	}

	/** An entry that comes from a homebrew entry, such as a version of it: it has a source of the same file, and it stays marked. */
	markLike (child, {_brew, source}) {
		if (!_brew) return child;
		const isOwn = typeof child.source === "string" && this.sources.get(_brew)?.has(lc(child.source));
		return {...child, _brew, source: isOwn ? child.source : source};
	}
}

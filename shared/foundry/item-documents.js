// The item documents of an export: their ids, their texts and the fields that each type has. The files that make the
// items (origin-items.js, spell-items.js, inventory-items.js) add them here.

import {FOUNDRY_FLAG, FOUNDRY_LIMITS} from "./format.js";
import {entriesToHtml, escapeHtml} from "./text.js";
import {FIVETOOLS_PAGES, siteLink} from "../tags.js";
import {lc} from "../util.js";

export const slug = s => lc(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";

const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** 16 characters that depend only on the text and the salt. */
function hashId (text, salt) {
	let h1 = 0xdeadbeef ^ salt;
	let h2 = 0x41c6ce57 ^ salt;
	for (let i = 0; i < text.length; ++i) {
		const c = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ c, 2654435761);
		h2 = Math.imul(h2 ^ c, 1597334677);
	}
	let a = (Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)) >>> 0;
	let id = "";
	for (let i = 0; i < 16; ++i) {
		a = (Math.imul(a ^ (a >>> 15), 2246822507) + 0x9e3779b9 + i) >>> 0;
		id += ID_ALPHABET[a % ID_ALPHABET.length];
	}
	return id;
}

/** What an entry is in the 5etools data, for the flags. The macro for Plutonium finds the entry with it (client/src/foundry/plutonium-macro.js). */
export const entity = (prop, ent, more = {}) => ({entity: {prop, name: ent.name, source: ent.source, ...more}});

export class ItemDocuments {
	#usedIds = new Set();

	/** `website` is the address of the 5etools website of the user, for the links in the texts, or null. */
	constructor ({idx, ruleset, website}) {
		this.idx = idx;
		this.ruleset = ruleset;
		this.site = website ? {base: website, official: source => this.#isOfficial(source)} : null;
		this.items = [];
	}

	#isOfficial (source) {
		const known = this.idx.sourceById.get(lc(source));
		return Boolean(known) && !known.homebrew;
	}

	/** An id of a document. Foundry wants [A-Za-z0-9]{16}. The same character always gets the same ids. */
	makeId (seed) {
		for (let salt = 0; ; ++salt) {
			const id = hashId(String(seed), salt);
			if (this.#usedIds.has(id)) continue;
			this.#usedIds.add(id);
			return id;
		}
	}

	/** Add an item. `flags` are the ones of this app. Two items of the same type and name need a `seed` each. */
	add ({type, name, img, system, flags, seed = `${type}|${name}`}) {
		const item = {
			_id: this.makeId(seed),
			name: String(name).slice(0, 200),
			type, img, system,
			effects: [],
			folder: null,
			sort: (this.items.length + 1) * 100000,
			ownership: {default: 0},
			flags: {[FOUNDRY_FLAG]: flags},
		};
		this.items.push(item);
		return item;
	}

	/** The flags of this app at an item. */
	flagsOf (item) {
		return item.flags[FOUNDRY_FLAG];
	}

	/** A line with a link to the page of an entry. `tag`: a tag of 5etools. Empty for homebrew and without a website. */
	pageLine (tag, ent) {
		const href = this.site && ent?.name && this.site.official(ent.source) ? siteLink(this.site.base, FIVETOOLS_PAGES[tag], ent) : null;
		if (!href) return "";
		const page = ent.page ? `, p. ${escapeHtml(ent.page)}` : "";
		return `<p><em><a href="${escapeHtml(href)}">${escapeHtml(ent.name)} (${escapeHtml(ent.source)}${page})</a></em></p>`;
	}

	/** Entries as HTML, with the text of the features that they name. */
	fullText (entries, max = FOUNDRY_LIMITS.descriptionChars) {
		return entriesToHtml(entries, max, this.idx, this.site);
	}

	/** The description of an item: the text of the entry, and with a tag the link to its page. */
	description (entries, tag = null, ent = null) {
		const html = entriesToHtml(entries, FOUNDRY_LIMITS.descriptionChars, null, this.site);
		return {value: `${html}${tag ? this.pageLine(tag, ent) : ""}`, chat: ""};
	}

	/** Where an entry comes from, for `system.source`. */
	sourceOf (ent) {
		return {
			book: String(ent?.source ?? "").slice(0, 80),
			page: Number.isInteger(ent?.page) && ent.page > 0 ? String(ent.page) : "",
			custom: "",
			license: "",
			rules: this.ruleset,
		};
	}
}

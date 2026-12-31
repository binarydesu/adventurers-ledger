// The invite of a party: `<code>.<secret>`. The code is the address of the table, and the secret proves that a player has
// the invite. A link also has a copy of the settings of the party after "?p=", so that a player can make a character while
// the table is closed. A link can come from anybody, so `settingsOf` checks each part as an answer of a table.
import {address, readParty, readSourceOffer} from "./answers.js";
import {INVITE_SOURCES} from "./invite-sources.js";

const INVITE_RE = /(?:^|\/)([A-Z2-7]{26})\.([A-Z2-7]{26})$/i;
const SETTINGS_RE = /\?p=([A-Za-z0-9_-]{1,8000})$/;
/** The form of the settings. A link with another form counts as a link without settings. */
const FORM = 1;
const MODES = ["all", "whitelist", "blacklist"];
const MAX_BREW_SOURCES = 100;

const plainInvite = text => String(text || "").trim().replace(/\?.*$/, "");

/** The invite of a link or of a pasted code, or null. */
export function parseInvite (text) {
	const m = INVITE_RE.exec(plainInvite(text));
	return m ? {code: m[1].toUpperCase(), secret: m[2].toUpperCase()} : null;
}

export const isInvite = text => parseInvite(text) !== null;

const toBase64 = bytes => btoa(Array.from(bytes, b => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64 = text => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

/** One bit for each known book of `list`. */
function packBooks (list) {
	const wanted = new Set(list);
	const bytes = new Uint8Array(Math.ceil(INVITE_SOURCES.length / 8));
	INVITE_SOURCES.forEach((source, i) => {
		if (wanted.has(source)) bytes[i >> 3] |= 1 << (i % 8);
	});
	return list.length ? toBase64(bytes) : "";
}

function unpackBooks (text) {
	const bytes = fromBase64(text);
	const has = i => Boolean((bytes[i >> 3] >> (i % 8)) & 1);
	for (let i = INVITE_SOURCES.length; i < bytes.length * 8; i++) if (has(i)) throw new Error("a book that only a newer app knows");
	return INVITE_SOURCES.filter((_, i) => has(i));
}

/**
 * The last part of the link: the invite `<code>.<secret>` with the settings of `party`. `dm` is the name of the DM,
 * `brews` has the abbreviations of the homebrew, and `repo` the address of the repository that the DM has it from. `source` says
 * where the rules data is ({kind, url, images}), or is null.
 */
export function packInvite (invite, {party, dm, brews = [], repo = null, source = null}) {
	const {id, name, ruleset, sourcePolicy: {mode, list}, variants, leveling, playersAddItems} = party;
	const others = list.filter(s => !INVITE_SOURCES.includes(s));
	const rules = [leveling?.averageHp === true, leveling?.multiclass !== false, playersAddItems !== false].map(Number);
	const from = source?.url ? [source.kind, source.url, source.images || 0] : 0;
	const books = [MODES.indexOf(mode), packBooks(list), others];
	const parts = [FORM, id, name, dm, Number(ruleset), ...books, variants || 0, rules, brews.slice(0, MAX_BREW_SOURCES), from, repo || 0];
	return `${invite}?p=${toBase64(new TextEncoder().encode(JSON.stringify(parts)))}`;
}

/**
 * The settings in a link, or null: {party, brews, repo, source}. The party has the form of an answer of the table. The players
 * gain levels freely in it, because only the table can release levels.
 */
export function settingsOf (text) {
	const packed = SETTINGS_RE.exec(String(text || "").trim())?.[1];
	if (!packed) return null;
	try {
		const [form, id, name, dm, ruleset, mode, books, others, variants, rules, brews, from, repo] = JSON.parse(new TextDecoder().decode(fromBase64(packed)));
		if (form !== FORM) return null;
		const [averageHp, multiclass, playersAddItems] = rules.map(Boolean);
		const party = readParty({
			id, name, dm, ruleset: String(ruleset), sourcePolicy: {mode: MODES[mode], list: [...unpackBooks(books), ...others]}, variants, playersAddItems,
			leveling: {mode: "free", averageHp, multiclass}, members: [],
		});
		const source = from ? readSourceOffer({kind: from[0], url: from[1], images: from[2]}) : null;
		return {party, brews: brews.filter(s => typeof s === "string" && s.length <= 80).slice(0, MAX_BREW_SOURCES), repo: address(repo), source};
	} catch {
		return null; // cut by a messenger, or not from this app
	}
}

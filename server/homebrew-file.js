// Reads a homebrew file in the 5etools format. The file is untrusted: only the lists that the app uses stay, with
// entries of the sources that the file declares itself.
import {FLUFF_PROPS, slimFluff} from "./data/brew-images.js";
import {DataError, safeJsonParse} from "./data/sanitize.js";
import {SOURCE_ID_RE} from "../shared/engine/sources.js";
import {sourceOf} from "../shared/engine/data-index.js";

/** The lists of a homebrew file that the app uses. An adventure or a book has none of them. */
const BREW_PROPS = [
	"class", "subclass", "classFeature", "subclassFeature", "race", "subrace", "background", "feat", "optionalfeature", "spell",
	"item", "baseitem", "magicvariant", "monster", "language", "condition", "skill", "itemMastery",
];
// The largest file of the public homebrew list has 39 sources.
const MAX_SOURCES = 50;
const MAX_ENTRIES = 5000;
const MAX_TYPE_NAMES = 200;
/** So many names of entries that were left out go into the answer. */
const NAMES_SHOWN = 5;

/** The file has a source that is official now. A restore leaves such a file out, like the build of the data. */
export class OfficialSourceError extends DataError {}

export const hasContent = file => BREW_PROPS.some(prop => Array.isArray(file?.[prop]) && file[prop].length);

/** A label in a homebrew file is a text or a number, for example a version. */
const labelOf = v => (["string", "number"].includes(typeof v) ? String(v) : "");

function readSource (s, isOfficial) {
	if (!s || typeof s.json !== "string" || !SOURCE_ID_RE.test(s.json)) throw new DataError("Invalid source id in _meta.sources");
	if (isOfficial(s.json)) throw new OfficialSourceError(`Source "${s.json}" collides with an official source`);
	return {
		json: s.json,
		full: (labelOf(s.full) || s.json).slice(0, 200),
		abbreviation: (labelOf(s.abbreviation) || s.json).slice(0, 40),
		authors: Array.isArray(s.authors) ? s.authors.slice(0, 10).map(a => labelOf(a).slice(0, 80)) : [],
		version: labelOf(s.version).slice(0, 40),
	};
}

/** The names of own option types ("HT" is "Heritage Trait"). Without them, the lists show only the codes. */
function readTypeNames (types) {
	return Object.entries(types && typeof types === "object" ? types : {})
		.filter(([code, label]) => code.length <= 40 && typeof label === "string" && label)
		.slice(0, MAX_TYPE_NAMES)
		.map(([code, label]) => [code, label.slice(0, 80)]);
}

function readMeta (meta, sources) {
	const typeNames = readTypeNames(meta.optionalFeatureTypes);
	return {
		sources,
		// Many files name their rules year only here. Only the two known values stay.
		...(meta.edition === "one" || meta.edition === "classic" ? {edition: meta.edition} : {}),
		...(typeNames.length ? {optionalFeatureTypes: Object.fromEntries(typeNames)} : {}),
	};
}

/**
 * An entry that copies another one can leave out its name, because 5etools takes it from the other one. A subclass can
 * leave out its short name too. The build finds an entry by these names, so they are filled in here.
 */
function withCopiedName (e) {
	if (!e || typeof e !== "object" || e.name !== undefined || typeof e._copy?.name !== "string") return e;
	const {name, shortName} = e._copy;
	return {...e, name, ...(e.shortName === undefined && typeof shortName === "string" ? {shortName} : {})};
}

const hasName = e => typeof e.name === "string" && e.name.length <= 200;

/**
 * Checks the text of a homebrew file. `isOfficial(id)` says whether a source id belongs to the official data: a file must
 * not shadow it. Returns {data, count, sources, leftOut}. `data` is the file without its unknown lists, and `leftOut` is
 * null or {n, names} with the entries that have no usable name, or a source that `_meta.sources` does not have.
 */
export function readHomebrewFile (text, {maxBytes, isOfficial}) {
	const json = safeJsonParse(text, {maxDepth: 40, maxBytes});
	if (!json || typeof json !== "object" || Array.isArray(json)) throw new DataError("Homebrew must be a JSON object");
	const declared = json._meta?.sources;
	if (!Array.isArray(declared) || !declared.length || declared.length > MAX_SOURCES) {
		throw new DataError(`Homebrew needs _meta.sources (1-${MAX_SOURCES} entries)`);
	}
	const sources = declared.map(s => readSource(s, isOfficial));
	const ids = new Set(sources.map(s => s.json.toLowerCase()));
	const isOwn = source => typeof source === "string" && ids.has(source.toLowerCase());

	const data = {_meta: readMeta(json._meta, sources)};
	let count = 0;
	const leftOut = {n: 0, names: []};
	for (const prop of BREW_PROPS) {
		if (!Array.isArray(json[prop])) continue;
		const isUsable = e => e && typeof e === "object" && !Array.isArray(e) && hasName(e) && isOwn(sourceOf(prop, e));
		const all = json[prop].map(withCopiedName);
		const list = all.filter(isUsable);
		if (list.length) data[prop] = list.slice(0, MAX_ENTRIES);
		count += list.length;
		leftOut.n += all.length - list.length;
		for (const e of all) {
			if (leftOut.names.length >= NAMES_SHOWN) break;
			if (typeof e?.name === "string" && !list.includes(e)) leftOut.names.push(e.name.slice(0, 120));
		}
	}
	// The pictures stand in lists of their own. They are no entries, so they do not count.
	for (const prop of FLUFF_PROPS) {
		if (!Array.isArray(json[prop])) continue;
		const usable = json[prop].filter(f => f && typeof f === "object" && hasName(f) && isOwn(f.source));
		const list = usable.slice(0, MAX_ENTRIES).map(slimFluff).filter(Boolean);
		if (list.length) data[prop] = list;
	}
	if (!count && !hasContent(json)) {
		throw new DataError("The file has nothing for a character sheet or a stat block, for example only an adventure or a book");
	}
	if (!count) throw new DataError("No usable entities found (entity sources must match _meta.sources)");
	return {data, count, sources, leftOut: leftOut.n ? leftOut : null};
}

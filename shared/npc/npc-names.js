// The two names of an NPC: the real one, and the one for the players (`playersName`). Before the DM shows the real name,
// no text and no picture for a player may have it. Pure functions, for the server, the table and the pages of the DM.

/** Words that tell nothing about a name. */
const SMALL = new Set([
	"a", "al", "an", "and", "as", "at", "by", "da", "de", "del", "der", "des", "di", "du", "el", "for", "from", "in", "la", "le",
	"of", "on", "or", "the", "to", "van", "von", "with",
]);
const wordsOf = text => String(text ?? "").match(/\p{L}+/gu) || [];
const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The words of the real name that the name for the players does not have. */
function secretWords (name, shown) {
	const known = new Set(wordsOf(shown).map(w => w.toLowerCase()));
	return [...new Set(wordsOf(name))].filter(w => w.length > 1 && !SMALL.has(w.toLowerCase()) && !known.has(w.toLowerCase()));
}

/** A pattern for a word that starts with a capital letter. The other letters can be of any kind, as in "McDonald". */
const capitalized = word => [...word].map((c, i) => (i ? `(?:${c.toLowerCase()}|${c.toUpperCase()})` : c.toUpperCase())).join("");

/** The name without the number of a combatant: "Bandit 2" is "Bandit". */
export const baseName = name => String(name).replace(/ \d+$/, "");

/**
 * A text for the dice log without the real name: `shown` stands in its place. `names` are the real names, for example the
 * one of the fight and the one of now. The whole name goes in any case, a word of it only with a capital letter or as
 * the name has it ("deVir"), because "guard" in a sentence is not the name "Guard".
 */
export function maskName (text, names, shown) {
	let out = String(text);
	const replace = (part, flags) => {
		out = out.replace(new RegExp(`(^|[^\\p{L}\\p{N}])(?:${part})(?![\\p{L}\\p{N}])`, flags), (_, before) => before + shown);
	};
	for (const name of names) {
		if (name && !shown.toLowerCase().includes(name.toLowerCase())) replace(escaped(name), "giu");
	}
	const words = names.flatMap(name => secretWords(name, shown)).flatMap(w => [capitalized(w), ...(w === w.toLowerCase() ? [] : [w])]);
	if (words.length) replace(`(?:${words.join("|")})(?:[\\s-]+(?:${words.join("|")}))*`, "gu");
	return out;
}

/** Whether the address of a picture tells a part of the real name. */
export function tellsName (path, name, shown) {
	let file = path;
	try {
		file = decodeURIComponent(path);
	} catch { /* a "%" of its own */ }
	// A file name often has no accents.
	const [inPath, real, known] = [file, name, shown].map(x => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
	const words = new Set(wordsOf(inPath.split("/").at(-1)));
	return secretWords(real, known).some(w => words.has(w)) || (inPath.includes(real) && !known.includes(real));
}

/** What the players see of a combatant that the DM runs: {name, token}. */
export function shownTo (c) {
	const {name, playersName, revealed, token = null} = c;
	if (!playersName || revealed) return {name, token};
	return {name: playersName, token: token && tellsName(token, baseName(name), playersName) ? null : token};
}

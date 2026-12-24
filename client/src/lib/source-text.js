/** The short name of a source as the 5etools site shows it, for example "PHB'24" for XPHB. Without one, it is the id. */
export function sourceText (idx, id) {
	return idx?.sourceById.get(String(id || "").toLowerCase())?.abbreviation || id;
}

/** The short name of a source as the 5etools site shows it, for example "PHB'24" for XPHB. Without one, it is the id. */
export function sourceText (idx, id) {
	return idx?.sourceById.get(String(id || "").toLowerCase())?.abbreviation || id;
}

/** The color of a source: its own one, or the one of all homebrew or of all playtest material. `info` is its row in the source list. */
export function sourceClass (info) {
	if (info?.colors) return "src--own";
	if (info?.homebrew) return "src--brew";
	return info?.group === "ua" ? "src--ua" : "";
}

export const sourceStyle = info => (info?.colors ? {"--src-day": info.colors.day, "--src-night": info.colors.night} : undefined);

/**
 * The filter groups with the books of the group "source" under their short names, and the full name as `title`. The
 * values stay the ids, so stored filters keep working.
 */
export function withBookNames (filters, idx) {
	const named = ({value}) => ({value, label: sourceText(idx, value), title: idx?.sourceById.get(value.toLowerCase())?.name || value});
	return filters.map(group => (group.id === "source"
		? {...group, options: group.options.map(named).sort((a, b) => a.label.localeCompare(b.label, "en", {numeric: true}))}
		: group));
}

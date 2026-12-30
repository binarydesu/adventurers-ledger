// Whether a source is there already: one of the homebrew files, or an official one. An official source is no file of a
// homebrew repository.
import {useCallback, useMemo} from "react";
import {SOURCE_NAMES} from "@shared/source-names.js";
import {useApp} from "../../lib/app.jsx";

/** `installedSources` has the lower-case source abbreviations of the homebrew files. */
export function useHasSource (installedSources) {
	const {idx} = useApp();
	const official = useMemo(() => new Set([...Object.keys(SOURCE_NAMES), ...(idx?.sources || []).filter(s => !s.homebrew).map(s => s.id)]
		.map(id => id.toLowerCase())), [idx]);
	return useCallback(source => {
		const id = source.toLowerCase();
		return installedSources.has(id) || official.has(id);
	}, [installedSources, official]);
}

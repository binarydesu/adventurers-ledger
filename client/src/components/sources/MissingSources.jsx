// A file that the user adds alone (from the device or from an address) does not bring the files that it needs. The page
// names the sources that are missing, and fetches nothing.
import {useMemo} from "react";
import {useT} from "../../i18n/index.js";
import {Banner} from "../ui.jsx";
import {neededSources} from "./brew-needs.js";
import {useHasSource} from "./useHasSource.js";

/** What an added file needs, as {name, sources}. The text is one that the upload took. */
export const needsOf = (name, text) => ({name, sources: neededSources(JSON.parse(text))});

/** One line for each file of `needs` with a source that is still missing. A source that the user adds later leaves it. */
export function MissingSources ({needs, installedSources, onClose}) {
	const t = useT();
	const has = useHasSource(installedSources);
	const lines = useMemo(() => needs.map(({name, sources}) => ({name, missing: sources.filter(s => !has(s))}))
		.filter(line => line.missing.length), [needs, has]);
	if (!lines.length) return null;
	return <Banner onClose={onClose}>
		<ul className="small list-plain banner__text">
			{lines.map(({name, missing}) => <li key={name}>{t("brew.needsSources", {name, sources: missing.join(", ")})}</li>)}
		</ul>
	</Banner>;
}

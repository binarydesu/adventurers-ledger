// The name of what gives a bonus or a penalty, such as "Dueling" in "+2 with Dueling". A click shows its rules, so the
// player can read when it counts. A name without an entry, such as the one of an own effect, stays text.
import {createContext, Fragment, useContext, useMemo} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {sourceFinder} from "../../lib/source-details.js";

const Sources = createContext(null);

/** `about` what the finder needs, see sourceFinder. Without this provider, the names are plain text. */
export function SourcesProvider ({char, sheet, features, idx, children}) {
	const find = useMemo(() => sourceFinder({char, sheet, features, idx}), [char, sheet, features, idx]);
	return <Sources.Provider value={find}>{children}</Sources.Provider>;
}

export function SourceName ({name}) {
	const t = useT();
	const {setPopover} = useApp();
	const details = useContext(Sources)?.(name);
	if (!details) return name;
	return <button type="button" className="name-link" title={t("why.showRule")} aria-haspopup="dialog" onClick={() => setPopover(details)}>{name}</button>;
}

/**
 * A text of the app with names in it: "Advantage: {names}". `list` has {key, node} for each name, and the names stand
 * where the text has {names}.
 */
export function TextWithNames ({id, params = {}, list}) {
	const t = useT();
	const [before, after = ""] = t(id, {...params, names: "\u0000"}).split("\u0000");
	return <>{before}{list.map(({key, node}, i) => <Fragment key={key}>{i ? ", " : ""}{node}</Fragment>)}{after}</>;
}

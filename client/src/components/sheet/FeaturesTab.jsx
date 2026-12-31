// The features of the sheet, grouped by where they come from, with a search.
import {useMemo, useRef, useState} from "react";
import {useT} from "../../i18n/index.js";
import {aboutFeature} from "@shared/engine/text-numbers.js";
import {SourceBadge} from "../ui.jsx";
import {Entries} from "../Entries.jsx";
import {NotAppliedPanel} from "../sources/Findings.jsx";
import {originGroup} from "./ActionRows.jsx";
import {ModeList} from "./Modes.jsx";
import {StateList} from "./States.jsx";
import {useOnlyText} from "./only-text.js";

/** [[label of the origin, {features, modes, states}]] of all that fits the search. */
function featureGroups (result, t, needle) {
	const out = new Map();
	const groupOf = origin => {
		const label = originGroup(origin, t);
		if (!out.has(label)) out.set(label, {features: [], modes: [], states: []});
		return out.get(label);
	};
	const fits = f => !needle || f.name.toLowerCase().includes(needle);
	for (const f of result.features) if (!f.hiddenInList && fits(f)) groupOf(f.origin).features.push(f);
	for (const mode of result.sheet.modes || []) if (fits(mode)) groupOf(mode.origin).modes.push(mode);
	for (const one of result.sheet.states || []) if (fits(one)) groupOf(one.origin).states.push(one);
	return [...out.entries()];
}

/** Opens or closes every feature below `root`. */
function setOpen (open, root) {
	root?.querySelectorAll("details.feature").forEach(d => {
		d.open = open;
	});
}

/** Names the values of a feature that the sheet does not have. `kinds` is undefined when there are none. */
function OnlyTextNote ({kinds, t}) {
	if (!kinds) return null;
	return <p className="small muted">{t("sheet.onlyText.note", {values: kinds.map(kind => t(`sheet.onlyText.kind.${kind}`)).join(", ")})}</p>;
}

/** `setState` is null for a viewer who cannot change the play state. */
export function FeaturesTab ({char, idx, result, setState}) {
	const t = useT();
	const wrap = useRef(null);
	const onlyText = useOnlyText(char, idx, result.features);
	const [query, setQuery] = useState("");
	const needle = query.trim().toLowerCase();
	const groups = useMemo(() => featureGroups(result, t, needle), [result, t, needle]);
	// The same object each time, so that a text is read once.
	const about = useMemo(() => new Map(result.features.map(f => [f, aboutFeature(f, result.sheet)])), [result]);
	const categoryButton = (name, symbol, open, label) => <button type="button" className="plain-btn small" aria-label={`${name}: ${label}`}
		onClick={e => setOpen(open, e.currentTarget.closest(".panel"))}>{symbol}</button>;
	return <div ref={wrap}>
		<div className="row small feature-tools" role="group" aria-label={t("sheet.features")}>
			<input type="search" className="feature-tools__search" value={query} placeholder={t("sheet.featureSearch")} aria-label={t("sheet.featureSearch")}
				onChange={e => setQuery(e.target.value)} />
			<button type="button" className="btn btn-sm" onClick={() => setOpen(true, wrap.current)}>{"▾ "}{t("sheet.expandAll")}</button>
			<button type="button" className="btn btn-sm" onClick={() => setOpen(false, wrap.current)}>{"▸ "}{t("sheet.collapseAll")}</button>
		</div>
		{needle && !groups.length ? <p className="muted" role="status">{t("sheet.featureSearchEmpty", {text: query.trim()})}</p> : null}
		{groups.map(([label, {features, modes, states}]) => <div key={label} className="panel">
			<div className="panel__head"><h3 className="panel__title">{label}</h3><span className="grow" />
				{categoryButton(t("sheet.expandCategory"), "▾", true, label)}
				{categoryButton(t("sheet.collapseCategory"), "▸", false, label)}</div>
			<div className="panel__body">
				<ModeList modes={modes} setState={setState} sheet={result.sheet} />
				<StateList states={states} state={char.state || {}} setState={setState} sheet={result.sheet} />
				{features.map((f, i) => <details key={`${needle ? "found" : ""}${f.name}${i}`} className="feature" open={Boolean(needle)}>
					<summary>
						<span className="name">{f.name}</span>
						{f.picked?.length ? <span className="small">{f.picked.join(", ")}</span> : null}
						{f.origin?.level ? <span className="small muted">{t("common.level")} {f.origin.level}</span> : null}
						{onlyText.has(f) ? <span className="small muted feature__only-text">{t("sheet.onlyText.tag")}</span> : null}
						<SourceBadge source={f.source} />
					</summary>
					<div className="body">
						<OnlyTextNote kinds={onlyText.get(f)} t={t} />
						<Entries entries={f.entries} ctx={{label: f.name, about: about.get(f)}} />
					</div>
				</details>)}
			</div>
		</div>)}
		{needle ? null : <NotAppliedPanel warnings={result.warnings} t={t} />}
	</div>;
}

// Which sources the server offers: a block list or an allow list.
import {useMemo} from "react";
import {useT} from "../../i18n/index.js";
import {addSources, sourcesOfEdition} from "@shared/engine/sources.js";
import {SourceList} from "../sources/SourceList.jsx";

const notOfficial = ["ua", "homebrew", "other"];

/** The mode of the list, the quick choices and the sources. `onSwitch(mode)` asks before it empties a list. */
export function SourceRules ({policy, setPolicy, sources, onSwitch}) {
	const t = useT();
	const listed = useMemo(() => new Set((policy.sources || []).map(x => x.toLowerCase())), [policy]);
	const white = policy.mode === "whitelist";
	const setSources = list => setPolicy({...policy, sources: [...new Set(list)]});
	const pick = (ids, on) => {
		const gone = new Set(ids.map(id => id.toLowerCase()));
		setSources(on ? addSources(policy.sources, ids) : policy.sources.filter(id => !gone.has(id.toLowerCase())));
	};
	const idsOf = pred => (sources || []).filter(pred).map(x => x.id);
	const switchMode = mode => {
		if (policy.mode === mode) return;
		// The checked sources mean the opposite in the other mode: start with an empty list.
		if (policy.sources.length) onSwitch(mode);
		else setPolicy({...policy, mode});
	};
	const quick = (name, list) => <button type="button" className="btn btn-xs" onClick={() => setSources(list())}>{t(`content.quick.${name}`)}</button>;
	const addGroup = (name, group) => quick(name, () => [...policy.sources, ...idsOf(x => x.group === group)]);
	let hint = t("content.mode.blacklistHint");
	if (white) hint = policy.sources.length ? t("content.mode.whitelistHint") : t("content.mode.whitelistEmpty");
	const count = {n: policy.sources.length, s: policy.sources.length === 1 ? "" : "s"};
	return <>
		<div className="row mb wrap">
			<div className="btn-group">
				{["blacklist", "whitelist"].map(mode => <button key={mode} type="button" className={`btn btn-sm${policy.mode === mode ? " active" : ""}`}
					aria-pressed={policy.mode === mode} onClick={() => switchMode(mode)}>{t(`content.mode.${mode}`)}</button>)}
			</div>
			<span className="small muted">{hint}</span>
		</div>
		<div className="row mb wrap">
			<span className="small muted">{t("content.quick")}:</span>
			{white ? <>
				{quick("core", () => idsOf(x => x.group === "core"))}
				{quick("official", () => idsOf(x => !notOfficial.includes(x.group)))}
			</> : <>
				{addGroup("ua", "ua")}
				{addGroup("adventures", "adventure")}
				{addGroup("other", "other")}
				{addGroup("homebrew", "homebrew")}
			</>}
			{/* Check every source of one rules year, in addition to the checked ones. */}
			{["2014", "2024"].map(year => <button key={year} type="button" className="btn btn-xs"
				onClick={() => setSources(addSources(policy.sources, sourcesOfEdition(sources, year)))}>{t("content.quick.year", {year})}</button>)}
			{quick("clear", () => [])}
			<span className="small muted">{t(white ? "content.countAllowed" : "content.countBlocked", count)}</span>
		</div>
		<SourceList sources={sources || []} picked={listed} onPick={pick} />
	</>;
}

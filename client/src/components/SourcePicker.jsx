// The choice of the allowed sources, for a party or for one character.
import {useMemo, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {defaultCoreSources, sourcesOfEdition, addSources} from "@shared/engine/sources.js";
import {mergeIntoSourcePolicy, POLICY_LIMITS} from "@shared/engine/blocklist.js";
import {BlocklistImport, countText} from "./BlocklistImport.jsx";
import {Modal} from "./ui.jsx";

/** The groups of sources that 5etools knows. A source of any other group is in "Other". */
const GROUP_LABELS = {core: "Core", supplement: "Supplements", setting: "Settings", "setting-alt": "Other settings", "supplement-alt": "Other supplements", adventure: "Adventures", ua: "Unearthed Arcana", other: "Other", homebrew: "Homebrew"};

/** `forParty`: a 5etools blocklist can fill the list. */
export function SourcePicker ({policy, onChange, ruleset, forParty = false}) {
	const t = useT();
	const {idx} = useApp();
	// Sources the admin blocked for the whole server are not offered.
	const sources = (idx?.sources || []).filter(s => !s.blocked);
	const set = new Set((policy.list || []).map(s => s.toLowerCase()));
	const toggle = id => {
		const next = set.has(id.toLowerCase()) ? policy.list.filter(s => s.toLowerCase() !== id.toLowerCase()) : [...policy.list, id];
		onChange({...policy, list: next});
	};
	const groups = useMemo(() => {
		const out = new Map();
		for (const s of sources) {
			const g = s.homebrew ? "homebrew" : Object.hasOwn(GROUP_LABELS, s.group || "") ? s.group : "other";
			if (!out.has(g)) out.set(g, []);
			out.get(g).push(s);
		}
		return [...out.entries()];
	}, [sources]);
	/** A 5etools blocklist gives a party whole sources only. */
	const planImport = parsed => {
		// The server already hides these sources from every party.
		const closed = new Set((idx?.sources || []).filter(s => s.blocked).map(s => s.id));
		const res = mergeIntoSourcePolicy(policy, parsed.sources.filter(id => !closed.has(id)));
		const count = n => countText(t, "sources", n);
		const entries = parsed.entities.length + parsed.skipped.filter(s => s.reason === "unknownSource").length;
		const closedCount = parsed.sources.filter(id => closed.has(id)).length;
		const notes = [entries ? t("content.import.partyEntries", {entries: countText(t, "entries", entries)}) : t("content.import.partyNoEntries")];
		if (res.sources.already) notes.push(t("content.import.alreadySources", {sources: count(res.sources.already)}));
		if (closedCount) notes.push(t("content.import.partyServerBlocked", {sources: count(closedCount)}));
		if (policy.mode === "all" && res.sources.blocked) notes.push(t("content.import.partyNewMode"));
		const problems = {allowListEmptied: t("content.import.problem.partyEmptied"), tooLong: t("content.import.problem.tooLong")};
		return {
			headline: t("content.import.willBlockSources", {sources: count(res.sources.blocked)}),
			warning: res.problem ? problems[res.problem] : null,
			notes,
			apply: res.sources.blocked ? () => onChange(res.policy) : null,
		};
	};
	return <div>
		<div className="row mb">
			<select value={policy.mode} onChange={e => onChange({...policy, mode: e.target.value})} aria-label={t("party.sources")}>
				<option value="all">{t("party.sources.all")}</option>
				<option value="whitelist">{t("party.sources.whitelist")}</option>
				<option value="blacklist">{t("party.sources.blacklist")}</option>
			</select>
			<span className="small muted">{t("party.sources.preset")}:</span>
			<button type="button" className="btn btn-xs" onClick={() => onChange({mode: "whitelist", list: defaultCoreSources(ruleset)})}>{t("party.sources.core")}</button>
			<button type="button" className="btn btn-xs" onClick={() => onChange({mode: "blacklist", list: sources.filter(s => s.homebrew || s.group === "ua").map(s => s.id)})}>{t("party.sources.official")}</button>
			{/* These two add to the checked sources, so that both together give all of 2014 and 2024. With "all sources" they start an allow list. */}
			{["2014", "2024"].map(year => <button key={year} type="button" className="btn btn-xs" onClick={() => onChange(policy.mode === "all" ? {mode: "whitelist", list: sourcesOfEdition(sources, year)} : {...policy, list: addSources(policy.list, sourcesOfEdition(sources, year))})}>{t("party.sources.year", {year})}</button>)}
			<button type="button" className="btn btn-xs" onClick={() => onChange({...policy, list: []})}>{t("party.sources.none")}</button>
			<span className="small muted">{t("party.sources.count", {n: policy.list.length})}</span>
			<span className="grow" />
			{forParty ? <BlocklistImport knownIds={(idx?.sources || []).map(s => s.id)} plan={planImport} /> : null}
		</div>
		{policy.mode !== "all" ? <div className="sources-list">{groups.map(([g, list]) => <div key={g}>
			<div className="sources-group">{GROUP_LABELS[g]}</div>
			{list.map(s => <label key={s.id} title={s.id}><input type="checkbox" checked={set.has(s.id.toLowerCase())} onChange={() => toggle(s.id)} /> {s.name} <span className="small muted">{s.abbreviation || s.id}{s.edition ? ` · ${s.edition}` : ""}</span></label>)}
		</div>)}</div> : null}
	</div>;
}

const ALL = {mode: "all", list: []};

/** The choice in a few words, such as "Sources: 3 selected". */
export function sourcesText (t, policy) {
	return t(`sources.now.${policy.mode}`, {n: policy.list.length});
}

/** Why the app cannot use this choice, or null. */
export function sourcesProblem (t, policy) {
	if (policy.mode === "whitelist" && !policy.list.length) return t("sources.empty");
	return policy.list.length > POLICY_LIMITS.partySources ? t("sources.tooLong", {n: POLICY_LIMITS.partySources}) : null;
}

/** The sources of one character. In a party, the sources of the party count. */
export function SourcesDialog ({char, party, update, onClose}) {
	const t = useT();
	const [policy, setPolicy] = useState(char.sourcePolicy || ALL);
	const problem = sourcesProblem(t, policy);
	if (party) return <Modal title={t("party.sources")} onClose={onClose} footer={<button type="button" className="btn" onClick={onClose}>{t("common.close")}</button>}><p>{t("sources.byParty", {party: party.name})}</p></Modal>;
	return <Modal wide title={t("party.sources")} onClose={onClose} footer={<>
		{problem ? <span className="small text-danger grow" role="status">{problem}</span> : null}
		<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
		<button type="button" className="btn btn-primary" disabled={Boolean(problem)} onClick={() => {
			update({...char, sourcePolicy: policy});
			onClose();
		}}>{t("common.save")}</button>
	</>}>
		<p className="small muted">{t("sources.hint")}</p>
		<SourcePicker policy={policy} ruleset={char.ruleset} onChange={setPolicy} />
	</Modal>;
}

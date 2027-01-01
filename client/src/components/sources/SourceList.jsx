// The list of all sources with check boxes, for the sources of a party or a character and for the content of the server.
// As in 5etools, a search and filters make the list short, and a box selects a whole group.
import {useMemo, useState} from "react";
import {useT} from "../../i18n/index.js";
import {sourceClass, sourceStyle} from "../../lib/source-text.js";
import {RULESETS} from "@shared/engine/rules-version.js";

/** The groups that 5etools knows, in the order of the list. A source of any other group is in "Other". */
const GROUPS = ["core", "supplement", "setting", "setting-alt", "supplement-alt", "adventure", "ua", "homebrew", "other"];
const groupOf = s => (s.homebrew ? "homebrew" : GROUPS.includes(s.group) ? s.group : "other");
const plain = text => text.toLowerCase().replaceAll("’", "'");

/** A box for several sources. It has a third state when only some of them are selected. */
export function ManyBox ({list, isPicked, onPick, children}) {
	const n = list.filter(isPicked).length;
	const all = list.length > 0 && n === list.length;
	return <label className="sources-all">
		<input type="checkbox" checked={all} disabled={!list.length}
			ref={el => {
				if (el) el.indeterminate = n > 0 && !all;
			}}
			onChange={() => onPick(list.map(s => s.id), !all)} />
		<span>{children}</span>
	</label>;
}

/** `picked`: the selected ids in lower case. `onPick(ids, on)` selects sources or takes them out. A `count` is the number of entries of a source. */
export function SourceList ({sources, picked, onPick}) {
	const t = useT();
	const [search, setSearch] = useState("");
	const [group, setGroup] = useState("");
	const [year, setYear] = useState("");
	const [onlyPicked, setOnlyPicked] = useState(false);
	const isPicked = s => picked.has(s.id.toLowerCase());
	const groups = useMemo(() => {
		const sorted = [...sources].sort((a, b) => a.name.localeCompare(b.name));
		return GROUPS.map(g => [g, sorted.filter(s => groupOf(s) === g)]).filter(([, list]) => list.length);
	}, [sources]);
	const words = plain(search).split(/\s+/).filter(Boolean);
	const fits = s => {
		const text = plain(`${s.name}\n${s.abbreviation || ""}\n${s.id}`);
		return words.every(w => text.includes(w)) && (!year || s.edition === year || s.edition === "both") && (!onlyPicked || isPicked(s));
	};
	const shownGroups = groups.filter(([g]) => !group || g === group).map(([g, list]) => [g, list.filter(fits)]).filter(([, list]) => list.length);
	const shown = shownGroups.flatMap(([, list]) => list);
	const filtered = Boolean(words.length || group || year || onlyPicked);
	const clear = () => {
		setSearch("");
		setGroup("");
		setYear("");
		setOnlyPicked(false);
	};
	return <div role="group" aria-label={t("sources.list")}>
		<div className="sources-filter">
			{/* The list can stand in a form. Enter in the search does not send it. */}
			<input type="search" placeholder={t("sources.search")} aria-label={t("sources.search")} value={search} onChange={e => setSearch(e.target.value)}
				onKeyDown={e => {
					if (e.key === "Enter") e.preventDefault();
				}} />
			<select aria-label={t("sources.group")} value={group} onChange={e => setGroup(e.target.value)}>
				<option value="">{t("sources.group.all")}</option>
				{groups.map(([g]) => <option key={g} value={g}>{t(`content.group.${g}`)}</option>)}
			</select>
			<select aria-label={t("sources.year")} value={year} onChange={e => setYear(e.target.value)}>
				<option value="">{t("sources.year.all")}</option>
				{RULESETS.map(y => <option key={y} value={y}>{t(`sources.year.${y}`)}</option>)}
			</select>
			<label className="sources-all">
				<input type="checkbox" checked={onlyPicked} onChange={e => setOnlyPicked(e.target.checked)} />
				<span>{t("sources.onlySelected")}</span>
			</label>
		</div>
		<div className="sources-bar">
			<ManyBox list={shown} isPicked={isPicked} onPick={onPick}>{t(filtered ? "brew.selectShown" : "brew.selectAll", {n: shown.length})}</ManyBox>
			{filtered ? <button type="button" className="btn btn-xs btn-link" onClick={clear}>{t("sources.clearFilter")}</button> : null}
		</div>
		<div className="sources-list">
			{shownGroups.map(([g, list]) => <div key={g}>
				<div className="sources-group">
					<ManyBox list={list} isPicked={isPicked} onPick={onPick}>
						{t(`content.group.${g}`)}{" "}
						<span className="small muted">{list.filter(isPicked).length}/{list.length}</span>
					</ManyBox>
				</div>
				{list.map(s => <label key={s.id} title={s.id}>
					<input type="checkbox" checked={isPicked(s)} onChange={() => onPick([s.id], !isPicked(s))} />
					<span>
						{s.name}{" "}
						<span className="small muted">
							<span className={`src-badge ${sourceClass(s)}`} style={sourceStyle(s)}>{s.abbreviation || s.id}</span>
							{[s.edition, s.count].filter(x => x != null && x !== "").map(x => ` · ${x}`).join("")}
						</span>
					</span>
				</label>)}
			</div>)}
			{shown.length ? null : <p className="muted">{t("sources.noMatch")}</p>}
		</div>
	</div>;
}

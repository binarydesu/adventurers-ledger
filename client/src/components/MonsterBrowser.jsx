// The list of all monsters with their stat blocks, for the companions, the forms, the NPCs and the encounters.
import {useEffect, useMemo, useState} from "react";
import {get} from "../lib/api.js";
import {useT} from "../i18n/index.js";
import {Icon, Spinner} from "./ui.jsx";
import {FilterList} from "./FilterList.jsx";
import {MonsterEntry} from "./MonsterStat.jsx";
import {Star, useFavorites} from "./sheet/Favorites.jsx";
import {decodeMonsterList, allowedMonsters, monsterRow, npcListEntry, monsterColumns, monsterFilterDefs} from "../lib/monster-list.js";
import {listedRules} from "../lib/version-filter.js";
import {useApp} from "../lib/app.jsx";

/** The preview follows the list after a short pause: a held arrow key must not ask for every stat block. */
function MonsterPreview ({entry, forDm, companion}) {
	const [settled, setSettled] = useState(entry);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(entry), 120);
		return () => clearTimeout(timer);
	}, [entry]);
	return <MonsterEntry k={settled.k} npcId={settled.npcId} forDm={forDm} companion={companion} />;
}

/** All monsters as short entries. The server sends an ETag, so a second look costs only a short check. */
export function useMonsterList () {
	const [res, setRes] = useState({entries: null, error: null});
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		let live = true;
		setRes({entries: null, error: null});
		get("/api/data/monsters?list=1")
			.then(r => live && setRes({entries: decodeMonsterList(r), error: null}))
			.catch(e => live && setRes({entries: null, error: e.message}));
		return () => {
			live = false;
		};
	}, [attempt]);
	return {...res, retry: () => setAttempt(n => n + 1)};
}

/**
 * A list like the 5etools bestiary, with the stat block beside the list or in a dialog. `presetFor(entries)` gives
 * the filter state that the list starts with, also when it comes or goes later. `marksFor(entry)` gives the marks beside a
 * name, and `familiars` are the keys of the forms that a feature gives to a familiar. All of them must keep their
 * identity between renders. `sources` is {policy, inParty}: the allowed sources and whose they are. `favorites` is the
 * kind of the favorites: each monster then has a star, and a button shows only the favorites. `forDm` is for the pages of
 * the DM: the stat blocks then have the control for secret rolls. `npcs` are NPCs of the DM, which stand between the
 * monsters. They have no star. `companion` gives the formulas of the stat blocks their values, see MonsterEntry. All other props go to FilterList.
 */
export function MonsterBrowser ({presetFor, presetLabel, clearLabel, marksFor, sources, favorites, forDm, npcs, companion, familiars, ...listProps}) {
	const {idx} = useApp();
	const t = useT();
	const {entries: all, error, retry} = useMonsterList();
	// By content: a character without a source policy gets a new, equal object on each render.
	const policyKey = JSON.stringify(sources?.policy || null);
	const entries = useMemo(() => (all ? allowedMonsters(all, JSON.parse(policyKey)) : null), [all, policyKey]);
	const preset = useMemo(() => (entries && presetFor
		? {state: presetFor(entries), label: presetLabel, clearLabel}
		: null), [entries, presetFor, presetLabel, clearLabel]);
	const plainRows = useMemo(() => [...(entries || []), ...(npcs || []).map(npcListEntry)].map(entry => {
		const row = monsterRow(entry, familiars);
		// An NPC is the DM's own, so no rules filter hides it.
		const year = idx?.sourceById.get(entry.source.toLowerCase())?.edition;
		return entry.npcId ? row : {...row, values: {...row.values, rules: listedRules(entry, year)}};
	}), [entries, npcs, idx, familiars]);
	const stars = useFavorites(favorites);
	const [onlyStars, setOnlyStars] = useState(false);
	const markedRows = useMemo(() => (marksFor || favorites ? plainRows.map(r => ({...r, marks: <>
		{favorites && !r.entry.npcId ? <Star kind={favorites} id={r.key} name={r.name} /> : null}{marksFor?.(r.entry)}
	</>})) : plainRows), [plainRows, marksFor, favorites]);
	const showStars = onlyStars && stars.length > 0;
	const rows = useMemo(() => (showStars ? markedRows.filter(r => stars.includes(r.key)) : markedRows), [markedRows, showStars, stars]);
	const filters = useMemo(() => monsterFilterDefs(plainRows, t, preset?.state), [plainRows, t, preset?.state]);
	if (error) return <div className="alert alert-danger" role="alert">
		{error}{" "}
		<button type="button" className="btn btn-sm" onClick={retry}>{t("common.retry")}</button>
	</div>;
	if (!entries) return <p><Spinner label={t("comp.loadingList")} /></p>;
	const hidden = all.length - entries.length;
	const whose = sources?.inParty ? "party" : "character";
	return <>
		{hidden ? <p className={entries.length ? "small muted" : "alert alert-warning"} data-testid="monster-sources-note">
			{entries.length ? t(`comp.sources.hidden.${whose}`, {n: hidden}) : t(`comp.sources.none.${whose}`)}
		</p> : null}
		<FilterList key={preset ? "preset" : "all"} kind="monster" rows={rows} columns={monsterColumns(t)} filters={filters}
			preset={preset} className="flist--monsters"
			header={favorites && stars.length ? <button type="button" className={`btn flist__stars${showStars ? " active" : ""}`} aria-pressed={showStars}
				onClick={() => setOnlyStars(!showStars)}><Icon name="star" size={15} /> {t("comp.onlyFavorites", {n: stars.length})}</button> : null}
			searchLabel={t("comp.search")} renderDetail={r => <MonsterPreview entry={r.entry} forDm={forDm} companion={companion} />} {...listProps} />
	</>;
}

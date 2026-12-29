// Browse a homebrew repository, as the 5etools homebrew manager does: a filterable list built from the
// repository's index files, details beside it, and "Load" to add a file. In the server edition, the browser loads
// the index and the files straight from GitHub (the host must be in HOMEBREW_HOSTS), and the server only receives
// the chosen file, like any other upload. In the hosted edition, the user names the repository, so its index can
// have anything in it.
import {useMemo, useState} from "react";
import {FilterList} from "../FilterList.jsx";
import {Banner, Modal} from "../ui.jsx";
import {useT} from "../../i18n/index.js";
import {BrewDetail} from "./BrewDetail.jsx";
import {day, readBrews, useBrewIndex} from "./brew-index.js";
import {useBrewLoading} from "./useBrewLoading.js";

/** The row of one file for the list. */
function rowOf (brew, t, installedLabel) {
	const {path, folder, title, author, edition, status, modified, installed, partnered} = brew;
	const yesNo = yes => (yes ? t("common.yes") : t("common.no"));
	const statusName = () => t(`brew.status.${status}`, {fallback: status});
	return {
		key: path,
		name: title,
		values: {
			category: folder, contains: brew.contains.map(p => t(`brew.prop.${p}`, {fallback: p})), edition,
			status: status || t("brew.status.ok"), installed: yesNo(installed), partnered: yesNo(partnered),
		},
		cells: {
			name: <>
				{title}
				{installed ? <span className="tag tag-ok" title={installedLabel}>{"✓"}</span> : null}
				{status ? <span className="tag tag-optional">{statusName()}</span> : null}
			</>,
			author, category: folder, edition, modified: day(modified),
		},
		sort: {name: title.toLowerCase(), author: author.toLowerCase(), category: folder, edition, modified: modified || 0},
		brew,
	};
}

/** The filters of the list, with the values that the rows have. */
function filtersOf (rows, t, installedLabel) {
	const uniq = key => [...new Set(rows.flatMap(r => [].concat(r.values[key])))].sort();
	const labels = [
		["category", t("brew.col.category")], ["contains", t("brew.contains")], ["edition", t("brew.edition")],
		["status", t("brew.status")], ["installed", installedLabel], ["partnered", t("brew.partnered")],
	];
	return labels.map(([id, label]) => ({id, label, options: uniq(id).map(v => ({value: v, label: v}))}));
}

/**
 * repo: the address of the folder with the files, with a "/" at its end.
 * texts: the texts that differ between the editions: intro, installed, error(message), confirm(n), stopped(n).
 * installedSources: Set of lower-case source abbreviations that are there already.
 * upload(text, name, {more}): stores one file (throws on error). With `more`, further files
 * follow, so the app loads the new data only after the last one.
 * finish(): load the new data after a series of uploads.
 * headers: the headers for the address of the files, the same object at each render.
 * bulk: whether to offer "load all partner content" (in the server edition for admins, who have room for that many uploads).
 */
export function HomebrewBrowser ({repo, texts, installedSources, upload, finish, bulk = false, headers}) {
	const t = useT();
	const installedLabel = texts.installed;
	const [ask, setAsk] = useState(false);
	const {index, error} = useBrewIndex(repo, headers);

	const {rows, hidden} = useMemo(() => {
		if (!index) return {rows: [], hidden: 0};
		const {brews, hidden: skipped} = readBrews(index, installedSources);
		return {rows: brews.map(brew => rowOf(brew, t, installedLabel)), hidden: skipped};
	}, [index, installedSources, installedLabel, t]);
	const filters = useMemo(() => filtersOf(rows, t, installedLabel), [rows, installedLabel, t]);
	const partners = useMemo(() => rows.filter(r => r.brew.partnered && !r.brew.installed).map(r => r.brew), [rows]);
	const brews = rows.map(r => r.brew);
	const files = useBrewLoading({repo, headers, index, brews, texts, installedSources, upload, finish});
	const {loading, progress, summary, log} = files;

	if (error) return <p className="alert alert-danger">{texts.error(error)}</p>;
	if (!index) return <p className="muted">{t("common.loading")}</p>;

	const loadPartners = () => {
		setAsk(false);
		files.loadAll(partners);
	};
	const columns = [
		{id: "name", label: t("filter.col.name")},
		{id: "author", label: t("brew.col.author"), className: "hide-sm"},
		{id: "category", label: t("brew.col.category")},
		{id: "edition", label: t("brew.edition"), className: "hide-sm"},
		{id: "modified", label: t("brew.col.modified"), className: "hide-sm"},
	];
	const loadLabel = r => {
		if (loading === r.key) return t("brew.loading");
		return r.brew.installed ? installedLabel : t("brew.load");
	};
	const action = {
		label: loadLabel,
		active: r => r.brew.installed,
		disabled: r => Boolean(loading) || r.brew.installed,
		onClick: r => files.loadOne(r.brew),
	};
	const confirmButtons = <>
		<button type="button" className="btn" onClick={() => setAsk(false)}>{t("common.cancel")}</button>
		<button type="button" className="btn btn-primary" onClick={loadPartners}>{t("brew.load")}</button>
	</>;
	return <div>
		<p className="small muted">{texts.intro} {hidden ? t("brew.repoHidden", {n: hidden}) : ""}</p>
		{bulk ? <div className="row mb">
			<button type="button" className="btn btn-sm" disabled={!partners.length || Boolean(loading)} onClick={() => setAsk(true)}>
				{t("brew.partners.load", {n: partners.length})}
			</button>
			{progress ? <span className="small muted" role="status">
				{t("brew.partners.progress", {done: progress.done + 1, total: progress.total})}
			</span> : null}
		</div> : null}
		{ask ? <Modal title={t("brew.partners.title")} onClose={() => setAsk(false)} footer={confirmButtons}>
			<p>{texts.confirm(partners.length)}</p>
		</Modal> : null}
		{summary.length ? <Banner onClose={files.closeSummary}>
			<ul className="small list-plain banner__text">{summary.map((line, i) => <li key={i}>{line}</li>)}</ul>
		</Banner> : null}
		{log.length ? <ul className="small list-plain mb" role="status">{log.slice(-4).map((l, i) => <li key={i}>{l}</li>)}</ul> : null}
		<FilterList rows={rows} filters={filters} initialSort="-modified" detailBelow random={false} columns={columns}
			renderDetail={r => <BrewDetail brew={r.brew} />} action={action} />
	</div>;
}

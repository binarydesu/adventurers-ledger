// Browse a homebrew repository, as the 5etools homebrew manager does: a filterable list built from the
// repository's index files, details beside it, and "Load" to add a file. In the server edition, the browser loads
// the index and the files straight from GitHub (the host must be in HOMEBREW_HOSTS), and the server only receives
// the chosen file, like any other upload. In the hosted edition, the user names the repository, so its index can
// have anything in it.
import {useEffect, useMemo, useState} from "react";
import {FilterList} from "../FilterList.jsx";
import {Banner, Modal} from "../ui.jsx";
import {useT} from "../../i18n/index.js";
import {HOMEBREW_INDEXES} from "../../lib/public-repos.js";

// Content types that the Ledger uses. Files with none of them are left out of the list.
const USED_PROPS = ["class", "subclass", "race", "subrace", "background", "feat", "optionalfeature", "spell", "item", "baseitem", "itemGroup", "magicvariant", "monster"];

async function fetchRepo (repo, path, {as = "json", headers} = {}) {
	const url = repo + path.split("/").map(encodeURIComponent).join("/");
	const res = await fetch(url, {credentials: "omit", referrerPolicy: "no-referrer", cache: "no-cache", headers});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return as === "json" ? res.json() : res.text();
}

const day = sec => (sec > 0 && sec < 1e11 ? new Date(sec * 1000).toISOString().slice(0, 10) : "");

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
	const [progress, setProgress] = useState(null); // {done, total} while all partner files load.
	const [summary, setSummary] = useState([]);
	const [index, setIndex] = useState(null);
	const [error, setError] = useState(null);
	const [loading, setLoading] = useState(null); // path being loaded
	const [log, setLog] = useState([]);
	useEffect(() => {
		let alive = true;
		Promise.all(HOMEBREW_INDEXES.map(path => fetchRepo(repo, path, {headers})))
			.then(([meta, props, sources, times]) => alive && setIndex({meta, props, sources, times}))
			.catch(e => alive && setError(e.message));
		return () => {
			alive = false;
		};
	}, [repo, headers]);

	const {rows, hidden} = useMemo(() => {
		if (!index) return {rows: [], hidden: 0};
		const used = new Map(); // path -> props that the Ledger uses
		for (const [prop, files] of Object.entries(index.props || {})) {
			if (!USED_PROPS.includes(prop) || !files || typeof files !== "object") continue;
			for (const path of Object.keys(files)) {
				if (!used.has(path)) used.set(path, []);
				used.get(path).push(prop);
			}
		}
		// The source ids of each file. The server stores these ids. The short names in the metadata often differ
		// ("GH:PG'24" for "GrimHollowPG24"), so they cannot tell whether a file is on the server.
		const idsOf = new Map();
		for (const [id, path] of Object.entries(index.sources || {})) {
			if (!idsOf.has(path)) idsOf.set(path, []);
			idsOf.get(path).push(id);
		}
		let skipped = 0;
		const out = [];
		for (const [path, ts] of Object.entries(index.times || {})) {
			const contains = used.get(path) || [];
			if (!contains.length) {
				skipped++;
				continue;
			}
			const slash = path.indexOf("/");
			const folder = path.slice(0, slash);
			const base = path.slice(slash + 1).replace(/\.json$/i, "");
			const semi = base.indexOf("; ");
			const author = semi >= 0 ? base.slice(0, semi) : "";
			const title = semi >= 0 ? base.slice(semi + 2) : base;
			const m = index.meta?.[path.slice(slash + 1)] || {};
			const abbrs = Array.isArray(m.a) ? m.a.map(String) : [];
			const installed = [...(idsOf.get(path) || []), ...abbrs].some(id => installedSources.has(String(id).toLowerCase()));
			const edition = m.e === 1 ? "2024" : "2014";
			const status = typeof m.s === "string" ? m.s : "";
			out.push({
				key: path,
				name: title,
				values: {category: folder, contains: contains.map(p => t(`brew.prop.${p}`, {fallback: p})), edition, status: status || t("brew.status.ok"), installed: installed ? t("common.yes") : t("common.no"), partnered: m.p ? t("common.yes") : t("common.no")},
				cells: {
					name: <>{title}{installed ? <span className="tag tag-ok" title={installedLabel}>{"✓"}</span> : null}{status ? <span className="tag tag-optional">{t(`brew.status.${status}`, {fallback: status})}</span> : null}</>,
					author, category: folder, edition, modified: day(ts?.m),
				},
				sort: {name: title.toLowerCase(), author: author.toLowerCase(), category: folder, edition, modified: ts?.m || 0},
				brew: {path, folder, title, author, names: Array.isArray(m.n) ? m.n : [], abbrs, contains, edition, status, partnered: Boolean(m.p), added: ts?.a, modified: ts?.m, installed},
			});
		}
		return {rows: out, hidden: skipped};
	}, [index, installedSources, installedLabel, t]);

	const filters = useMemo(() => {
		const uniq = key => [...new Set(rows.flatMap(r => [].concat(r.values[key])))].sort();
		return [
			{id: "category", label: t("brew.col.category"), options: uniq("category").map(v => ({value: v, label: v}))},
			{id: "contains", label: t("brew.contains"), options: uniq("contains").map(v => ({value: v, label: v}))},
			{id: "edition", label: t("brew.edition"), options: uniq("edition").map(v => ({value: v, label: v}))},
			{id: "status", label: t("brew.status"), options: uniq("status").map(v => ({value: v, label: v}))},
			{id: "installed", label: installedLabel, options: uniq("installed").map(v => ({value: v, label: v}))},
			{id: "partnered", label: t("brew.partnered"), options: uniq("partnered").map(v => ({value: v, label: v}))},
		];
	}, [rows, installedLabel, t]);

	const partners = useMemo(() => rows.filter(r => r.brew.partnered && !r.brew.installed).map(r => r.brew), [rows]);

	// Load a file and, first, the files it depends on (5etools `_meta.dependencies`).
	const load = async (brew, seen = new Set(), options = {}) => {
		if (seen.has(brew.path)) return;
		seen.add(brew.path);
		const text = await fetchRepo(repo, brew.path, {as: "text", headers});
		let deps = [];
		try {
			const meta = JSON.parse(text)?._meta;
			deps = Object.values(meta?.dependencies || {}).flat().filter(s => typeof s === "string");
		} catch {
			throw new Error(t("brew.notJson"));
		}
		for (const abbr of deps) {
			if (installedSources.has(abbr.toLowerCase())) continue;
			const depPath = index.sources?.[abbr];
			const dep = depPath && rows.find(r => r.key === depPath)?.brew;
			if (!dep) {
				setLog(l => [...l, t("brew.depMissing", {source: abbr})]);
				continue;
			}
			setLog(l => [...l, t("brew.depLoading", {name: dep.title})]);
			await load(dep, seen, options);
		}
		await upload(text, brew.title, options);
		setLog(l => [...l, t("brew.loadedOne", {name: brew.title})]);
	};

	// All partner files, one after the other. A file that fails does not stop the rest, but a limit of the
	// server does: then every further upload would fail too.
	const loadPartners = async () => {
		setAsk(false);
		const todo = partners;
		const seen = new Set();
		const failures = [];
		let done = 0;
		setSummary([]);
		setLog([]);
		for (const [i, brew] of todo.entries()) {
			setProgress({done: i, total: todo.length});
			setLoading(brew.path);
			try {
				await load(brew, seen, {more: true});
				done++;
			} catch (e) {
				failures.push(t("brew.loadFailed", {name: brew.title, message: e.message}));
				if (e.status === 429 || /too many homebrew/i.test(e.message)) {
					failures.push(texts.stopped(todo.length - i - 1));
					break;
				}
			}
		}
		setLoading(null);
		setProgress(null);
		setSummary([t("brew.partners.done", {done, total: todo.length}), ...failures]);
		finish?.();
	};

	if (error) return <p className="alert alert-danger">{texts.error(error)}</p>;
	if (!index) return <p className="muted">{t("common.loading")}</p>;
	return <div>
		<p className="small muted">{texts.intro} {hidden ? t("brew.repoHidden", {n: hidden}) : ""}</p>
		{bulk ? <div className="row mb">
			<button type="button" className="btn btn-sm" disabled={!partners.length || Boolean(loading)} onClick={() => setAsk(true)}>{t("brew.partners.load", {n: partners.length})}</button>
			{progress ? <span className="small muted" role="status">{t("brew.partners.progress", {done: progress.done + 1, total: progress.total})}</span> : null}
		</div> : null}
		{ask ? <Modal title={t("brew.partners.title")} onClose={() => setAsk(false)} footer={<>
			<button type="button" className="btn" onClick={() => setAsk(false)}>{t("common.cancel")}</button>
			<button type="button" className="btn btn-primary" onClick={loadPartners}>{t("brew.load")}</button>
		</>}>
			<p>{texts.confirm(partners.length)}</p>
		</Modal> : null}
		{summary.length ? <Banner onClose={() => setSummary([])}><ul className="small list-plain banner__text">{summary.map((line, i) => <li key={i}>{line}</li>)}</ul></Banner> : null}
		{log.length ? <ul className="small list-plain mb" role="status">{log.slice(-4).map((l, i) => <li key={i}>{l}</li>)}</ul> : null}
		<FilterList rows={rows} filters={filters} initialSort="-modified" detailBelow random={false}
			columns={[
				{id: "name", label: t("filter.col.name")},
				{id: "author", label: t("brew.col.author"), className: "hide-sm"},
				{id: "category", label: t("brew.col.category")},
				{id: "edition", label: t("brew.edition"), className: "hide-sm"},
				{id: "modified", label: t("brew.col.modified"), className: "hide-sm"},
			]}
			renderDetail={r => <BrewDetail brew={r.brew} />}
			action={{
				label: r => (loading === r.key ? t("brew.loading") : r.brew.installed ? installedLabel : t("brew.load")),
				active: r => r.brew.installed,
				disabled: r => Boolean(loading) || r.brew.installed,
				onClick: async r => {
					setLoading(r.key);
					setLog([]);
					try {
						await load(r.brew);
					} catch (e) {
						setLog(l => [...l, t("brew.loadFailed", {name: r.brew.title, message: e.message})]);
					} finally {
						setLoading(null);
					}
				},
			}} />
	</div>;
}

function BrewDetail ({brew}) {
	const t = useT();
	return <div className="small">
		<h3 className="rd__h rd__h--0" style={{marginTop: 0}}>{brew.title}</h3>
		<dl className="brew-meta">
			{brew.author ? <><dt>{t("brew.col.author")}</dt><dd>{brew.author}</dd></> : null}
			<dt>{t("brew.col.category")}</dt><dd>{brew.folder}</dd>
			<dt>{t("brew.edition")}</dt><dd>{brew.edition}</dd>
			<dt>{t("brew.sources")}</dt><dd>{brew.names.map((n, i) => `${n}${brew.abbrs[i] ? ` (${brew.abbrs[i]})` : ""}`).join(", ") || "—"}</dd>
			<dt>{t("brew.contains")}</dt><dd>{brew.contains.map(p => t(`brew.prop.${p}`, {fallback: p})).join(", ")}</dd>
			{brew.added ? <><dt>{t("brew.added")}</dt><dd>{day(brew.added)}</dd></> : null}
			{brew.modified ? <><dt>{t("brew.col.modified")}</dt><dd>{day(brew.modified)}</dd></> : null}
			{brew.partnered ? <><dt>{t("brew.partnered")}</dt><dd>{t("common.yes")}</dd></> : null}
		</dl>
		{brew.status === "deprecated" ? <p className="text-warning">{t("brew.deprecatedHint")}</p> : brew.status === "wip" ? <p className="muted">{t("brew.wipHint")}</p> : null}
		<p className="muted">{t("brew.onlyUsed")}</p>
	</div>;
}

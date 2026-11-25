// Browse the public 5etools homebrew repository, as the 5etools homebrew manager does: a filterable
// list built from the repository's index files, details beside it, and "Load" to add a file to this
// server. The browser loads the index and the files straight from GitHub (the host must be in
// HOMEBREW_HOSTS); the server only receives the chosen file, like any other upload.
import {useEffect, useMemo, useState} from "react";
import {FilterList} from "./FilterList.jsx";
import {useT} from "../i18n/index.js";

export const HOMEBREW_REPO = "https://raw.githubusercontent.com/TheGiddyLimit/homebrew/master/";

// Content types that the Ledger uses. Files with none of them are left out of the list.
const USED_PROPS = ["class", "subclass", "race", "subrace", "background", "feat", "optionalfeature", "spell", "item", "baseitem", "itemGroup", "magicvariant", "monster"];

async function fetchRepo (path, as = "json") {
	const url = HOMEBREW_REPO + path.split("/").map(encodeURIComponent).join("/");
	const res = await fetch(url, {credentials: "omit", referrerPolicy: "no-referrer", cache: "no-cache"});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return as === "json" ? res.json() : res.text();
}

const day = sec => (sec ? new Date(sec * 1000).toISOString().slice(0, 10) : "");

/**
 * installedSources: Set of lower-case source abbreviations already on the server.
 * upload(text, name): stores one file on the server (throws on error).
 */
export function HomebrewBrowser ({installedSources, upload}) {
	const t = useT();
	const [index, setIndex] = useState(null);
	const [error, setError] = useState(null);
	const [loading, setLoading] = useState(null); // path being loaded
	const [log, setLog] = useState([]);
	useEffect(() => {
		let alive = true;
		Promise.all(["index-meta", "index-props", "index-sources", "index-timestamps"].map(n => fetchRepo(`_generated/${n}.json`)))
			.then(([meta, props, sources, times]) => alive && setIndex({meta, props, sources, times}))
			.catch(e => alive && setError(e.message));
		return () => {
			alive = false;
		};
	}, []);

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
			const installed = abbrs.some(a => installedSources.has(a.toLowerCase()));
			const edition = m.e === 1 ? "2024" : "2014";
			const status = typeof m.s === "string" ? m.s : "";
			out.push({
				key: path,
				name: title,
				values: {category: folder, contains: contains.map(p => t(`brew.prop.${p}`, {fallback: p})), edition, status: status || t("brew.status.ok"), installed: installed ? t("common.yes") : t("common.no")},
				cells: {
					name: <>{title}{installed ? <span className="tag tag-ok" title={t("brew.installed")}>{"✓"}</span> : null}{status ? <span className="tag tag-optional">{t(`brew.status.${status}`, {fallback: status})}</span> : null}</>,
					author, category: folder, edition, modified: day(ts?.m),
				},
				sort: {name: title.toLowerCase(), author: author.toLowerCase(), category: folder, edition, modified: ts?.m || 0},
				brew: {path, folder, title, author, names: Array.isArray(m.n) ? m.n : [], abbrs, contains, edition, status, partnered: Boolean(m.p), added: ts?.a, modified: ts?.m, installed},
			});
		}
		return {rows: out, hidden: skipped};
	}, [index, installedSources, t]);

	const filters = useMemo(() => {
		const uniq = key => [...new Set(rows.flatMap(r => [].concat(r.values[key])))].sort();
		return [
			{id: "category", label: t("brew.col.category"), options: uniq("category").map(v => ({value: v, label: v}))},
			{id: "contains", label: t("brew.contains"), options: uniq("contains").map(v => ({value: v, label: v}))},
			{id: "edition", label: t("brew.edition"), options: uniq("edition").map(v => ({value: v, label: v}))},
			{id: "status", label: t("brew.status"), options: uniq("status").map(v => ({value: v, label: v}))},
			{id: "installed", label: t("brew.installed"), options: uniq("installed").map(v => ({value: v, label: v}))},
		];
	}, [rows, t]);

	// Load a file and, first, the files it depends on (5etools `_meta.dependencies`).
	const load = async (brew, seen = new Set()) => {
		if (seen.has(brew.path)) return;
		seen.add(brew.path);
		const text = await fetchRepo(brew.path, "text");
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
			await load(dep, seen);
		}
		await upload(text, brew.title);
		setLog(l => [...l, t("brew.loadedOne", {name: brew.title})]);
	};

	if (error) return <p className="alert alert-danger">{t("brew.repoError", {message: error})}</p>;
	if (!index) return <p className="muted">{t("common.loading")}</p>;
	return <div>
		<p className="small muted">{t("brew.repoIntro")} {hidden ? t("brew.repoHidden", {n: hidden}) : ""}</p>
		{log.length ? <ul className="small list-plain mb" role="status">{log.slice(-4).map((l, i) => <li key={i}>{l}</li>)}</ul> : null}
		<FilterList rows={rows} filters={filters} initialSort="-modified" detailBelow
			columns={[
				{id: "name", label: t("filter.col.name")},
				{id: "author", label: t("brew.col.author"), className: "hide-sm"},
				{id: "category", label: t("brew.col.category")},
				{id: "edition", label: t("brew.edition"), className: "hide-sm"},
				{id: "modified", label: t("brew.col.modified"), className: "hide-sm"},
			]}
			renderDetail={r => <BrewDetail brew={r.brew} />}
			action={{
				label: r => (loading === r.key ? t("brew.loading") : r.brew.installed ? t("brew.installed") : t("brew.load")),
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

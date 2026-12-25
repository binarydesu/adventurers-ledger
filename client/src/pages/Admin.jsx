import {useCallback, useEffect, useMemo, useState} from "react";
import {get, post, put} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {Spinner, Confirm} from "../components/ui.jsx";
import {BackupPanel} from "../components/BackupPanel.jsx";
import {BlocklistImport, countText} from "../components/BlocklistImport.jsx";
import {FindingsDialog} from "../components/Findings.jsx";
import {sourceOf} from "@shared/engine/data-index.js";
import {sourcesOfEdition, addSources} from "@shared/engine/sources.js";
import {mergeIntoContentPolicy} from "@shared/engine/blocklist.js";
import {GITHUB_SOURCE} from "../lib/public-repos.js";

/** The search for entries to block shows this many hits. */
const MAX_HITS = 40;

export function DataSourceForm ({onSaved}) {
	const t = useT();
	const {reloadSession, toast, setIdx} = useApp();
	const [info, setInfo] = useState(null);
	const [f, setF] = useState({mode: "url", url: "", user: "", pass: "", dir: "", imgUrl: ""});
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const load = useCallback(async () => {
		const res = await get("/api/admin/datasource");
		setInfo(res);
		const ds = res.dataSource;
		if (ds && !ds.envManaged && ds.configured) setF({mode: ds.mode, url: ds.url || "", user: ds.user || "", pass: "", dir: ds.dir || "", imgUrl: ds.imgUrl || ""});
	}, []);
	useEffect(() => {
		load().catch(e => setError(e.message));
	}, [load]);
	if (!info) return <Spinner label={t("common.loading")} />;
	const ds = info.dataSource;
	const st = info.status;
	return <div className="panel">
		<div className="panel__head"><h2 className="panel__title">{t("data.title")}</h2><span className="pill">{t(`data.state.${st.state}`, {fallback: st.state})}</span></div>
		<div className="panel__body">
			{st.error ? <div className="alert alert-danger">{st.error}</div> : null}
			{ds.envManaged ? <>
				<div className="alert alert-info">{t("data.envManaged")}</div>
				<p className="small">{ds.location}{ds.auth && ds.auth !== "none" ? ` (auth: ${ds.auth})` : ""}</p>
			</> : <form onSubmit={async e => {
				e.preventDefault();
				setBusy(true);
				setError(null);
				try {
					await put("/api/admin/datasource", {...f, imgUrl: f.mode === "url" && f.imgUrl.trim() ? f.imgUrl.trim() : undefined});
					toast(t("common.saved"), "success");
					setIdx(null);
					await reloadSession();
					await load();
					onSaved?.();
				} catch (err) {
					setError(err.message);
				} finally {
					setBusy(false);
				}
			}}>
				<p className="small">{t("data.intro")}</p>
				{error ? <div className="alert alert-danger">{error}</div> : null}
				<div className="btn-group mb">
					<button type="button" className={`btn btn-sm${f.mode === "url" ? " active" : ""}`} onClick={() => setF({...f, mode: "url"})}>{t("data.mode.url")}</button>
					<button type="button" className={`btn btn-sm${f.mode === "dir" ? " active" : ""}`} onClick={() => setF({...f, mode: "dir"})}>{t("data.mode.dir")}</button>
				</div>
				{f.mode === "url" ? <>
					<div className="alert alert-info small">{t("data.githubHint")}{" "}
						<button type="button" className="btn btn-xs" onClick={() => setF({...f, mode: "url", url: GITHUB_SOURCE.url, imgUrl: GITHUB_SOURCE.imgUrl, user: "", pass: ""})}>{t("data.useGithub")}</button>
					</div>
					<div className="field"><label htmlFor="ds-url">{t("data.url")}</label><input id="ds-url" type="url" value={f.url} onChange={e => setF({...f, url: e.target.value})} required placeholder="https://" /><span className="hint">{t("data.urlHint")}</span></div>
					<div className="row">
						<div className="field grow"><label htmlFor="ds-user">{t("data.user")}</label><input id="ds-user" type="text" autoComplete="off" value={f.user} onChange={e => setF({...f, user: e.target.value})} /></div>
						<div className="field grow"><label htmlFor="ds-pass">{t("data.pass")}</label><input id="ds-pass" type="password" autoComplete="new-password" value={f.pass} onChange={e => setF({...f, pass: e.target.value})} placeholder={ds.passwordSet ? t("data.passKeep") : ""} /></div>
					</div>
					<div className="field"><label htmlFor="ds-img">{t("data.imgUrl")}</label><input id="ds-img" type="url" value={f.imgUrl} onChange={e => setF({...f, imgUrl: e.target.value})} placeholder="https://" /><span className="hint">{t("data.imgUrlHint")}</span></div>
				</> : <div className="field"><label htmlFor="ds-dir">{t("data.dir")}</label><input id="ds-dir" type="text" value={f.dir} onChange={e => setF({...f, dir: e.target.value})} required /></div>}
				<button className="btn btn-primary" disabled={busy}>{busy ? t("common.saving") : t("data.save")}</button>
				<p className="small muted mt">{t("data.legal")}</p>
			</form>}
			{st.counts ? <p className="small muted">{Object.entries(st.counts).filter(([k]) => ["class", "subclass", "race", "background", "feat", "spell", "item"].includes(k)).map(([k, v]) => `${v} ${k}`).join(", ")}, {st.monsters} monsters. {st.builtAt ? `Built ${new Date(st.builtAt).toLocaleString()}` : ""}</p> : null}
		</div>
	</div>;
}

/** Links from the app to the operator's own 5etools website. */
export function WebsiteForm () {
	const t = useT();
	const {reloadSession, toast} = useApp();
	const [info, setInfo] = useState(null);
	const [url, setUrl] = useState("");
	const [links, setLinks] = useState(true);
	const [error, setError] = useState(null);
	const take = w => {
		setInfo(w);
		setUrl(w.url);
		setLinks(w.links);
	};
	useEffect(() => {
		get("/api/admin/datasource").then(res => take(res.website)).catch(e => setError(e.message));
	}, []);
	if (!info) return error ? <div className="alert alert-danger">{error}</div> : null;
	return <div className="panel">
		<div className="panel__head"><h2 className="panel__title">{t("website.title")}</h2></div>
		<div className="panel__body">
			<p className="small">{t("website.intro")}</p>
			{info.fixed ? <div className="alert alert-info small">{t("website.fixed", {url: info.fixed})}</div> : <form onSubmit={async e => {
				e.preventDefault();
				setError(null);
				try {
					take((await put("/api/admin/website", {url, links})).website);
					await reloadSession();
					toast(t("common.saved"), "success");
				} catch (err) {
					setError(err.message);
				}
			}}>
				{error ? <div className="alert alert-danger">{error}</div> : null}
				<label className="row small mb"><input type="checkbox" checked={links} onChange={e => setLinks(e.target.checked)} /> {t("website.links")}</label>
				<div className="field"><label htmlFor="web-url">{t("website.url")}</label>
					<input id="web-url" type="url" maxLength={300} value={url} disabled={!links} onChange={e => setUrl(e.target.value)} placeholder={info.automatic || "https://"} />
					<span className="hint">{info.automatic ? t("website.automatic", {url: info.automatic}) : t("website.noAutomatic")}</span>
				</div>
				<button className="btn">{t("common.save")}</button>
			</form>}
		</div>
	</div>;
}

export function AdminPage () {
	const t = useT();
	const {session, toast, loadData} = useApp();
	const [status, setStatus] = useState(null);
	const [showFindings, setShowFindings] = useState(false);
	const load = useCallback(async () => {
		setStatus(await get("/api/admin/status"));
	}, []);
	useEffect(() => {
		load().catch(e => toast(e.message, "error"));
	}, [load, toast]);
	if (session?.user?.role !== "admin") return <p>Admin only.</p>;
	const act = async (fn, msg) => {
		try {
			const res = await fn();
			if (msg) toast(msg, "success");
			await load();
			return res;
		} catch (e) {
			toast(e.message, "error");
		}
	};
	return <div>
		<h2 className="section-title">{t("admin.title")}</h2>
		<DataSourceForm onSaved={load} />
		<WebsiteForm />
		{status?.data?.state === "ready" ? <ContentPolicyPanel /> : null}
		{status ? <div className="panel">
			<div className="panel__head"><h2 className="panel__title">{t("admin.status")}</h2>
				<button className="btn btn-sm" onClick={() => act(() => post("/api/admin/data/refresh"), t("data.state.refreshing"))}>{t("data.refresh")}</button>
				<button className="btn btn-sm" onClick={() => act(() => post("/api/admin/images/clear"), t("common.done"))}>{t("admin.clearImages")}</button>
			</div>
			<div className="panel__body small">
				<p>{t("admin.counts", status)}</p>
				{status.data.state === "ready" ? <p>{t("admin.dataCheck")}: {status.data.findings
					? <button className="btn btn-sm btn-link" onClick={() => setShowFindings(true)}>{status.data.findings === 1 ? t("finding.one") : t("finding.count", {n: status.data.findings})}</button>
					: t("admin.dataCheck.ok")}{status.data.brewFindings ? <>{" "}<a href="#/homebrew">{t("admin.dataCheck.brews", {n: status.data.brewFindings})}</a></> : null}</p> : null}
				<p>{t("admin.images", {files: status.images.files, mb: (status.images.bytes / 1e6).toFixed(1)})}</p>
				{status.data.stats ? <p className="muted">Network: {status.data.stats.network}, not modified: {status.data.stats.notModified}, cache hits: {status.data.stats.cacheHits}, errors: {status.data.stats.errors}</p> : null}
			</div>
		</div> : null}
		{showFindings ? <FindingsDialog title={t("finding.title", {name: "5etools"})} url="/api/admin/data/findings" onClose={() => setShowFindings(false)} /> : null}
		<BackupPanel onRestored={() => {
			load().catch(e => toast(e.message, "error"));
			setTimeout(loadData, 2500); // the open page keeps the old data until the new data is here
		}} />
	</div>;
}

const GROUP_ORDER = ["core", "supplement", "setting", "supplement-alt", "adventure", "ua", "homebrew", "other"];
const ENTITY_KINDS = [["class", "classes"], ["subclass", "subclasses"], ["race", "races"], ["background", "backgrounds"], ["feat", "feats"], ["optionalfeature", "optionalfeatures"], ["spell", "spells"], ["item", "items"], ["baseitem", "baseitems"], ["magicvariant", "magicvariants"]];

/** Server-wide block list or allow list of sources, plus single blocked entries (like the 5etools block list). */
export function ContentPolicyPanel () {
	const t = useT();
	const {toast, idx, loadData} = useApp();
	const [state, setState] = useState(null);
	const [policy, setPolicy] = useState(null);
	const [filter, setFilter] = useState("");
	const [query, setQuery] = useState("");
	const [busy, setBusy] = useState(false);
	const [imported, setImported] = useState(false);
	const load = useCallback(async () => {
		const res = await get("/api/admin/content");
		setState(res);
		setPolicy(res.policy);
		setImported(false);
	}, []);
	useEffect(() => {
		load().catch(e => toast(e.message, "error"));
	}, [load, toast]);
	const listed = useMemo(() => new Set((policy?.sources || []).map(x => x.toLowerCase())), [policy]);
	const groups = useMemo(() => {
		const out = new Map();
		const f = filter.trim().toLowerCase();
		for (const src of state?.sources || []) {
			if (f && !src.name.toLowerCase().includes(f) && !src.id.toLowerCase().includes(f)) continue;
			const g = src.group || "other";
			if (!out.has(g)) out.set(g, []);
			out.get(g).push(src);
		}
		for (const list of out.values()) list.sort((a, b) => a.name.localeCompare(b.name));
		return [...out.entries()].sort((a, b) => GROUP_ORDER.indexOf(a[0]) - GROUP_ORDER.indexOf(b[0]));
	}, [state, filter]);
	const matches = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!idx || q.length < 2) return [];
		const out = [];
		for (const [kind, prop] of ENTITY_KINDS) {
			for (const e of idx[prop]?.values?.() || []) {
				if (!e?.name || !e.name.toLowerCase().includes(q) || e._versionOf) continue;
				// A magic variant is blocked as an item. Homebrew can have an item of the same name.
				const hit = {kind: kind === "magicvariant" ? "item" : kind, name: e.name, source: sourceOf(kind, e)};
				if (kind === "magicvariant" && out.some(o => o.kind === "item" && o.name.toLowerCase() === hit.name.toLowerCase() && String(o.source).toLowerCase() === hit.source.toLowerCase())) continue;
				out.push(hit);
				if (out.length >= MAX_HITS) return out;
			}
		}
		return out;
	}, [idx, query]);
	// Blocked entries stay in the result list (marked), so the rows do not move under the pointer.
	const blockedKeys = useMemo(() => new Set((policy?.entities || []).map(e => `${e.kind}|${e.name.toLowerCase()}|${e.source.toLowerCase()}`)), [policy]);
	const [confirmMode, setConfirmMode] = useState(null);
	if (!state || !policy) return <Spinner label={t("common.loading")} />;
	const keyOf = e => `${e.kind}|${e.name.toLowerCase()}|${String(e.source).toLowerCase()}`;
	const openHits = matches.filter(m => !blockedKeys.has(keyOf(m)));
	const blockedHits = matches.filter(m => blockedKeys.has(keyOf(m)));
	const unblock = entries => {
		const gone = new Set(entries.map(keyOf));
		setPolicy({...policy, entities: policy.entities.filter(e => !gone.has(keyOf(e)))});
	};
	const setSources = list => setPolicy({...policy, sources: [...new Set(list)]});
	const toggle = id => setSources(listed.has(id.toLowerCase()) ? policy.sources.filter(x => x.toLowerCase() !== id.toLowerCase()) : [...policy.sources, id]);
	const idsOf = pred => (state.sources || []).filter(pred).map(x => x.id);
	const save = async () => {
		setBusy(true);
		try {
			await put("/api/admin/content", policy);
			toast(t("content.saved"), "success");
			setTimeout(loadData, 2500); // the open page keeps the old data until the new data is here
			await load();
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};
	const white = policy.mode === "whitelist";
	/** A 5etools blocklist changes the form only. The server checks the result on "Save". */
	const planImport = parsed => {
		const res = mergeIntoContentPolicy(policy, parsed);
		const counts = field => ({sources: countText(t, "sources", res.sources[field]), entries: countText(t, "entries", res.entities[field])});
		const notes = [];
		if (res.sources.already || res.entities.already) notes.push(t("content.import.already", counts("already")));
		if (white && res.sources.blocked) notes.push(t("content.import.allowList"));
		return {
			headline: t("content.import.willBlock", counts("blocked")),
			warning: res.problem ? t(`content.import.problem.${res.problem}`) : null,
			notes,
			apply: res.sources.blocked || res.entities.blocked ? () => {
				setPolicy(res.policy);
				setImported(true);
			} : null,
		};
	};
	return <div className="panel">
		<div className="panel__head"><h2 className="panel__title">{t("content.title")}</h2>
			<BlocklistImport className="btn btn-sm" knownIds={(state.sources || []).map(x => x.id)} plan={planImport} />
		</div>
		<div className="panel__body">
			<p className="small">{t("content.intro")}</p>
			<div className="row mb wrap">
				<div className="btn-group">
					{["blacklist", "whitelist"].map(mode => <button key={mode} type="button" className={`btn btn-sm${policy.mode === mode ? " active" : ""}`} aria-pressed={policy.mode === mode} onClick={() => {
						if (policy.mode === mode) return;
						// The checked sources mean the opposite in the other mode: start with an empty list.
						if (policy.sources.length) setConfirmMode(mode);
						else setPolicy({...policy, mode});
					}}>{t(`content.mode.${mode}`)}</button>)}
				</div>
				<span className="small muted">{white ? (policy.sources.length ? t("content.mode.whitelistHint") : t("content.mode.whitelistEmpty")) : t("content.mode.blacklistHint")}</span>
			</div>
			<div className="row mb wrap">
				<span className="small muted">{t("content.quick")}:</span>
				{white ? <>
					<button type="button" className="btn btn-xs" onClick={() => setSources(idsOf(x => x.group === "core"))}>{t("content.quick.core")}</button>
					<button type="button" className="btn btn-xs" onClick={() => setSources(idsOf(x => x.group !== "ua" && x.group !== "homebrew" && x.group !== "other"))}>{t("content.quick.official")}</button>
				</> : <>
					<button type="button" className="btn btn-xs" onClick={() => setSources([...policy.sources, ...idsOf(x => x.group === "ua")])}>{t("content.quick.ua")}</button>
					<button type="button" className="btn btn-xs" onClick={() => setSources([...policy.sources, ...idsOf(x => x.group === "adventure")])}>{t("content.quick.adventures")}</button>
					<button type="button" className="btn btn-xs" onClick={() => setSources([...policy.sources, ...idsOf(x => x.group === "other")])}>{t("content.quick.other")}</button>
					<button type="button" className="btn btn-xs" onClick={() => setSources([...policy.sources, ...idsOf(x => x.group === "homebrew")])}>{t("content.quick.homebrew")}</button>
				</>}
				{/* Check every source of one rules year, in addition to the checked ones. */}
				{["2014", "2024"].map(year => <button key={year} type="button" className="btn btn-xs" onClick={() => setSources(addSources(policy.sources, sourcesOfEdition(state.sources, year)))}>{t("content.quick.year", {year})}</button>)}
				<button type="button" className="btn btn-xs" onClick={() => setSources([])}>{t("content.quick.clear")}</button>
				<span className="small muted">{t(white ? "content.countAllowed" : "content.countBlocked", {n: policy.sources.length, s: policy.sources.length === 1 ? "" : "s"})}</span>
			</div>
			<input type="search" placeholder={t("content.filterSources")} value={filter} onChange={e => setFilter(e.target.value)} className="mb" style={{maxWidth: 320}} />
			<div className="sources-list">{groups.map(([g, list]) => <div key={g}>
				<div className="sources-group">{t(`content.group.${g}`, {fallback: g})}</div>
				{list.map(src => <label key={src.id} title={src.id}>
					<input type="checkbox" checked={listed.has(src.id.toLowerCase())} onChange={() => toggle(src.id)} />
					{" "}{src.name} <span className="small muted">{src.id}{src.edition ? ` · ${src.edition}` : ""} · {src.count}</span>
				</label>)}
			</div>)}</div>

			<h3 className="section-title mt">{t("content.entities")}</h3>
			<p className="small muted">{t("content.entitiesHint")}</p>
			<input type="search" placeholder={t("content.searchEntities")} value={query} onChange={e => setQuery(e.target.value)} style={{maxWidth: 320}} />
			{matches.length ? <div className="row mt wrap">
				<button type="button" className="btn btn-xs" disabled={!openHits.length} onClick={() => setPolicy({...policy, entities: [...policy.entities, ...openHits]})}>{t("content.blockShown", {n: openHits.length})}</button>
				<button type="button" className="btn btn-xs" disabled={!blockedHits.length} onClick={() => unblock(blockedHits)}>{t("content.unblockShown", {n: blockedHits.length})}</button>
				{matches.length >= MAX_HITS ? <span className="small muted">{t("content.firstHits", {n: MAX_HITS})}</span> : null}
			</div> : null}
			{matches.length ? <ul className="list-plain mt">{matches.map(m => {
				const key = `${m.kind}|${m.name.toLowerCase()}|${String(m.source).toLowerCase()}`;
				const isBlocked = blockedKeys.has(key);
				return <li key={key}>
					<span className="grow">{m.name} <span className="small muted">{t(`content.kind.${m.kind}`, {fallback: m.kind})} · {m.source}</span></span>
					<button type="button" className={`btn btn-xs${isBlocked ? " active" : ""}`} aria-pressed={isBlocked}
						onClick={() => setPolicy({...policy, entities: isBlocked
							? policy.entities.filter(e => `${e.kind}|${e.name.toLowerCase()}|${e.source.toLowerCase()}` !== key)
							: [...policy.entities, m]})}>{isBlocked ? t("content.blocked") : t("content.block")}</button>
				</li>;
			})}</ul> : null}
			{policy.entities.length > 1 ? <div className="row mt"><button type="button" className="btn btn-xs" onClick={() => unblock(policy.entities)}>{t("content.unblockAll", {n: policy.entities.length})}</button></div> : null}
			{policy.entities.length ? <ul className="list-plain mt">{policy.entities.map((e, i) => <li key={`${e.kind}|${e.name}|${e.source}`}>
				<span className="grow"><b>{e.name}</b> <span className="small muted">{t(`content.kind.${e.kind}`, {fallback: e.kind})} · {e.source}</span></span>
				<button type="button" className="btn btn-xs" onClick={() => setPolicy({...policy, entities: policy.entities.filter((_, j) => j !== i)})}>{t("content.unblock")}</button>
			</li>)}</ul> : <p className="small muted mt">{t("content.noEntities")}</p>}

			<div className="row mt">
				<button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? t("common.saving") : t("common.save")}</button>
				{imported ? <span className="small muted" role="status">{t("content.import.pending")}</span> : null}
			</div>
		</div>
		{confirmMode ? <Confirm message={t("content.mode.switchConfirm", {n: policy.sources.length})} onNo={() => setConfirmMode(null)} onYes={() => {
			setPolicy({...policy, mode: confirmMode, sources: []});
			setConfirmMode(null);
		}} /> : null}
	</div>;
}

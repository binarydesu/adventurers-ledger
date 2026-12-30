import {useCallback, useEffect, useMemo, useState} from "react";
import {get, post, storage} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {usePageLoad} from "../lib/page-load.js";
import {useT} from "../i18n/index.js";
import {DataBuilding, PageWait} from "../components/ui.jsx";
import {HomebrewBrowser} from "../components/sources/HomebrewBrowser.jsx";
import {HomebrewList} from "../components/sources/HomebrewList.jsx";
import {MissingSources, needsOf} from "../components/sources/MissingSources.jsx";
import {HOMEBREW_REPO} from "../lib/public-repos.js";

const MAX_BYTES = 8 * 1024 * 1024;

export function HomebrewPage () {
	const t = useT();
	const {toast, takeNewData, session, idx} = useApp();
	const isAdmin = session?.user?.role === "admin";
	const canUpload = isAdmin || session?.homebrewUploads === "users";
	const [list, setList] = useState(null);
	const [url, setUrl] = useState(() => String(storage.get("ledger.brewAddress", "")));
	const [busy, setBusy] = useState(false);
	const [tab, setTab] = useState("installed");
	const [needs, setNeeds] = useState([]); // of the file that the user added last
	const {load, error} = usePageLoad(useCallback(async () => setList((await get("/api/homebrew")).homebrew), []));
	useEffect(() => {
		load();
	}, [load, idx]); // new data has new findings for the list
	// Stores one file; throws on error (the browser shows its own messages).
	// With `more`, further files follow: the rules data loads once, after the last one.
	const store = async (text, name, {more = false} = {}) => {
		if (text.length > MAX_BYTES) throw new Error(t("brew.tooLarge"));
		const res = await post("/api/homebrew", {json: text, name});
		await load();
		if (!more) takeNewData();
		return res;
	};
	const upload = async (text, name) => {
		setBusy(true);
		setNeeds([]);
		try {
			const res = await store(text, name);
			setNeeds([needsOf(res.homebrew.name, text)]);
			toast(t("brew.uploaded", {name: res.homebrew.name, count: res.homebrew.count}), "success");
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};
	const installedSources = useMemo(() => new Set((list || []).flatMap(b => b.sources.map(s => String(s.json).toLowerCase()))), [list]);
	if (!list) return <PageWait error={error} retry={load} />;
	const repoTexts = {
		intro: t("brew.repoIntro"),
		installed: t("brew.installed"),
		error: message => t("brew.repoError", {message}),
		confirm: n => t("brew.partners.confirm", {n}),
		stopped: n => t("brew.partners.stopped", {n}),
	};
	return <div>
		<h2 className="section-title">{t("brew.title")}</h2>
		<DataBuilding />
		<p className="small">{t("brew.intro")}</p>
		{canUpload ? <div className="tabs" role="tablist">
			<button type="button" role="tab" aria-selected={tab === "installed"} onClick={() => setTab("installed")}>
				{t("brew.tab.installed", {n: list.length})}
			</button>
			<button type="button" role="tab" aria-selected={tab === "browse"} onClick={() => setTab("browse")}>{t("brew.tab.browse")}</button>
		</div> : null}
		{tab === "browse" && canUpload ? <HomebrewBrowser repo={HOMEBREW_REPO} texts={repoTexts} installedSources={installedSources} upload={store}
			finish={() => takeNewData()} bulk={isAdmin} /> : <>
		{!canUpload ? <p className="alert alert-info">{t("brew.adminsOnly")}</p> : <><div className="row mb">
			<label className="btn btn-primary">{t("brew.upload")}<input type="file" accept="application/json,.json" className="hidden" onChange={async e => {
				const f = e.target.files?.[0];
				e.target.value = "";
				if (f) await upload(await f.text(), f.name.replace(/\.json$/i, ""));
			}} /></label>
			<form className="row grow" onSubmit={async e => {
				e.preventDefault();
				let u;
				try {
					u = new URL(url);
					if (u.protocol !== "https:") throw new Error();
				} catch {
					return toast(t("brew.badUrl"), "error");
				}
				setBusy(true);
				try {
					const res = await fetch(u.toString(), {credentials: "omit", referrerPolicy: "no-referrer"});
					if (!res.ok) throw new Error(`HTTP ${res.status}`);
					const text = await res.text();
					await upload(text, decodeURIComponent(u.pathname.split("/").pop() || "homebrew").replace(/\.json$/i, ""));
					storage.set("ledger.brewAddress", url);
				} catch (err) {
					toast(err.message, "error");
					setBusy(false);
				}
			}}>
				<input type="url" className="grow" placeholder="https://..." value={url} onChange={e => setUrl(e.target.value)}
					aria-label={t("brew.fromUrl")} />
				<button className="btn" disabled={busy}>{t("brew.fromUrl")}</button>
			</form>
		</div>
		<p className="small muted">{t("brew.urlHint")}</p></>}
		<MissingSources needs={needs} installedSources={installedSources} onClose={() => setNeeds([])} />
		<HomebrewList list={list} isAdmin={isAdmin} reload={load} />
		</>}
	</div>;
}

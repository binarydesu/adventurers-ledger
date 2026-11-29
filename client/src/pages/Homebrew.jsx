import {useCallback, useEffect, useMemo, useState} from "react";
import {get, post, put, del} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {Spinner, Confirm, IconButton} from "../components/ui.jsx";
import {HomebrewBrowser} from "../components/HomebrewBrowser.jsx";

const MAX_BYTES = 8 * 1024 * 1024;

export function HomebrewPage () {
	const t = useT();
	const {toast, loadData, session} = useApp();
	const isAdmin = session?.user?.role === "admin";
	const canUpload = isAdmin || session?.homebrewUploads === "users";
	const [list, setList] = useState(null);
	const [url, setUrl] = useState("");
	const [busy, setBusy] = useState(false);
	const [confirm, setConfirm] = useState(null);
	const [tab, setTab] = useState("installed");
	const load = useCallback(async () => setList((await get("/api/homebrew")).homebrew), []);
	useEffect(() => {
		load().catch(e => toast(e.message, "error"));
	}, [load, toast]);
	// Stores one file; throws on error (the browser shows its own messages).
	// With `more`, further files follow: the rules data loads once, after the last one.
	const store = async (text, name, {more = false} = {}) => {
		if (text.length > MAX_BYTES) throw new Error(t("brew.tooLarge"));
		const res = await post("/api/homebrew", {json: text, name});
		await load();
		if (!more) setTimeout(loadData, 1500);
		return res;
	};
	const upload = async (text, name) => {
		setBusy(true);
		try {
			const res = await store(text, name);
			toast(t("brew.uploaded", {name: res.homebrew.name, count: res.homebrew.count}), "success");
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};
	const installedSources = useMemo(() => new Set((list || []).flatMap(b => b.sources.map(s => String(s.json).toLowerCase()))), [list]);
	if (!list) return <Spinner label={t("common.loading")} />;
	return <div>
		<h2 className="section-title">{t("brew.title")}</h2>
		<p className="small">{t("brew.intro")}</p>
		{canUpload ? <div className="tabs" role="tablist">
			<button type="button" role="tab" aria-selected={tab === "installed"} onClick={() => setTab("installed")}>{t("brew.tab.installed", {n: list.length})}</button>
			<button type="button" role="tab" aria-selected={tab === "browse"} onClick={() => setTab("browse")}>{t("brew.tab.browse")}</button>
		</div> : null}
		{tab === "browse" && canUpload ? <HomebrewBrowser installedSources={installedSources} upload={store} finish={() => setTimeout(loadData, 1500)} bulk={isAdmin} /> : <>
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
					if (u.protocol !== "https:") throw new Error("https only");
				} catch {
					return toast("Invalid URL (https only)", "error");
				}
				setBusy(true);
				try {
					const res = await fetch(u.toString(), {credentials: "omit", referrerPolicy: "no-referrer"});
					if (!res.ok) throw new Error(`HTTP ${res.status}`);
					const text = await res.text();
					await upload(text, decodeURIComponent(u.pathname.split("/").pop() || "homebrew").replace(/\.json$/i, ""));
					setUrl("");
				} catch (err) {
					toast(err.message, "error");
					setBusy(false);
				}
			}}>
				<input type="url" className="grow" placeholder="https://..." value={url} onChange={e => setUrl(e.target.value)} aria-label={t("brew.fromUrl")} />
				<button className="btn" disabled={busy}>{t("brew.fromUrl")}</button>
			</form>
		</div>
		<p className="small muted">{t("brew.urlHint")}</p></>}
		{list.length ? <table className="table"><tbody>{list.map(b => <tr key={b.id} className={b.disabled ? "row--off" : undefined}>
			<td><b>{b.name}</b>{b.disabled ? <span className="tag tag-off">{t("brew.off")}</span> : null}<div className="small muted">{b.sources.map(s => s.json).join(", ")}</div>
				{b.disabled ? <div className="small muted">{t("brew.offHint")}</div> : null}
				{b.quarantined ? <div className="small text-danger">{t("brew.quarantined")} <span className="muted">({b.quarantined.reason})</span></div> : null}</td>
			<td className="small">{t("brew.entries", {count: b.count})}</td>
			<td className="small muted">{t("brew.by", {user: b.uploadedBy})}</td>
			<td className="right">
				<span className="icon-row" style={{justifyContent: "flex-end"}}>
					{b.quarantined && isAdmin ? <IconButton icon="unlock" label={t("brew.release")} onClick={async () => {
						await post(`/api/homebrew/${b.id}/release`).catch(e => toast(e.message, "error"));
						await load();
						setTimeout(loadData, 3000);
					}} /> : null}
					{(b.mine || isAdmin) && !b.quarantined ? <IconButton icon={b.disabled ? "eye" : "eyeoff"} label={b.disabled ? t("brew.switchOn") : t("brew.switchOff")} onClick={async () => {
						await put(`/api/homebrew/${b.id}`, {enabled: Boolean(b.disabled)}).catch(e => toast(e.message, "error"));
						await load();
						setTimeout(loadData, 1500);
					}} /> : null}
					{b.mine || isAdmin ? <IconButton icon="trash" variant="danger" label={t("common.delete")} onClick={() => setConfirm(b)} /> : null}
				</span>
			</td>
		</tr>)}</tbody></table> : <p className="muted">{t("brew.empty")}</p>}
		</>}
		{confirm ? <Confirm message={t("common.confirmDelete", {name: confirm.name})} onNo={() => setConfirm(null)} onYes={async () => {
			const b = confirm;
			setConfirm(null);
			await del(`/api/homebrew/${b.id}`).catch(e => toast(e.message, "error"));
			await load();
			setTimeout(loadData, 1500);
		}} /> : null}
	</div>;
}

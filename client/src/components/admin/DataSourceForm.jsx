// The form for the 5etools data source of the server.
import {useCallback, useEffect, useState} from "react";
import {get, put} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {PageWait} from "../ui.jsx";
import {GITHUB_SOURCE} from "../../lib/public-repos.js";

/** The fields for a data source on a web server. */
function UrlFields ({f, setF, passwordSet}) {
	const t = useT();
	const set = key => e => setF({...f, [key]: e.target.value});
	const useGithub = () => setF({...f, mode: "url", url: GITHUB_SOURCE.url, imgUrl: GITHUB_SOURCE.imgUrl, user: "", pass: ""});
	return <>
		<div className="alert alert-info small">{t("data.githubHint")}{" "}
			<button type="button" className="btn btn-xs" onClick={useGithub}>{t("data.useGithub")}</button>
		</div>
		<div className="field">
			<label htmlFor="ds-url">{t("data.url")}</label>
			<input id="ds-url" type="url" value={f.url} onChange={set("url")} required placeholder="https://" />
			<span className="hint">{t("data.urlHint")}</span>
		</div>
		<div className="row">
			<div className="field grow">
				<label htmlFor="ds-user">{t("data.user")}</label>
				<input id="ds-user" type="text" autoComplete="off" value={f.user} onChange={set("user")} />
			</div>
			<div className="field grow">
				<label htmlFor="ds-pass">{t("data.pass")}</label>
				<input id="ds-pass" type="password" autoComplete="new-password" value={f.pass} onChange={set("pass")}
					placeholder={passwordSet ? t("data.passKeep") : ""} />
			</div>
		</div>
		<div className="field">
			<label htmlFor="ds-img">{t("data.imgUrl")}</label>
			<input id="ds-img" type="url" value={f.imgUrl} onChange={set("imgUrl")} placeholder="https://" />
			<span className="hint">{t("data.imgUrlHint")}</span>
		</div>
	</>;
}

const COUNTED = ["class", "subclass", "race", "background", "feat", "spell", "item"];

/** What the data has, and when it was built. */
function DataCounts ({status: st}) {
	const t = useT();
	const counts = Object.entries(st.counts).filter(([k]) => COUNTED.includes(k)).map(([k, v]) => `${v} ${k}`).join(", ");
	return <p className="small muted">
		{counts}, {t("data.monsters", {n: st.monsters})} {st.builtAt ? t("data.built", {when: new Date(st.builtAt).toLocaleString()}) : ""}
	</p>;
}

export function DataSourceForm ({onSaved}) {
	const t = useT();
	const {reloadSession, toast, setIdx} = useApp();
	const [info, setInfo] = useState(null);
	const [f, setF] = useState({mode: "url", url: "", user: "", pass: "", dir: "", imgUrl: ""});
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const load = useCallback(async () => {
		setError(null);
		const res = await get("/api/admin/datasource");
		setInfo(res);
		const ds = res.dataSource;
		if (ds && !ds.envManaged && ds.configured) {
			setF({mode: ds.mode, url: ds.url || "", user: ds.user || "", pass: "", dir: ds.dir || "", imgUrl: ds.imgUrl || ""});
		}
	}, []);
	const start = useCallback(() => load().catch(e => setError(e.message)), [load]);
	useEffect(() => {
		start();
	}, [start]);
	if (!info) return <PageWait error={error} retry={start} />;
	const ds = info.dataSource;
	const st = info.status;
	const save = async e => {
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
	};
	const modeButton = mode => <button type="button" className={`btn btn-sm${f.mode === mode ? " active" : ""}`} onClick={() => setF({...f, mode})}>
		{t(`data.mode.${mode}`)}
	</button>;
	const location = ds.auth && ds.auth !== "none" ? ` (${t("data.auth", {auth: ds.auth})})` : "";
	return <div className="panel">
		<div className="panel__head">
			<h2 className="panel__title">{t("data.title")}</h2><span className="pill">{t(`data.state.${st.state}`, {fallback: st.state})}</span>
		</div>
		<div className="panel__body">
			{st.error ? <div className="alert alert-danger">{st.error}</div> : null}
			{ds.envManaged ? <>
				<div className="alert alert-info">{t("data.envManaged")}</div>
				<p className="small">{ds.location}{location}</p>
			</> : <form onSubmit={save}>
				<p className="small">{t("data.intro")}</p>
				{error ? <div className="alert alert-danger">{error}</div> : null}
				<div className="btn-group mb">
					{modeButton("url")}
					{modeButton("dir")}
				</div>
				{f.mode === "url" ? <UrlFields f={f} setF={setF} passwordSet={ds.passwordSet} /> : <div className="field">
					<label htmlFor="ds-dir">{t("data.dir")}</label>
					<input id="ds-dir" type="text" value={f.dir} onChange={e => setF({...f, dir: e.target.value})} required />
				</div>}
				<button className="btn btn-primary" disabled={busy}>{busy ? t("common.saving") : t("data.save")}</button>
				<p className="small muted mt">{t("data.legal")}</p>
			</form>}
			{st.counts ? <DataCounts status={st} /> : null}
		</div>
	</div>;
}

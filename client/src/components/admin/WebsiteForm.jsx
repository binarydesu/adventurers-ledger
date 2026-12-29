// The form for the links to the 5etools website of the operator.
import {useEffect, useState} from "react";
import {get, put} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";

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
	const save = async e => {
		e.preventDefault();
		setError(null);
		try {
			take((await put("/api/admin/website", {url, links})).website);
			await reloadSession();
			toast(t("common.saved"), "success");
		} catch (err) {
			setError(err.message);
		}
	};
	return <div className="panel">
		<div className="panel__head"><h2 className="panel__title">{t("website.title")}</h2></div>
		<div className="panel__body">
			<p className="small">{t("website.intro")}</p>
			{info.fixed ? <div className="alert alert-info small">{t("website.fixed", {url: info.fixed})}</div> : <form onSubmit={save}>
				{error ? <div className="alert alert-danger">{error}</div> : null}
				<label className="row small mb">
					<input type="checkbox" checked={links} onChange={e => setLinks(e.target.checked)} /> {t("website.links")}
				</label>
				<div className="field"><label htmlFor="web-url">{t("website.url")}</label>
					<input id="web-url" type="url" maxLength={300} value={url} disabled={!links} onChange={e => setUrl(e.target.value)}
						placeholder={info.automatic || "https://"} />
					<span className="hint">{info.automatic ? t("website.automatic", {url: info.automatic}) : t("website.noAutomatic")}</span>
				</div>
				<button className="btn">{t("common.save")}</button>
			</form>}
		</div>
	</div>;
}

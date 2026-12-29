// The page of the admin: the data source, the website, the content rules, the state of the server and the backups.
import {useCallback, useEffect, useState} from "react";
import {get, post} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {usePageLoad} from "../lib/page-load.js";
import {useT} from "../i18n/index.js";
import {DataBuilding, PageWait} from "../components/ui.jsx";
import {BackupPanel} from "../components/storage/BackupPanel.jsx";
import {FindingsDialog} from "../components/sources/Findings.jsx";
import {DataSourceForm} from "../components/admin/DataSourceForm.jsx";
import {WebsiteForm} from "../components/admin/WebsiteForm.jsx";
import {ContentPolicyPanel} from "../components/admin/ContentPolicyPanel.jsx";

/** The state of the server: its data, the check of it, the stored pictures and the requests. `act` runs a button. */
function StatusPanel ({status, act, onShowFindings}) {
	const t = useT();
	const {findings, brewFindings} = status.data;
	const found = findings ? <button className="btn btn-sm btn-link" onClick={onShowFindings}>
		{findings === 1 ? t("finding.one") : t("finding.count", {n: findings})}
	</button> : t("admin.dataCheck.ok");
	return <div className="panel admin-status">
		<div className="panel__head"><h2 className="panel__title">{t("admin.status")}</h2>
			<button className="btn btn-sm" onClick={() => act(() => post("/api/admin/data/refresh"), t("data.state.refreshing"))}>{t("data.refresh")}</button>
			<button className="btn btn-sm" onClick={() => act(() => post("/api/admin/images/clear"), t("common.done"))}>{t("admin.clearImages")}</button>
		</div>
		<div className="panel__body small">
			<p>{t("admin.counts", status)}</p>
			{status.data.state === "ready" ? <p>
				{t("admin.dataCheck")}: {found}
				{brewFindings ? <>{" "}<a href="#/homebrew">{t("admin.dataCheck.brews", {n: brewFindings})}</a></> : null}
			</p> : null}
			<p>{t("admin.images", {files: status.images.files, mb: (status.images.bytes / 1e6).toFixed(1)})}</p>
			{status.data.stats ? <p className="muted">{t("admin.requests", status.data.stats)}</p> : null}
		</div>
	</div>;
}

export function AdminPage () {
	const t = useT();
	const {session, toast, takeNewData} = useApp();
	const [status, setStatus] = useState(null);
	const [showFindings, setShowFindings] = useState(false);
	const {load, error} = usePageLoad(useCallback(async () => setStatus(await get("/api/admin/status")), []));
	useEffect(() => {
		load();
	}, [load]);
	if (session?.user?.role !== "admin") return <p>{t("admin.only")}</p>;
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
		<DataBuilding />
		<DataSourceForm onSaved={load} />
		<WebsiteForm />
		{status?.data?.state === "ready" ? <ContentPolicyPanel /> : null}
		{status ? <StatusPanel status={status} act={act} onShowFindings={() => setShowFindings(true)} /> : <PageWait error={error} retry={load} />}
		{showFindings
			? <FindingsDialog title={t("finding.title", {name: "5etools"})} url="/api/admin/data/findings" onClose={() => setShowFindings(false)} />
			: null}
		<BackupPanel onRestored={() => {
			load();
			takeNewData();
		}} />
	</div>;
}

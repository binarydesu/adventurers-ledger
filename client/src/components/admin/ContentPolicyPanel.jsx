// The panel of the admin that sets which content the server offers.
import {useCallback, useEffect, useState} from "react";
import {get, put} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {usePageLoad} from "../../lib/page-load.js";
import {useT} from "../../i18n/index.js";
import {mergeIntoContentPolicy} from "@shared/engine/blocklist.js";
import {Confirm, PageWait} from "../ui.jsx";
import {BlocklistImport, countText} from "../sources/BlocklistImport.jsx";
import {SourceRules} from "./SourceRules.jsx";
import {BlockedEntries} from "./BlockedEntries.jsx";

/** Server-wide block list or allow list of sources, plus single blocked entries (like the 5etools block list). */
export function ContentPolicyPanel () {
	const t = useT();
	const {toast, takeNewData} = useApp();
	const [state, setState] = useState(null);
	const [policy, setPolicy] = useState(null);
	const [busy, setBusy] = useState(false);
	const [imported, setImported] = useState(false);
	const {load, error} = usePageLoad(useCallback(async () => {
		const res = await get("/api/admin/content");
		setState(res);
		setPolicy(res.policy);
		setImported(false);
	}, []));
	useEffect(() => {
		load();
	}, [load]);
	const [confirmMode, setConfirmMode] = useState(null);
	if (!state || !policy) return <PageWait error={error} retry={load} />;
	const save = async () => {
		setBusy(true);
		try {
			await put("/api/admin/content", policy);
			toast(t("content.saved"), "success");
			takeNewData();
			await load();
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};
	/** A 5etools blocklist changes the form only. The server checks the result on "Save". */
	const planImport = parsed => {
		const res = mergeIntoContentPolicy(policy, parsed);
		const counts = field => ({sources: countText(t, "sources", res.sources[field]), entries: countText(t, "entries", res.entities[field])});
		const notes = [];
		if (res.sources.already || res.entities.already) notes.push(t("content.import.already", counts("already")));
		if (policy.mode === "whitelist" && res.sources.blocked) notes.push(t("content.import.allowList"));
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
	const switchMode = () => {
		setPolicy({...policy, mode: confirmMode, sources: []});
		setConfirmMode(null);
	};
	return <div className="panel">
		<div className="panel__head"><h2 className="panel__title">{t("content.title")}</h2>
			<BlocklistImport className="btn btn-sm" knownIds={(state.sources || []).map(x => x.id)} plan={planImport} />
		</div>
		<div className="panel__body">
			<p className="small">{t("content.intro")}</p>
			<SourceRules policy={policy} setPolicy={setPolicy} sources={state.sources} onSwitch={setConfirmMode} />

			<BlockedEntries policy={policy} setPolicy={setPolicy} />

			<div className="row mt">
				<button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? t("common.saving") : t("common.save")}</button>
				{imported ? <span className="small muted" role="status">{t("content.import.pending")}</span> : null}
			</div>
		</div>
		{confirmMode
			? <Confirm message={t("content.mode.switchConfirm", {n: policy.sources.length})} onNo={() => setConfirmMode(null)} onYes={switchMode} />
			: null}
	</div>;
}

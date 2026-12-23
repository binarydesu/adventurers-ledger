// The static edition keeps the characters in this browser only. This box says so and saves all of them to one file.
import {useRef, useState} from "react";
import {get, post} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {downloadJson} from "../lib/download.js";
import {Icon} from "./ui.jsx";

const MAX_BYTES = 100 * 1024 * 1024;

export function LocalBackup ({canSave, onRestored}) {
	const t = useT();
	const {toast} = useApp();
	const [busy, setBusy] = useState(false);
	const fileRef = useRef(null);
	const run = async job => {
		setBusy(true);
		try {
			await job();
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};
	const restore = async file => {
		if (file.size > MAX_BYTES) throw new Error(t("local.tooLarge"));
		let data;
		try {
			data = JSON.parse(await file.text());
		} catch {
			throw new Error(t("local.badFile"));
		}
		toast(t("local.restored", await post("/api/local/restore", data)), "success");
		await onRestored();
	};
	return <div className="alert alert-info row" data-testid="local-backup">
		<span className="grow" style={{flexBasis: 260}}>{t("local.note")}</span>
		<button type="button" className="btn btn-sm" disabled={busy || !canSave} onClick={() => run(async () => downloadJson(`adventurers-ledger-${new Date().toISOString().slice(0, 10)}.json`, await get("/api/local/backup")))}><Icon name="download" size={16} /> {t("local.save")}</button>
		<button type="button" className="btn btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} /> {t("local.restore")}</button>
		<input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label={t("local.restore")} onChange={e => {
			const f = e.target.files?.[0];
			e.target.value = "";
			if (f) run(() => restore(f));
		}} />
	</div>;
}

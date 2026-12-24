// Without a server, the characters are only in this browser. This box says so and saves all of them to one file.
import {useRef, useState} from "react";
import {get, post, storage} from "../lib/api.js";
import {HOSTED} from "../lib/edition.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {downloadJson} from "../lib/download.js";
import {Icon} from "./ui.jsx";

const MAX_BYTES = 100 * 1024 * 1024;
const SAVED_AT = "ledger.savedAt";

/** `onCharacter(file)` loads the file of one character, of this app or of Foundry VTT. */
export function LocalBackup ({canSave, onRestored, onCharacter}) {
	const t = useT();
	const {toast} = useApp();
	const [busy, setBusy] = useState(false);
	const [savedAt, setSavedAt] = useState(() => storage.get(SAVED_AT));
	const fileRef = useRef(null);
	const save = async () => {
		const today = new Date().toISOString().slice(0, 10);
		downloadJson(`adventurers-ledger-${today}.json`, await get("/api/local/backup"));
		storage.set(SAVED_AT, today);
		setSavedAt(today);
	};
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
		if (data?.kind !== "backup") return onCharacter(file);
		toast(t("local.restored", await post("/api/local/restore", data)), "success");
		return onRestored();
	};
	return <div className="alert alert-info row" data-testid="local-backup">
		<span className="grow" style={{flexBasis: 260}}>{t("local.note")}{HOSTED ? <> {t("source.safari")}{canSave ? <> <b>{savedAt ? t("source.savedAt", {day: savedAt}) : t("source.savedNever")}</b></> : null}</> : null}</span>
		<button type="button" className="btn btn-sm" disabled={busy || !canSave} onClick={() => run(save)}><Icon name="download" size={16} /> {t("local.save")}</button>
		<button type="button" className="btn btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} /> {t("local.restore")}</button>
		<input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label={t("local.restore")} onChange={e => {
			const f = e.target.files?.[0];
			e.target.value = "";
			if (f) run(() => restore(f));
		}} />
	</div>;
}

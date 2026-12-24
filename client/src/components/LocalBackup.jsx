// The editions without a server keep the characters in this browser only. This box says so and saves all of them to one file.
import {useRef, useState} from "react";
import {get, post, storage} from "../lib/api.js";
import {HOSTED} from "../lib/edition.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {downloadJson} from "../lib/download.js";
import {Icon} from "./ui.jsx";

const MAX_BYTES = 100 * 1024 * 1024;

const SAVED_KEY = "ledger.savedAt";
const REMIND_MS = 7 * 86_400_000;

/** `list` has the rows of the characters. `onCharacter(file)` loads the file of one character, of this app or of Foundry VTT. */
export function LocalBackup ({list, onRestored, onCharacter}) {
	const t = useT();
	const {toast} = useApp();
	const [busy, setBusy] = useState(false);
	const [savedAt, setSavedAt] = useState(() => storage.get(SAVED_KEY));
	const fileRef = useRef(null);
	/** Characters changed since the last file, and that was some time ago. */
	const due = HOSTED && list.some(c => !savedAt || (c.updatedAt > savedAt && Date.now() - Date.parse(savedAt) > REMIND_MS));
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
	const save = async () => {
		const at = new Date().toISOString();
		downloadJson(`adventurers-ledger-${at.slice(0, 10)}.json`, await get("/api/local/backup"));
		storage.set(SAVED_KEY, at);
		setSavedAt(at);
	};
	return <div className={`alert ${due ? "alert-warning" : "alert-info"} row`} data-testid="local-backup">
		<span className="grow" style={{flexBasis: 260}}>{t("local.note")}{HOSTED && list.length ? <> <b>{savedAt ? t("local.savedAt", {date: savedAt.slice(0, 10)}) : t("local.neverSaved")}</b></> : null}</span>
		<button type="button" className="btn btn-sm" disabled={busy || !list.length} onClick={() => run(save)}><Icon name="download" size={16} /> {t("local.save")}</button>
		<button type="button" className="btn btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} /> {t("local.restore")}</button>
		<input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label={t("local.restore")} onChange={e => {
			const f = e.target.files?.[0];
			e.target.value = "";
			if (f) run(() => restore(f));
		}} />
	</div>;
}

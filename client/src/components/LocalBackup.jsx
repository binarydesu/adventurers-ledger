// Without a server, the characters and the parties of the DM are only in this browser. This part says so and saves all of
// them to one file. It is always there, so it does not look like a message.
import {useEffect, useRef, useState} from "react";
import {get, post, storage} from "../lib/api.js";
import {HOSTED} from "../lib/edition.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {downloadJson} from "../lib/download.js";
import {Banner, Icon} from "./ui.jsx";

const MAX_BYTES = 100 * 1024 * 1024;
const SAVED_AT = "ledger.savedAt";
const REMIND_DAYS = 30;

/** The day of the last file, such as "2026-12-26", or null. */
export const lastSaved = () => storage.get(SAVED_AT) || null;
/** True when there is no file yet, or only an old one. */
export const saveIsDue = (day, now = Date.now()) => !(now - Date.parse(day) < REMIND_DAYS * 86400000);

/** The number of parties, NPCs and roll tables that this person has as the DM. */
export const countOfDm = async () => {
	const [{parties}, {npcs}, {rollTables}] = await Promise.all([get("/api/parties"), get("/api/npcs"), get("/api/roll-tables")]);
	return parties.filter(p => p.role === "dm").length + npcs.length + rollTables.length;
};

/**
 * `canSave`: there is a character. `onCharacter(file)` loads the file of one character, of this app or of Foundry VTT.
 * `onSaved(day)`: all of them are in a file now.
 */
export function LocalBackup ({canSave, onRestored, onCharacter, onSaved}) {
	const t = useT();
	const {toast} = useApp();
	const [busy, setBusy] = useState(false);
	const [savedAt, setSavedAt] = useState(lastSaved);
	const [isDm, setIsDm] = useState(false);
	const [rejoin, setRejoin] = useState(false); // the file added a party
	const [open, setOpen] = useState(false);
	const fileRef = useRef(null);
	const hasContent = canSave || isDm;
	const look = () => countOfDm().then(n => setIsDm(n > 0), () => {});
	useEffect(() => {
		look();
	}, []);
	const save = async () => {
		const today = new Date().toISOString().slice(0, 10);
		downloadJson(`adventurers-ledger-${today}.json`, await get("/api/local/backup"));
		storage.set(SAVED_AT, today);
		setSavedAt(today);
		onSaved?.(today);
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
		const {parties, npcs, rollTables, ...characters} = await post("/api/local/restore", data);
		toast(t("local.restored", characters), "success");
		if (parties) toast(t("local.restoredParties", parties), "success");
		if (npcs) toast(t("local.restoredNpcs", npcs), "success");
		if (rollTables) toast(t("local.restoredRollTables", rollTables), "success");
		setRejoin(parties?.added > 0);
		look();
		return onRestored();
	};
	return <><div className="row local-backup" id="local-backup" data-testid="local-backup">
		<span className="local-backup__text">
			{t("local.note")}{hasContent ? <> <b>{savedAt ? t("source.savedAt", {day: savedAt}) : t("source.savedNever")}</b></> : null}
			{" "}<button type="button" className="plain-btn local-backup__more" aria-expanded={open} onClick={() => setOpen(!open)}>{t("common.details")}</button>
			{open ? <span className="local-backup__details">{t("local.noteMore")}{HOSTED ? <> {t("source.safari")}</> : null}</span> : null}
		</span>
		<button type="button" className="btn btn-sm" disabled={busy || !hasContent} onClick={() => run(save)}><Icon name="download" size={16} /> {t("local.save")}</button>
		<button type="button" className="btn btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} /> {t("local.restore")}</button>
		<input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label={t("local.restore")} onChange={e => {
			const f = e.target.files?.[0];
			e.target.value = "";
			if (f) run(() => restore(f));
		}} />
	</div>
	{rejoin ? <Banner onClose={() => setRejoin(false)}>{t("local.rejoin")}</Banner> : null}</>;
}

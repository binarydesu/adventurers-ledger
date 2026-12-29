// Without a server, the characters and the parties of the DM are only in this browser. This part says so and saves all of
// them to one file. It is always there, so it does not look like a message.
import {useEffect, useRef, useState} from "react";
import {get, post} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {downloadJson} from "../../lib/download.js";
import {isWebKit, markSaved, useKeepData} from "../../lib/keep-data.js";
import {useStateCopy} from "../../lib/state-copy.js";
import {KeepDataDialog} from "./KeepDataDialog.jsx";
import {Banner, Icon} from "../ui.jsx";

const MAX_BYTES = 100 * 1024 * 1024;

/** The number of parties, NPCs and roll tables that this person has as the DM. */
export const countOfDm = async () => {
	const [{parties}, {npcs}, {rollTables}] = await Promise.all([get("/api/parties"), get("/api/npcs"), get("/api/roll-tables")]);
	return parties.filter(p => p.role === "dm").length + npcs.length + rollTables.length;
};

/** What a restore did, one message for each kind. */
export function tellRestored ({parties, npcs, rollTables, ...characters}, t, toast) {
	toast(t("local.restored", characters), "success");
	if (parties) toast(t("local.restoredParties", parties), "success");
	if (npcs) toast(t("local.restoredNpcs", npcs), "success");
	if (rollTables) toast(t("local.restoredRollTables", rollTables), "success");
}

/**
 * `canSave`: there is a character. `onCharacter(file)` loads the file of one character, of this app or of Foundry VTT.
 */
export function LocalBackup ({canSave, onRestored, onCharacter}) {
	const t = useT();
	const {toast} = useApp();
	const [busy, setBusy] = useState(false);
	const {savedAt, folder, installed} = useKeepData();
	const {trouble: copyTrouble, offer} = useStateCopy();
	const [isDm, setIsDm] = useState(false);
	const [rejoin, setRejoin] = useState(false); // the file added a party
	const [open, setOpen] = useState(false);
	const fileRef = useRef(null);
	const hasContent = canSave || isDm;
	const look = () => countOfDm().then(n => setIsDm(n > 0), () => {});
	// The answer to an offer of the state file can add something too.
	useEffect(() => {
		look();
	}, [offer]);
	const save = async () => {
		downloadJson(`adventurers-ledger-${new Date().toISOString().slice(0, 10)}.json`, await get("/api/local/backup"));
		markSaved();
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
		const result = await post("/api/local/restore", data);
		tellRestored(result, t, toast);
		setRejoin(result.parties?.added > 0);
		look();
		return onRestored();
	};
	return <><div className="row local-backup" id="local-backup" data-testid="local-backup">
		<span className="local-backup__text">
			{t("local.note")}{hasContent ? <> <b>{savedAt ? t("source.savedAt", {day: savedAt}) : t("source.savedNever")}</b></> : null}
			{folder ? <>{" "}
				{folder.trouble ? <b>{t(`keep.trouble.${folder.trouble}`)}</b> : t("keep.on", {folder: folder.name})}
			</> : isWebKit() && !installed ? <> {t("source.safari")}</> : null}
			{copyTrouble ? <> <b>{t(`state.trouble.${copyTrouble}`)}</b></> : null}
			{" "}<button type="button" className="plain-btn local-backup__more" onClick={() => setOpen(true)}>{t("keep.more")}</button>
		</span>
		<button type="button" className="btn btn-sm" disabled={busy || !hasContent} onClick={() => run(save)}>
			<Icon name="download" size={16} />{" "}
			{t("local.save")}
		</button>
		<button type="button" className="btn btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
			<Icon name="upload" size={16} />{" "}
			{t("local.restore")}
		</button>
		<input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label={t("local.restore")} onChange={e => {
			const f = e.target.files?.[0];
			e.target.value = "";
			if (f) run(() => restore(f));
		}} />
	</div>
	{open ? <KeepDataDialog onClose={() => setOpen(false)} /> : null}
	{rejoin ? <Banner onClose={() => setRejoin(false)}>{t("local.rejoin")}</Banner> : null}</>;
}

// Without a server, the characters and the parties of the DM are only in this browser. This part says so and saves all of
// them to one file. It is always there, so it does not look like a message.
import {useEffect, useRef, useState} from "react";
import {gameData} from "@backend";
import {get} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {restoreBackup} from "../../lib/backup-file.js";
import {isWebKit, saveToFile, useKeepData} from "../../lib/keep-data.js";
import {useStateCopy} from "../../lib/state-copy.js";
import {KeepDataDialog} from "./KeepDataDialog.jsx";
import {Banner, Icon} from "../ui.jsx";

const MAX_BYTES = 200 * 1024 * 1024;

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

/** Save all to a file and say so. */
export async function saveAll (t, toast) {
	if (await saveToFile()) toast(t("local.saved"), "success");
	else toast(t("local.savedNoHomebrew"), "error");
}

/** What came besides the documents. A 5etools site has pages of its own for the homebrew. */
function tellHomebrew ({homebrew}, file, t, toast) {
	if (homebrew?.added) toast(t("local.restoredHomebrew", {n: homebrew.added}), "success");
	for (const message of homebrew?.failed || []) toast(message, "error");
	if (!gameData && file.gameData?.homebrew?.length) toast(t("local.homebrewOfSite"), "error");
}

/**
 * `canSave`: there is a character. `onCharacter(file)` loads the file of one character, of this app or of Foundry VTT.
 * `onRestored(address)` gets the address of the rules data from the file, when this browser has none. `loadOnly` is for a
 * new browser, which has nothing to save.
 */
export function LocalBackup ({canSave, onRestored, onCharacter, loadOnly = false}) {
	const t = useT();
	const {toast, reloadSettings} = useApp();
	const [busy, setBusy] = useState(false);
	const {savedAt, folder, installed} = useKeepData();
	const {trouble: copyTrouble, offer} = useStateCopy();
	const [isDm, setIsDm] = useState(false);
	const [rejoin, setRejoin] = useState(false); // the file added a party
	const [mustRestart, setMustRestart] = useState(false); // the file added homebrew
	const [open, setOpen] = useState(false);
	const fileRef = useRef(null);
	const hasContent = canSave || isDm;
	const look = () => countOfDm().then(n => setIsDm(n > 0), () => {});
	// The answer to an offer of the state file can add something too.
	useEffect(() => {
		look();
	}, [offer]);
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
		const result = await restoreBackup(data);
		tellRestored(result.documents, t, toast);
		tellHomebrew(result, data, t, toast);
		setRejoin(result.documents.parties?.added > 0);
		setMustRestart(result.homebrew?.mustRestart === true);
		look();
		await reloadSettings();
		return onRestored(result.homebrew?.address || null);
	};
	return <><div className="row local-backup" id="local-backup" data-testid="local-backup">
		<span className="local-backup__text">
			{t(loadOnly ? "local.fromBefore" : "local.note")}
			{hasContent ? <> <b>{savedAt ? t("source.savedAt", {day: savedAt}) : t("source.savedNever")}</b></> : null}
			{folder ? <>{" "}
				{folder.trouble ? <b>{t(`keep.trouble.${folder.trouble}`)}</b> : t("keep.on", {folder: folder.name})}
			</> : isWebKit() && !installed && !loadOnly ? <> {t("source.safari")}</> : null}
			{copyTrouble ? <> <b>{t(`state.trouble.${copyTrouble}`)}</b></> : null}
			{loadOnly ? null : <>{" "}
				<button type="button" className="plain-btn local-backup__more" onClick={() => setOpen(true)}>{t("keep.more")}</button>
			</>}
		</span>
		{loadOnly ? null : <button type="button" className="btn btn-sm" disabled={busy || !hasContent} onClick={() => run(() => saveAll(t, toast))}>
			<Icon name="download" size={16} />{" "}
			{t("local.save")}
		</button>}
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
	{mustRestart ? <Banner onClose={() => setMustRestart(false)}>
		{t("source.brewAdded")}{" "}
		<button type="button" className="btn btn-sm btn-primary" onClick={() => window.location.reload()}>{t("source.brewApply")}</button>
	</Banner> : null}
	{rejoin ? <Banner onClose={() => setRejoin(false)}>{t("local.rejoin")}</Banner> : null}</>;
}

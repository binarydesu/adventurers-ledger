// The line of the trash below a list: "Deleted characters (2)". A click opens what is in it. Without anything in the
// trash there is no line.
import {useCallback, useEffect, useState} from "react";
import {del, get, post} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Confirm} from "../ui.jsx";

/**
 * `kind` is "characters" or "parties". The line loads again when `list`, the list of the page, is a new one.
 * `onRestored(row)` runs after a thing came back.
 */
export function Trash ({kind, list, onRestored}) {
	const t = useT();
	const {toast} = useApp();
	const [rows, setRows] = useState([]);
	const [open, setOpen] = useState(false);
	const [confirm, setConfirm] = useState(null);
	const [busy, setBusy] = useState(false);
	const load = useCallback(async () => setRows((await get("/api/trash"))[kind]), [kind]);
	useEffect(() => {
		load().catch(e => toast(e.message, "error"));
	}, [load, list, toast]);
	const run = async job => {
		setBusy(true);
		try {
			await job();
		} catch (e) {
			toast(e.message, "error");
		}
		await load().catch(() => {});
		setBusy(false);
	};
	if (!rows.length) return null;
	return <div className="trash" data-testid="trash">
		<button type="button" className="plain-btn trash__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
			{t(`trash.${kind}`, {n: rows.length})}
		</button>
		{open ? <ul className="trash__list">{rows.map(row => <li key={row.id} className="trash__row">
			<span className="trash__text"><b>{row.name || t("common.unnamed")}</b>{" "}
				<span>{[row.summary?.species, row.summary?.classes, row.ruleset].filter(Boolean).join(" · ")}</span>
				<span className="trash__until">{t("trash.until", {day: row.until.slice(0, 10)})}</span></span>
			<span className="row"><button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(async () => {
				await post(`/api/trash/${row.id}/restore`);
				await onRestored(row);
			})}>{t("trash.restore")}</button>
			<button type="button" className="btn btn-sm" disabled={busy} aria-haspopup="dialog" onClick={() => setConfirm(row)}>{t("trash.delete")}</button>
			</span>
		</li>)}</ul> : null}
		{confirm ? <Confirm action={t("trash.delete")} message={t("trash.deleteConfirm", {name: confirm.name || t("common.unnamed")})}
			onNo={() => setConfirm(null)} onYes={() => {
			setConfirm(null);
			run(() => del(`/api/trash/${confirm.id}`));
		}} /> : null}
	</div>;
}

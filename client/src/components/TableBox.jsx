// The parts of a party that only the static edition has: the table that the game master opens for the browsers of the
// players, and the name that the others see.
import {useCallback, useEffect, useState} from "react";
import {inviteUrl} from "@backend";
import {get, post, put} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {usePartyEvents} from "../lib/live.js";
import {useT} from "../i18n/index.js";
import {Confirm, Icon} from "./ui.jsx";

/** Shows whether the table is open. The game master also opens it, and gets the link for the players. */
export function TableBox ({partyId}) {
	const t = useT();
	const {toast} = useApp();
	const [table, setTable] = useState(null);
	const [busy, setBusy] = useState(false);
	const [renewing, setRenewing] = useState(false);
	const path = `/api/local/table/${partyId}`;
	const load = useCallback(() => get(path).then(setTable).catch(() => {}), [path]); // the party can be gone
	useEffect(() => {
		load();
	}, [load]);
	usePartyEvents(partyId, {table: load});
	if (!table) return null;

	const send = async (to, body, message) => {
		setBusy(true);
		try {
			setTable(await post(to, body));
			if (message) toast(message, "success");
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};
	if (table.role === "member") {
		if (table.state === "online" || table.state === "connecting") return null;
		return <div className="alert alert-warning" role="status" data-testid="table">{t(`table.member.${table.state === "refused" ? "refused" : "offline"}`)}</div>;
	}
	if (table.state === "off") return <div className="alert alert-info row" data-testid="table">
		<span className="grow table-text">{t("table.closed")} {t("table.address")}</span>
		<button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => send(path, {open: true})}><Icon name="users" size={16} /> {t("table.open")}</button>
	</div>;
	const url = inviteUrl(table.invite);
	return <div className="alert alert-info" data-testid="table">
		<div className="row">
			<span className="grow table-text" role="status">{t(`table.state.${table.state}`, {n: table.players})}</span>
			<button type="button" className="btn btn-sm" disabled={busy} onClick={() => setRenewing(true)}>{t("table.renew")}</button>
			<button type="button" className="btn btn-sm" disabled={busy} onClick={() => send(path, {open: false})}>{t("table.close")}</button>
		</div>
		<div className="row mt">
			<input type="text" readOnly className="grow" value={url} aria-label={t("table.invite")} onFocus={e => e.target.select()} />
			<button type="button" className="btn btn-sm btn-primary" onClick={async e => {
				const input = e.currentTarget.previousSibling;
				try {
					await navigator.clipboard.writeText(url);
				} catch {
					// Without HTTPS, the browser has only the old way.
					input.select();
					document.execCommand("copy");
				}
				toast(t("table.copied"), "success");
			}}>{t("table.copy")}</button>
		</div>
		{renewing ? <Confirm action={t("table.renew")} message={t("table.renewConfirm")} onNo={() => setRenewing(false)} onYes={() => {
			setRenewing(false);
			send(`${path}/renew`, undefined, t("table.renewed"));
		}} /> : null}
	</div>;
}

/** The name that the others at a table see. */
export function PlayerName () {
	const t = useT();
	const {session, reloadSession, toast} = useApp();
	const saved = session.user.username;
	const [name, setName] = useState(saved);
	return <div className="field player-name"><label htmlFor="player-name">{t("table.name")}</label>
		<input id="player-name" type="text" maxLength={40} value={name} onChange={e => setName(e.target.value)} onBlur={async () => {
			if (name === saved) return;
			try {
				setName((await put("/api/local/name", {name})).name);
				await reloadSession();
			} catch (e) {
				toast(e.message, "error");
			}
		}} />
	</div>;
}

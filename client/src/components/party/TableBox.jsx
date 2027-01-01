// The parts of a party that only the static edition has: the table that the DM opens for the browsers of the
// players, and the name that the others see.
import {useState, useSyncExternalStore} from "react";
import {inviteUrl} from "@backend";
import {post, put} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Confirm, Icon} from "../ui.jsx";
import {InviteQr} from "./InviteQr.jsx";

function onNetworkChange (changed) {
	addEventListener("online", changed);
	addEventListener("offline", changed);
	return () => {
		removeEventListener("online", changed);
		removeEventListener("offline", changed);
	};
}

/** Whether the browser has a network at all. Each render asks again, because the event can come before the new value. */
const useOnline = () => useSyncExternalStore(onNetworkChange, () => navigator.onLine);

/** What a player reads about the table of the DM, or null while the connection works. */
function memberText (t, table, online) {
	if (table.trouble) return t(table.waiting ? "table.member.notTaken" : "table.member.trouble", {message: table.trouble});
	if (table.state === "online" || (online && table.state === "connecting")) return null;
	if (!online) return t(table.waiting ? "table.member.waitingNoInternet" : "table.member.noInternet");
	if (table.state === "refused") return t(table.waiting ? "table.member.oldInvite" : "table.member.refused");
	if (table.state === "blocked") return t("table.member.blocked");
	if (table.state === "error") return t("table.member.error");
	return t(table.waiting ? "table.member.waiting" : "table.member.offline");
}

function MemberLine ({table, online, busy, onRetry}) {
	const t = useT();
	const text = memberText(t, table, online);
	if (!text) return null;
	return <div className="alert alert-warning row" role="status" data-testid="table">
		<span className="grow table-text">{text}</span>
		{table.state === "online" ? null : <button type="button" className="btn btn-sm" disabled={busy} onClick={onRetry}>
			{t(table.busy ? "table.trying" : "table.retry")}
		</button>}
	</div>;
}

/** The link for the players and what goes with it. */
function InviteBox ({table, closed, hidden, busy, onShare, onRenew}) {
	const t = useT();
	const {toast} = useApp();
	const url = inviteUrl(table.link);
	const [code, setCode] = useState(false); // the dialog with the QR code
	const copy = async e => {
		const input = e.currentTarget.previousSibling;
		try {
			await navigator.clipboard.writeText(url);
		} catch {
			// Without HTTPS, the browser has only the old way.
			input.select();
			document.execCommand("copy");
		}
		toast(t("table.copied"), "success");
	};
	return <div className="table-line__invite" hidden={hidden}>
		<div className="row">
			<input type="text" readOnly className="grow" value={url} aria-label={t("table.invite")} onFocus={e => e.target.select()} />
			<button type="button" className="btn btn-sm btn-primary" onClick={copy}>{t("table.copy")}</button>
			<button type="button" className="btn btn-sm" onClick={() => setCode(true)}>{t("table.qr")}</button>
			{table.state === "elsewhere" ? null : <button type="button" className="btn btn-sm" disabled={busy} onClick={onRenew}>{t("table.renew")}</button>}
		</div>
		<p className="small muted">{t(closed ? "table.linkClosed" : "table.openHint")} {t("table.address")}</p>
		{table.sharing ? <>
			<label className="row">
				<input type="checkbox" checked={table.sharing.on} disabled={busy} onChange={e => onShare(e.target.checked)} />{" "}
				<span>{t("table.share")}</span>
			</label>
			<div className="small muted">{t(`table.share.${table.sharing.on ? table.sharing.kind : "off"}`)}</div>
		</> : null}
		{code ? <InviteQr url={url} onClose={() => setCode(false)} /> : null}
	</div>;
}

/** One line that says whether the table is open. The DM also opens it there, and gets the link for the players. */
export function TableBox ({partyId, table, onTable}) {
	const t = useT();
	const {toast} = useApp();
	const online = useOnline();
	const [busy, setBusy] = useState(false);
	const [asking, setAsking] = useState(null); // "renew" or "move"
	const [invite, setInvite] = useState(false); // the link and what goes with it, open after "Open the table"
	if (!table) return null;

	const path = `/api/local/table/${partyId}`;
	const send = async (to, body, message) => {
		setBusy(true);
		try {
			onTable(await post(to, body));
			if (message) toast(message, "success");
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};
	if (table.role === "member") return <MemberLine table={table} online={online} busy={busy || table.busy} onRetry={() => send(path)} />;
	const [renewText, moveText] = [t("table.renew"), t("table.move")];
	const closed = table.state === "off";
	// Only what stops the table is a message with a colored box.
	const trouble = !online || table.state === "elsewhere" || table.state === "error";
	const stateText = closed ? t("table.closed") : t(`table.state.${table.state}`, {n: table.players});
	const showInvite = async () => {
		// The first link of a party needs an address and a secret. The table stays closed.
		if (closed && !table.link) await send(path, {open: false});
		setInvite(!invite);
	};
	return <div className={`table-line${trouble ? " alert alert-warning" : ""}`} data-testid="table">
		<div className="row">
			<span className={trouble ? "grow table-text" : `live-dot${table.state === "open" ? "" : " live-dot--off"}`} role="status">
				{online ? stateText : t(closed ? "table.closedNoInternet" : "table.noInternet")}
			</span>
			{table.state === "elsewhere"
				? <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setAsking("move")}>{moveText}</button>
				: null}
			<button type="button" className="btn btn-sm" aria-expanded={invite} disabled={busy} onClick={showInvite}>
				{t("table.invite")}{" "}
				<span aria-hidden="true">{invite ? "▴" : "▾"}</span>
			</button>
			{closed
				? <button type="button" className="btn btn-sm btn-primary" disabled={busy || !online} onClick={() => {
					setInvite(true);
					send(path, {open: true});
				}}><Icon name="users" size={16} /> {t("table.open")}</button>
				: <button type="button" className="btn btn-sm" disabled={busy} onClick={() => send(path, {open: false})}>{t("table.close")}</button>}
		</div>
		{table.link ? <InviteBox table={table} closed={closed} hidden={!invite} busy={busy} onShare={share => send(path, {share})}
			onRenew={() => setAsking("renew")} /> : null}
		{asking ? <Confirm action={asking === "move" ? moveText : renewText} message={t(`table.${asking}Confirm`)} onNo={() => setAsking(null)} onYes={() => {
			setAsking(null);
			send(`${path}/renew`, {address: asking === "move"}, t("table.renewed"));
		}} /> : null}
	</div>;
}

/** The name that the others at a table see. A party needs one, so the form of the page checks it with `check()`. */
export function usePlayerName () {
	const {session, reloadSession, toast} = useApp();
	const saved = session.user.named === false ? "" : session.user.username;
	const [name, setName] = useState(saved);
	const [missing, setMissing] = useState(false);
	const save = async () => {
		if (!name.trim() || name === saved) return;
		try {
			setName((await put("/api/local/name", {name})).name);
			await reloadSession();
		} catch (e) {
			toast(e.message, "error");
		}
	};
	return {
		name, missing, save, isNew: !saved,
		set: value => {
			setName(value);
			setMissing(false);
		},
		/** False when the name is missing. The field then has the focus and says so. */
		check: () => {
			if (name.trim()) return true;
			setMissing(true);
			document.getElementById("player-name")?.focus();
			return false;
		},
	};
}

export function PlayerName ({player}) {
	const t = useT();
	return <div className="field player-name"><label htmlFor="player-name">{t("table.name")}</label>
		<input id="player-name" type="text" maxLength={40} autoComplete="nickname" value={player.name} aria-invalid={player.missing}
			aria-describedby={player.missing ? "player-name-error" : undefined} onChange={e => player.set(e.target.value)} onBlur={player.save} />
		{player.missing ? <div id="player-name-error" className="field-error" role="alert">{t("table.nameMissing")}</div> : null}
	</div>;
}

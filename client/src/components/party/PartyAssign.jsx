// A window that puts an existing character into a party, or takes it out again.
import {useEffect, useState} from "react";
import {get, post} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {STATIC} from "../../lib/edition.js";
import {afterJoin} from "../../lib/character.js";
import {waitingInvite} from "../../lib/table.js";
import {InviteInput, inviteLabel} from "./InviteInput.jsx";
import {PlayerName, usePlayerName} from "./TableBox.jsx";
import {Modal, Spinner} from "../ui.jsx";

export function PartyAssign ({character, onClose, onChanged}) {
	const t = useT();
	const {toast, idx} = useApp();
	const [parties, setParties] = useState(null);
	const [choice, setChoice] = useState("");
	const [code, setCode] = useState(waitingInvite.get);
	const player = usePlayerName();
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		get("/api/parties").then(r => setParties(r.parties)).catch(e => {
			toast(e.message, "error");
			setParties([]);
		});
	}, [toast]);

	const current = parties?.find(p => p.id === character.partyId) || null;
	const fitting = (parties || []).filter(p => p.ruleset === character.ruleset);
	const join = async body => {
		const {party} = await post("/api/parties/join", {...body, characterId: character.id});
		await afterJoin(character.id, party, idx);
	};
	const run = async (fn, message) => {
		setBusy(true);
		try {
			await fn();
			toast(message, "success");
			onChanged?.();
			onClose();
		} catch (e) {
			toast(e.message, "error");
			setBusy(false);
		}
	};

	return <Modal title={t("party.assign.title", {name: character.name || t("common.unnamed")})} onClose={onClose}
		footer={<button type="button" className="btn" onClick={onClose}>{t("common.close")}</button>}>
		{!parties ? <Spinner label={t("common.loading")} /> : character.partyId ? <>
			<p>{current ? t("party.assign.current", {party: current.name}) : t("party.assign.currentUnknown")}</p>
			<div className="row">
				{current ? <a className="btn" href={`#/party/${current.id}`} onClick={onClose}>{t("party.assign.open")}</a> : null}
				<button type="button" className="btn btn-danger" disabled={busy}
					onClick={() => run(() => post(`/api/parties/${character.partyId}/leave`, {
						characterId: character.id
					}), t("party.assign.left"))}>{t("party.assign.leave")}</button>
			</div>
		</> : <>
			<h4 className="section-title">{t("party.assign.pick")}</h4>
			{fitting.length ? <form className="row" onSubmit={e => {
				e.preventDefault();
				if (choice) run(() => join({partyId: choice}), t("party.assign.joined"));
			}}>
				<select aria-label={t("party.assign.pick")} value={choice} onChange={e => setChoice(e.target.value)}>
					<option value="">{t("party.assign.choose")}</option>
					{fitting.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
				</select>
				<button className="btn btn-primary" disabled={!choice || busy}>{t("party.assign.add")}</button>
			</form> : <p className="muted small">{t("party.assign.none", {ruleset: character.ruleset})}</p>}
			<h4 className="section-title">{t(STATIC ? "table.assign" : "party.assign.code")}</h4>
			{STATIC && player.isNew ? <PlayerName player={player} /> : null}
			<form className="row" onSubmit={e => {
				e.preventDefault();
				if (STATIC && !player.check()) return;
				if (code.trim()) run(async () => {
					await join({code: code.trim(), ...(STATIC ? {name: player.name} : {})});
					waitingInvite.set("");
				}, t("party.assign.joined"));
			}}>
				<InviteInput value={code} placeholder={inviteLabel(t)} aria-label={inviteLabel(t)} onChange={setCode} />
				<button className="btn" disabled={!code.trim() || busy}>{t("party.join")}</button>
			</form>
		</>}
	</Modal>;
}

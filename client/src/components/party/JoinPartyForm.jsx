// The form that joins a party with an invite.
import {useState} from "react";
import {post} from "../../lib/api.js";
import {STATIC} from "../../lib/edition.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {navigate} from "../../lib/router.js";
import {afterJoin} from "../../lib/character.js";
import {waitingInvite} from "../../lib/table.js";
import {blockedParts} from "@shared/engine/blocked-parts.js";
import {Icon} from "../ui.jsx";
import {InviteInput, inviteLabel} from "./InviteInput.jsx";

/** The characters that are in no party yet, or the way to a new one. */
function CharacterField ({free, join, setJoin}) {
	const t = useT();
	if (!free.length) return <div className="field">
		<p>{t(join.code ? "party.needCharacterInvite" : "party.needCharacter")}</p>
		<a className="btn btn-primary" href="#/new" onClick={() => waitingInvite.set(join.code)}><Icon name="plus" size={16} /> {t("roster.new")}</a>
	</div>;
	return <div className="field">
		<label htmlFor="pj-char">{t("party.selectCharacter")}</label>
		<select id="pj-char" required value={join.characterId} onChange={e => setJoin({...join, characterId: e.target.value})}>
			<option value="">{"—"}</option>
			{free.map(c => <option key={c.id} value={c.id}>{c.name} ({c.ruleset})</option>)}
		</select>
	</div>;
}

/**
 * `join` is {code, characterId}. `onBlocked({party, parts})` is called instead of the way to the party when the party
 * does not allow some parts of the character. `open`: unfolded at first.
 */
export function JoinPartyForm ({join, setJoin, free, player, open, onBlocked}) {
	const t = useT();
	const {idx} = useApp();
	const [error, setError] = useState(null);
	const [joining, setJoining] = useState(false); // the way to the table of the DM can take some seconds
	const submit = async e => {
		e.preventDefault();
		if (joining || (STATIC && !player.check())) return;
		setError(null);
		setJoining(true);
		try {
			const res = await post("/api/parties/join", {...join, ...(STATIC ? {name: player.name} : {})});
			waitingInvite.set("");
			const char = await afterJoin(join.characterId, res.party, idx);
			const parts = char ? blockedParts(char, idx, res.party.sourcePolicy) : [];
			if (parts.length) onBlocked({party: res.party, parts});
			else navigate(`/party/${res.party.id}`);
		} catch (err) {
			setError(err.message);
		} finally {
			setJoining(false);
		}
	};
	return <details className="panel" open={open}><summary className="panel__head"><span className="panel__title">{t("party.join")}</span></summary>
		<form onSubmit={submit}>
			<div className="panel__body">
				<div className="field">
					<label htmlFor="pj-code">{inviteLabel(t)}</label>
					<InviteInput id="pj-code" required value={join.code} onChange={code => setJoin({...join, code})} />
				</div>
				<CharacterField free={free} join={join} setJoin={setJoin} />
				{STATIC ? <p className="small muted">{t("table.address")}</p> : null}
				{error ? <div className="field-error" role="alert">{error}</div> : null}
				{free.length ? <button className="btn btn-primary" disabled={joining}>{t(joining ? "party.joining" : "party.join")}</button> : null}
			</div>
		</form>
	</details>;
}

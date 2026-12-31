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
import {InviteLine} from "./InviteLine.jsx";
import {InviteInput, inviteLabel} from "./InviteInput.jsx";

/** The way to a new character, which joins the party of the invite by itself. */
function NewCharacterLink ({code, primary}) {
	const t = useT();
	return <a className={`btn${primary ? " btn-primary" : ""}`} href="#/new" onClick={() => waitingInvite.set(code)}>
		<Icon name="plus" size={16} /> {t(code ? "invite.newCharacter" : "roster.new")}
	</a>;
}

/** The characters that can join, or the way to a new one. `ruleset`: the rules version of the party, if it is known. */
function CharacterField ({free, ruleset, code, chosen, onChoose}) {
	const t = useT();
	const fitting = fittingOf(free, ruleset);
	const otherRules = fitting.length < free.length ? <p className="small muted">{t("invite.otherRules", {ruleset})}</p> : null;
	if (!fitting.length) return <div className="field">
		<p>{t(code ? "party.needCharacterInvite" : "party.needCharacter")}</p>
		{otherRules}
		<NewCharacterLink code={code} primary />
	</div>;
	return <div className="field">
		<label htmlFor="pj-char">{t("party.selectCharacter")}</label>
		<div className="row wrap">
			<select id="pj-char" className="grow" required value={chosen} onChange={e => onChoose(e.target.value)}>
				<option value="">{"—"}</option>
				{fitting.map(c => <option key={c.id} value={c.id}>{c.name} ({c.ruleset})</option>)}
			</select>
			{code ? <NewCharacterLink code={code} /> : null}
		</div>
		{otherRules}
	</div>;
}

/** The characters of the rules version of the party. */
const fittingOf = (free, ruleset) => (ruleset ? free.filter(c => c.ruleset === ruleset) : free);

/** The character that joins: the one that the player selected, or the only one that can. */
function chosenOf (fitting, selected) {
	if (fitting.some(c => c.id === selected)) return selected;
	return fitting.length === 1 ? fitting[0].id : "";
}

/**
 * `join` is {code, characterId}, and `invited` the party of the code, if it is known. `free` has the characters in no party.
 * `onBlocked({party, parts, characterId})` is called instead of the way to the party when the party does not allow some
 * parts of the character. `open`: unfolded at first.
 */
export function JoinPartyForm ({join, setJoin, invited, free, player, open, onBlocked}) {
	const t = useT();
	const {idx} = useApp();
	const [error, setError] = useState(null);
	const [joining, setJoining] = useState(false); // the way to the table of the DM can take some seconds
	const fitting = fittingOf(free, invited?.ruleset);
	const characterId = chosenOf(fitting, join.characterId);
	const submit = async e => {
		e.preventDefault();
		if (joining || (STATIC && !player.check())) return;
		setError(null);
		setJoining(true);
		try {
			const res = await post("/api/parties/join", {code: join.code, characterId, ...(STATIC ? {name: player.name} : {})});
			waitingInvite.set("");
			const char = await afterJoin(characterId, res.party, idx);
			const parts = char ? blockedParts(char, idx, res.party.sourcePolicy) : [];
			if (parts.length) onBlocked({party: res.party, parts, characterId});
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
				{invited && !STATIC ? <InviteLine party={invited} /> : null}
				<CharacterField free={free} ruleset={invited?.ruleset} code={join.code} chosen={characterId}
					onChoose={id => setJoin({...join, characterId: id})} />
				{STATIC ? <p className="small muted">{t("table.address")}</p> : null}
				{error ? <div className="field-error" role="alert">{error}</div> : null}
				{fitting.length ? <button className="btn btn-primary" disabled={joining}>{t(joining ? "party.joining" : "party.join")}</button> : null}
			</div>
		</form>
	</details>;
}

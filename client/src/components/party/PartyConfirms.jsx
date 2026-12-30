// The questions before an action of the party page: a new invite code, to leave the party and to remove a member.
import {post} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {navigateFrom} from "../../lib/router.js";
import {Confirm} from "../ui.jsx";

/** `kick` is the member to remove, or null. `done` closes all three questions. */
export function PartyConfirms ({party, renewing, leaving, kick, done, setParty, load}) {
	const t = useT();
	const {toast} = useApp();
	const {id} = party;
	const newCode = async () => {
		done.renewing();
		try {
			const r = await post(`/api/parties/${id}/invite`);
			setParty(p => ({...p, inviteCode: r.inviteCode}));
			toast(t("party.codeChanged"), "success");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	const leave = async () => {
		done.leaving();
		const from = window.location.hash;
		try {
			for (const cid of party.myCharacters) await post(`/api/parties/${id}/leave`, {characterId: cid});
			navigateFrom(from, "/parties");
		} catch (e) {
			toast(e.message, "error");
			load(); // some of the characters can be out already
		}
	};
	const remove = async () => {
		const m = kick;
		done.kick();
		await post(`/api/parties/${id}/leave`, {characterId: m.characterId}).catch(e => toast(e.message, "error"));
		load();
	};
	return <>
		{renewing ? <Confirm action={t("party.newCode")} message={t("party.newCodeConfirm")} onNo={done.renewing} onYes={newCode} /> : null}
		{leaving ? <Confirm action={t("party.leave")} message={t("party.leaveConfirm", {party: party.name})} onNo={done.leaving} onYes={leave} /> : null}
		{kick ? <Confirm action={t("party.remove")} message={`${t("party.remove")}: ${kick.name}?`} onNo={done.kick} onYes={remove} /> : null}
	</>;
}

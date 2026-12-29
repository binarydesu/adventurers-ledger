// The dialog after a join: the party does not allow some parts of the character. The player stays or leaves again.
import {post} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {navigate} from "../../lib/router.js";
import {blockedText} from "../sources/BlockedParts.jsx";
import {Modal} from "../ui.jsx";

export function BlockedJoinDialog ({joined, characterId, onLeft}) {
	const t = useT();
	const {idx, toast} = useApp();
	const stay = () => navigate(`/party/${joined.party.id}`);
	const leave = async () => {
		await post(`/api/parties/${joined.party.id}/leave`, {characterId}).catch(e => toast(e.message, "error"));
		onLeft();
	};
	return <Modal title={t("blocked.title", {party: joined.party.name})} onClose={stay} footer={<>
		<button type="button" className="btn" onClick={leave}>{t("blocked.leave")}</button>
		<button type="button" className="btn btn-primary" onClick={stay}>{t("blocked.stay")}</button>
	</>}>
		<p>{blockedText(t, joined.parts, idx)}</p>
		<p>{t("blocked.hint")}</p>
	</Modal>;
}

// The picture of an NPC: the one of a monster of the data. There is no upload and no field for an address.
import {get} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";
import {MonsterBrowser} from "../sheet/Companions.jsx";
import {BrowserFavorites} from "../sheet/FavoritesPanel.jsx";
import {Token} from "../Token.jsx";
import {tellsName} from "@shared/npc/npc-names.js";
import {IMAGE_PATH_RE} from "@shared/util.js";

/** The path of the picture of this monster, or null when it has none that an NPC can store. */
export async function monsterPicture (k) {
	const [monster] = (await get(`/api/data/monsters?k=${encodeURIComponent(k)}`)).results;
	return IMAGE_PATH_RE.test(monster?.token) ? monster.token : null;
}

/** The field of the form. `form` is the form of the NPC, and `error` the message at this field. */
export function NpcPicture ({form, error, onPick, onRemove}) {
	const t = useT();
	const {token, playersName} = form;
	const [name, shown] = [form.name.trim(), playersName.trim()];
	const hint = !token || !shown ? null : name && tellsName(token, name, shown) ? "npc.pictureTells" : "npc.pictureHint";
	return <div className="field npc-wide" role="group" aria-label={t("npc.picture")}>
		<span className="npc-label">{t("npc.picture")}</span>
		<div className="row npc-picture">
			<span className="token-place"><Token path={token} /></span>
			<button type="button" className="btn btn-sm" data-field="token" aria-haspopup="dialog" onClick={onPick}>{t("npc.pickPicture")}</button>
			{token ? <button type="button" className="btn btn-sm" onClick={onRemove}>{t("npc.removePicture")}</button> : null}
		</div>
		{hint ? <span className="hint">{t(hint)}</span> : null}
		{error}
	</div>;
}

/** The monster browser for the choice of a picture. */
export function PicturePicker ({onChoose, onClose}) {
	const t = useT();
	const {toast} = useApp();
	const choose = async ({k, name}) => {
		try {
			const token = await monsterPicture(k);
			if (token) onChoose(token);
			else toast(t("npc.noPicture", {name}), "error");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	return <Modal title={t("npc.pictureTitle")} onClose={onClose} variant="picker">
		<BrowserFavorites storeKey="ledger.monsterFavorites">
			<MonsterBrowser favorites="monster" forDm action={{label: () => t("npc.usePicture"), onClick: r => choose(r.entry)}} />
		</BrowserFavorites>
	</Modal>;
}

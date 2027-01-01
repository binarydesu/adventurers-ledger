// The window for the picture of a character in a 5etools site: upload an own picture or remove it. Without one, it
// shows what the character has instead, which is the initials or a drawing from another edition.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";
import {CharacterPicture} from "./Portrait.jsx";
import {UploadEditor} from "./UploadEditor.jsx";

/** The changed fields. An own picture counts at once. Without one, a drawing that the player chose counts again. */
function changes (char, portrait) {
	const chosen = char.picture === "portrait" ? null : char.picture ?? null;
	const next = {portrait, picture: portrait ? "portrait" : chosen};
	return Object.fromEntries(Object.entries(next).filter(([field, value]) => value !== (char[field] ?? null)));
}

export function OwnPictureDialog ({id, char, classes, species, onChange, onClose}) {
	const t = useT();
	const [portrait, setPortrait] = useState(char.portrait || null);
	const save = () => {
		onChange(changes(char, portrait));
		onClose();
	};
	const without = <>
		<CharacterPicture id={id} char={{...char, portrait: null}} name={char.name} classes={classes} species={species} size={160} />
		<p className="muted">{t("picture.uploadHint")}</p>
	</>;
	return <Modal title={t("picture.title")} onClose={onClose} footer={<>
		<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
		<button type="button" className="btn btn-primary" onClick={save}>{t("picture.save")}</button>
	</>}>
		<UploadEditor portrait={portrait} onChange={setPortrait} empty={without} />
	</Modal>;
}

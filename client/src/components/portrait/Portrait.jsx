// The picture of a character: a drawn character, a crest, an uploaded picture or the initials. With `onChange` it is a
// button that opens a window to change it. In a 5etools site, the window has no editors: a character has an own picture
// or its initials, and a drawing that the player made in another edition stays until an own picture covers it.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {IN_SITE} from "../../lib/edition.js";
import {lazyComponent, part} from "../../lib/parts.jsx";
import {AvatarPicture} from "./Avatar.jsx";
import {CrestPicture} from "./Crest.jsx";
import {InitialsPicture} from "./Initials.jsx";
import {crestFor} from "@shared/crest.js";
import {avatarFor, pictureKind} from "@shared/avatar.js";

const PictureDialog = IN_SITE
	? lazyComponent(part(() => import("./OwnPictureDialog.jsx")), "OwnPictureDialog", {dialog: true})
	: lazyComponent(part(() => import("./PictureDialog.jsx")), "PictureDialog", {dialog: true});
const AUTOMATIC = IN_SITE ? "initials" : "avatar";

/** `char` has the fields picture, portrait, crest and avatar, as a character document or a row of a list has them. */
export function CharacterPicture ({id, char, src, name, classes, species, size}) {
	const [failed, setFailed] = useState(false);
	const kind = pictureKind({...char, portrait: Boolean(src) && !failed}, {automatic: AUTOMATIC});
	const style = size ? {width: size, height: size} : undefined;
	if (kind === "portrait") return <img className="card__portrait" src={src} alt="" style={style} onError={() => setFailed(true)} />;
	if (kind === "crest") return <CrestPicture parts={crestFor({id, name, classes, species, crest: char.crest})} size={size} className="card__portrait" />;
	if (kind === "initials") return <InitialsPicture id={id} name={name} size={size} className="card__portrait" />;
	return <AvatarPicture parts={avatarFor({id, name, classes, species, avatar: char.avatar})} size={size} className="card__portrait" />;
}

/** `char` is the character document. `onChange` gets the changed fields. */
export function PortraitPicker ({id, char, classes, species, size = 84, onChange}) {
	const t = useT();
	const [open, setOpen] = useState(false);
	const face = <CharacterPicture key={char.portrait ? "own" : "drawn"} id={id} char={char} src={char.portrait} name={char.name} classes={classes}
		species={species} size={size} />;
	if (!onChange) return face;
	return <div className="portrait-picker" style={{width: size}}>
		<button type="button" className="portrait-picker__btn" aria-haspopup="dialog" onClick={() => setOpen(true)} title={t("details.portraitEdit")}
			aria-label={t("details.portraitEdit")}>
			{face}
			<span className="portrait-picker__hint">{t("details.portraitChange")}</span>
		</button>
		{open ? <PictureDialog id={id} char={char} classes={classes} species={species} onChange={onChange} onClose={() => setOpen(false)} /> : null}
	</div>;
}

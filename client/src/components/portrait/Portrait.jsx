// The picture of a character: a drawn character, a crest or an uploaded picture. With `onChange` it is a button that
// opens a window to choose and design it.
import {useDeferredValue, useRef, useState} from "react";
import {useT} from "../../i18n/index.js";
import {DieIcon, Icon, Modal} from "../ui.jsx";
import {AvatarPart, AvatarPicture} from "./Avatar.jsx";
import {CrestPicture, TINCTURES} from "./Crest.jsx";
import {AVATAR_PALETTE} from "../../lib/avatar-art.js";
import {CREST_PARTS, PART_NAMES, crestFor, shuffleCrest} from "@shared/crest.js";
import {AVATAR_COLORS, AVATAR_GROUPS, AVATAR_PARTS, PICTURES, avatarFor, hiddenParts, pictureKind, shuffleAvatar} from "@shared/avatar.js";

const CREST_COLORS = new Set(["figureColor", "color1", "color2", "trim"]);
const IDEAS = 6;
const randomSeed = () => `${Math.random()}${Math.random()}`;

/** `char` has the fields picture, portrait, crest and avatar, as a character document or a row of a list has them. */
export function CharacterPicture ({id, char, src, name, classes, species, size}) {
	const [failed, setFailed] = useState(false);
	const kind = pictureKind({...char, portrait: Boolean(src) && !failed});
	const style = size ? {width: size, height: size} : undefined;
	if (kind === "portrait") return <img className="card__portrait" src={src} alt="" style={style} onError={() => setFailed(true)} />;
	if (kind === "crest") return <CrestPicture parts={crestFor({id, name, classes, species, crest: char.crest})} size={size} className="card__portrait" />;
	return <AvatarPicture parts={avatarFor({id, name, classes, species, avatar: char.avatar})} size={size} className="card__portrait" />;
}

/** `char` is the character document. `onChange` gets the changed fields. */
export function PortraitPicker ({id, char, classes, species, size = 84, onChange}) {
	const t = useT();
	const [open, setOpen] = useState(false);
	const face = <CharacterPicture key={char.portrait ? "own" : "drawn"} id={id} char={char} src={char.portrait} name={char.name} classes={classes} species={species} size={size} />;
	if (!onChange) return face;
	return <div className="portrait-picker" style={{width: size}}>
		<button type="button" className="portrait-picker__btn" aria-haspopup="dialog" onClick={() => setOpen(true)} title={t("details.portraitEdit")} aria-label={t("details.portraitEdit")}>
			{face}
			<span className="portrait-picker__hint">{t("details.portraitChange")}</span>
		</button>
		{open ? <PictureDialog id={id} char={char} classes={classes} species={species} onChange={onChange} onClose={() => setOpen(false)} /> : null}
	</div>;
}

/**
 * The state of one editor. `chosen` is null for the automatic picture. It follows the class and the species, so the
 * character does not store it. A part that the player chose stays when the dice change the rest.
 */
function useParts (start, make, shuffle) {
	const [chosen, setChosen] = useState(start || null);
	const [locked, setLocked] = useState(() => new Set());
	const [ideas, setIdeas] = useState([]);
	const parts = make(chosen);
	const roll = () => shuffle(parts, locked, randomSeed());
	const {letter: _letter, ...plain} = parts;
	return {
		chosen, parts, locked, ideas, setChosen,
		change: (part, value) => {
			setChosen({...plain, [part]: value});
			setLocked(old => new Set([...old, part]));
		},
		toggleLock: part => setLocked(old => {
			const next = new Set(old);
			if (!next.delete(part)) next.add(part);
			return next;
		}),
		rollAll: () => {
			setChosen(roll());
			setIdeas(Array.from({length: IDEAS}, roll));
		},
		reset: () => {
			setChosen(null);
			setLocked(new Set());
		},
	};
}

function PictureDialog ({id, char, classes, species, onChange, onClose}) {
	const t = useT();
	const [kind, setKind] = useState(() => pictureKind(char));
	const [portrait, setPortrait] = useState(char.portrait || null);
	const who = {id, name: char.name, classes, species};
	const avatar = useParts(char.avatar, chosen => avatarFor({...who, avatar: chosen}), (parts, locked, seed) => shuffleAvatar(parts, locked, {seed, classes, species}));
	const crest = useParts(char.crest, chosen => crestFor({...who, crest: chosen}), (parts, locked, seed) => shuffleCrest(parts, locked, {seed, classes, species}));
	const save = () => {
		const next = {picture: kind, avatar: avatar.chosen, crest: crest.chosen, portrait};
		onChange(Object.fromEntries(Object.entries(next).filter(([field, value]) => value !== (char[field] ?? null))));
		onClose();
	};
	return <Modal title={t("picture.title")} wide onClose={onClose} footer={<>
		<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
		<button type="button" className="btn btn-primary" disabled={kind === "portrait" && !portrait} onClick={save}>{t("picture.save")}</button>
	</>}>
		<div className="picture-kinds" role="group" aria-label={t("picture.kinds")}>
			{PICTURES.map(k => <button key={k} type="button" className={`btn${kind === k ? " active" : ""}`} aria-pressed={kind === k} onClick={() => setKind(k)}>{t(`picture.kind.${k}`)}</button>)}
		</div>
		{kind === "avatar" ? <AvatarEditor edit={avatar} /> : kind === "crest" ? <CrestEditor edit={crest} /> : <UploadEditor portrait={portrait} onChange={setPortrait} />}
	</Modal>;
}

/** The large picture with the dice and the ideas. */
function EditorView ({edit, big, small, rollLabel}) {
	const t = useT();
	return <div className="crest-edit__view">
		{big}
		<div className="crest-edit__tools">
			<button type="button" className="btn btn-primary crest-edit__roll" onClick={edit.rollAll}><DieIcon /> {rollLabel}</button>
			{edit.chosen ? <button type="button" className="btn btn-sm" onClick={edit.reset}>{t("picture.automatic")}</button> : null}
		</div>
		{edit.ideas.length ? <div className="crest-edit__ideas" role="group" aria-label={t("crest.ideas")}>
			{edit.ideas.map((idea, i) => <button key={i} type="button" className="plain-btn" aria-label={t("crest.idea", {n: i + 1})} onClick={() => edit.setChosen(idea)}>{small(idea)}</button>)}
		</div> : <p className="small muted crest-edit__help">{t("crest.help")}</p>}
	</div>;
}

function LockButton ({edit, part, name}) {
	const t = useT();
	const on = edit.locked.has(part);
	return <button type="button" className={`btn btn-sm crest-part__lock${on ? " active" : ""}`} aria-pressed={on} aria-label={t("crest.keep", {part: name})} title={t("crest.keep", {part: name})} onClick={() => edit.toggleLock(part)}><Icon name={on ? "lock" : "unlock"} size={15} /></button>;
}

function Swatches ({edit, part, name, colors, labelOf}) {
	return <span className="crest-part__colors" role="group" aria-label={name}>
		{Object.entries(colors).map(([v, color]) => <button key={v} type="button" className="crest-swatch" style={{background: color}} aria-pressed={edit.parts[part] === v} aria-label={labelOf(v)} title={labelOf(v)} onClick={() => edit.change(part, v)} />)}
	</span>;
}

/** Each button shows only the part that it changes, with its name. The large picture shows the whole character. */
function AvatarEditor ({edit}) {
	const t = useT();
	const [group, setGroup] = useState("head");
	// The small pictures follow a moment later, so a click on a slow phone shows the large picture first.
	const shown = useDeferredValue(edit.parts);
	const hidden = hiddenParts(edit.parts);
	return <div className="crest-edit avatar-edit">
		<EditorView edit={edit} rollLabel={t("avatar.shuffle")} big={<AvatarPicture parts={edit.parts} className="crest-edit__big" label={t("avatar.label")} />} small={idea => <AvatarPicture parts={idea} />} />
		<div className="crest-edit__parts">
			<div className="avatar-groups" role="group" aria-label={t("avatar.groups")}>
				{Object.keys(AVATAR_GROUPS).map(g => <button key={g} type="button" className={`btn btn-sm${g === group ? " active" : ""}`} aria-pressed={g === group} onClick={() => setGroup(g)}>{t(`avatar.group.${g}`)}</button>)}
			</div>
			{AVATAR_GROUPS[group].filter(part => !hidden.has(part)).map(part => {
				const name = t(`avatar.part.${part}`);
				const isColor = AVATAR_COLORS.has(part);
				return <div key={part} className="avatar-part" data-part={part}>
					<div className="avatar-part__head"><span className="crest-part__name">{name}</span><LockButton edit={edit} part={part} name={name} /></div>
					{isColor ? <Swatches edit={edit} part={part} name={name} colors={AVATAR_PALETTE[part]} labelOf={v => t(`avatar.color.${v}`)} />
						: <div className={`avatar-tiles avatar-tiles--${part}`} role="group" aria-label={name}>{AVATAR_PARTS[part].map(v => <button key={v} type="button" className="avatar-tile" aria-pressed={edit.parts[part] === v} onClick={() => edit.change(part, v)}><AvatarPart parts={{...shown, [part]: v}} part={part} /><span className="avatar-tile__name">{t(`avatar.${part}.${v}`)}</span></button>)}</div>}
				</div>;
			})}
		</div>
	</div>;
}

function CrestEditor ({edit}) {
	const t = useT();
	const {parts} = edit;
	const value = (part, v) => t(CREST_COLORS.has(part) ? `crest.color.${v}` : `crest.${part}.${v}`);
	const step = (part, by) => {
		const list = CREST_PARTS[part];
		edit.change(part, list[(list.indexOf(parts[part]) + by + list.length) % list.length]);
	};
	return <div className="crest-edit">
		<EditorView edit={edit} rollLabel={t("crest.shuffle")} big={<CrestPicture parts={parts} className="crest-edit__big" label={t("crest.label", {field: value("field", parts.field), figure: value("figure", parts.figure)})} />} small={idea => <CrestPicture parts={{...idea, letter: parts.letter}} />} />
		<div className="crest-edit__parts">
			{PART_NAMES.map(part => {
				const name = t(`crest.part.${part}`);
				return <div key={part} className="crest-part" data-part={part}>
					<span className="crest-part__name">{name}</span>
					{CREST_COLORS.has(part) ? <Swatches edit={edit} part={part} name={name} colors={Object.fromEntries(CREST_PARTS[part].map(v => [v, TINCTURES[v]]))} labelOf={v => value(part, v)} />
						: <span className="crest-part__steps">
							<button type="button" className="btn btn-sm" aria-label={t("crest.previous", {part: name})} onClick={() => step(part, -1)}>{"‹"}</button>
							<select value={parts[part]} aria-label={name} onChange={e => edit.change(part, e.target.value)}>{CREST_PARTS[part].map(v => <option key={v} value={v}>{value(part, v)}</option>)}</select>
							<button type="button" className="btn btn-sm" aria-label={t("crest.next", {part: name})} onClick={() => step(part, 1)}>{"›"}</button>
						</span>}
					<LockButton edit={edit} part={part} name={name} />
				</div>;
			})}
		</div>
	</div>;
}

function UploadEditor ({portrait, onChange}) {
	const t = useT();
	const input = useRef(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const upload = async e => {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file) return;
		setBusy(true);
		setError(null);
		try {
			const {resizeImage} = await import("../../lib/image.js");
			onChange(await resizeImage(file));
		} catch (err) {
			setError(err?.message === "too large" ? t("details.portraitTooLarge") : t("details.portraitInvalid"));
		}
		setBusy(false);
	};
	return <div className="picture-upload">
		{portrait ? <img className="picture-upload__view" src={portrait} alt={t("picture.kind.portrait")} /> : <p className="muted">{t("picture.uploadHint")}</p>}
		<div className="row">
			<button type="button" className={`btn${portrait ? "" : " btn-primary"}`} disabled={busy} onClick={() => input.current?.click()}><Icon name="upload" size={16} /> {busy ? "…" : t(portrait ? "details.portraitReplace" : "details.portraitUpload")}</button>
			{portrait ? <button type="button" className="btn" onClick={() => onChange(null)}>{t("details.portraitRemove")}</button> : null}
		</div>
		<input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={upload} />
		{error ? <div className="small text-danger" role="alert">{error}</div> : null}
	</div>;
}

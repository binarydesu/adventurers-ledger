// The picture of a character: an uploaded portrait, or the crest. With `onChange` it is a button that opens a window
// to upload a picture or to design the crest.
import {useRef, useState} from "react";
import {useT} from "../i18n/index.js";
import {DieIcon, Icon, Modal} from "./ui.jsx";
import {Crest, CrestPicture, TINCTURES} from "./Crest.jsx";
import {CREST_PARTS, PART_NAMES, crestFor, shuffleCrest} from "@shared/crest.js";

const COLOR_PARTS = new Set(["figureColor", "color1", "color2", "trim"]);
const IDEAS = 6;
const randomSeed = () => `${Math.random()}${Math.random()}`;

/** `char` is the character document. `onChange` gets the changed fields: {portrait} or {crest}. */
export function PortraitPicker ({id, char, classes, species, size = 84, onChange}) {
	const t = useT();
	const [open, setOpen] = useState(false);
	const src = char.portrait || null;
	const face = src ? <img className="card__portrait" src={src} alt="" style={{width: size, height: size}} /> : <Crest id={id} name={char.name} classes={classes} species={species} crest={char.crest} size={size} />;
	if (!onChange) return face;
	return <div className="portrait-picker" style={{width: size}}>
		<button type="button" className="portrait-picker__btn" aria-haspopup="dialog" onClick={() => setOpen(true)} title={t("details.portraitEdit")} aria-label={t("details.portraitEdit")}>
			{face}
			<span className="portrait-picker__hint">{t("details.portraitChange")}</span>
		</button>
		{open ? <PictureDialog id={id} char={char} classes={classes} species={species} onChange={onChange} onClose={() => setOpen(false)} /> : null}
	</div>;
}

function PictureDialog ({id, char, classes, species, onChange, onClose}) {
	const t = useT();
	const input = useRef(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	// null is the automatic crest. It follows the class and the species, so it is not stored.
	const [crest, setCrest] = useState(char.crest || null);
	const [locked, setLocked] = useState(() => new Set());
	const [ideas, setIdeas] = useState([]);
	const parts = crestFor({id, name: char.name, classes, species, crest});
	const {letter, ...plain} = parts;

	const roll = () => shuffleCrest(parts, locked, {seed: randomSeed(), classes, species});
	const change = (part, value) => {
		setCrest({...plain, [part]: value});
		// A part that the player chose stays when the dice change the rest.
		setLocked(old => new Set([...old, part]));
	};
	const step = (part, by) => {
		const list = CREST_PARTS[part];
		change(part, list[(list.indexOf(parts[part]) + by + list.length) % list.length]);
	};
	const toggleLock = part => setLocked(old => {
		const next = new Set(old);
		if (!next.delete(part)) next.add(part);
		return next;
	});
	const upload = async e => {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file) return;
		setBusy(true);
		setError(null);
		try {
			const {resizeImage} = await import("../lib/image.js");
			onChange({portrait: await resizeImage(file)});
			onClose();
		} catch (err) {
			setError(err?.message === "too large" ? t("details.portraitTooLarge") : t("details.portraitInvalid"));
			setBusy(false);
		}
	};
	const value = (part, v) => t(COLOR_PARTS.has(part) ? `crest.color.${v}` : `crest.${part}.${v}`);
	const save = () => {
		onChange({crest});
		onClose();
	};

	return <Modal title={t("crest.title")} wide onClose={onClose} footer={<>
		<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
		{char.portrait ? null : <button type="button" className="btn btn-primary" onClick={save}>{t("crest.save")}</button>}
	</>}>
		<div className="crest-upload">
			{char.portrait ? <img className="card__portrait" src={char.portrait} alt="" /> : null}
			<button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}><Icon name="upload" size={16} /> {busy ? "…" : t(char.portrait ? "details.portraitReplace" : "details.portraitUpload")}</button>
			{char.portrait ? <button type="button" className="btn" onClick={() => onChange({portrait: null})}>{t("details.portraitRemove")}</button> : null}
			<span className="small muted">{t(char.portrait ? "crest.removeFirst" : "crest.uploadHint")}</span>
			<input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={upload} />
			{error ? <div className="small text-danger" role="alert">{error}</div> : null}
		</div>
		{char.portrait ? null : <div className="crest-edit">
			<div className="crest-edit__view">
				<CrestPicture parts={parts} className="crest-edit__big" label={t("crest.label", {field: value("field", parts.field), figure: value("figure", parts.figure)})} />
				<button type="button" className="btn btn-primary crest-edit__roll" onClick={() => {
					setCrest(roll());
					setIdeas(Array.from({length: IDEAS}, roll));
				}}><DieIcon /> {t("crest.shuffle")}</button>
				{ideas.length ? <div className="crest-edit__ideas" role="group" aria-label={t("crest.ideas")}>
					{ideas.map((idea, i) => <button key={i} type="button" className="plain-btn" aria-label={t("crest.idea", {n: i + 1})} onClick={() => setCrest(idea)}><CrestPicture parts={{...idea, letter}} /></button>)}
				</div> : <p className="small muted">{t("crest.help")}</p>}
				{crest ? <button type="button" className="btn btn-sm" onClick={() => {
					setCrest(null);
					setLocked(new Set());
				}}>{t("crest.automatic")}</button> : null}
			</div>
			<div className="crest-edit__parts">
				{PART_NAMES.map(part => {
					const name = t(`crest.part.${part}`);
					const on = locked.has(part);
					return <div key={part} className="crest-part" data-part={part}>
						<span className="crest-part__name">{name}</span>
						{COLOR_PARTS.has(part) ? <span className="crest-part__colors" role="group" aria-label={name}>
							{CREST_PARTS[part].map(v => <button key={v} type="button" className="crest-swatch" style={{background: TINCTURES[v]}} aria-pressed={parts[part] === v} aria-label={value(part, v)} title={value(part, v)} onClick={() => change(part, v)} />)}
						</span> : <span className="crest-part__steps">
							<button type="button" className="btn btn-sm" aria-label={t("crest.previous", {part: name})} onClick={() => step(part, -1)}>{"‹"}</button>
							<select value={parts[part]} aria-label={name} onChange={e => change(part, e.target.value)}>{CREST_PARTS[part].map(v => <option key={v} value={v}>{value(part, v)}</option>)}</select>
							<button type="button" className="btn btn-sm" aria-label={t("crest.next", {part: name})} onClick={() => step(part, 1)}>{"›"}</button>
						</span>}
						<button type="button" className={`btn btn-sm crest-part__lock${on ? " active" : ""}`} aria-pressed={on} aria-label={t("crest.keep", {part: name})} title={t("crest.keep", {part: name})} onClick={() => toggleLock(part)}><Icon name={on ? "lock" : "unlock"} size={15} /></button>
					</div>;
				})}
			</div>
		</div>}
	</Modal>;
}

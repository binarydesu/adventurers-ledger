import {otherWindowOpen} from "@edition";
import {Fragment, useRef, useEffect, useLayoutEffect, useState} from "react";
import {fmtMod} from "@shared/util.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {sourceClass, sourceStyle, sourceText} from "../lib/source-text.js";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

/** Round markers. `variant` "orb" (spell slots) and "gem" (class resources) draw a full marker for an unused one and an empty ring for a used one. */
export function Pips ({max, used, onSet, label, variant = ""}) {
	return <span className="pips" role="group" aria-label={label}>{Array.from({length: Math.min(max, 40)}, (_, i) => <button key={i} type="button"
		className={`pip${variant ? ` pip--${variant}` : ""}${i < used ? " used" : ""}`} aria-pressed={i < used} aria-label={`${label} ${i + 1}`}
		onClick={() => onSet(i < used ? i : i + 1)} />)}</span>;
}

/** `named`: the title is a name of the game, such as a spell. It has the letters of the names on 5etools. */
export function Modal ({title, named, onClose, children, footer, wide, variant}) {
	const t = useT();
	const ref = useRef(null);
	const closeRef = useRef(onClose);
	closeRef.current = onClose;
	// Focus moves into the dialog, Tab stays inside it, and the focus returns when it closes. A layout effect is
	// there before the dialog is on the screen, so a fast Escape is not lost.
	useLayoutEffect(() => {
		const before = document.activeElement;
		const box = ref.current;
		box?.querySelector(".modal__close")?.focus();
		const onKey = e => {
			// Dialogs can stack (a full entry or the filter window over a dialog). Only the one on top listens.
			if (otherWindowOpen()) return;
			const open = document.querySelectorAll(".modal");
			if (open[open.length - 1] !== box) return;
			if (e.key === "Escape") return closeRef.current?.();
			if (e.key !== "Tab" || !box) return;
			const items = [...box.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null);
			if (!items.length) return;
			const first = items[0];
			const last = items[items.length - 1];
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			} else if (!box.contains(document.activeElement)) {
				e.preventDefault();
				first.focus();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("keydown", onKey);
			if (before && typeof before.focus === "function" && document.contains(before)) before.focus();
		};
	}, []);
	return <div className={`modal-back${variant ? ` modal-back--${variant}` : ""}`} onMouseDown={e => e.target === e.currentTarget && onClose?.()}>
		<div className={`modal${variant ? ` modal--${variant}` : ""}`} role="dialog" aria-modal="true"
			aria-label={typeof title === "string" ? title : undefined} ref={ref} style={wide ? {width: "min(1100px, 100%)"} : undefined}>
			<div className="modal__head">
				<h3 className={named ? "modal__name" : undefined}>{title}</h3>
				<button className="plain-btn modal__close" aria-label={t("common.close")} onClick={onClose}>{"✕"}</button>
			</div>
			<div className="modal__body">{children}</div>
			{footer ? <div className="modal__foot">{footer}</div> : null}
		</div>
	</div>;
}

const HINT_EDGE = 8; // px. The space between a hint and the border of the window.

/** Puts the hint below its anchor, or above it when there is no room, and keeps it inside the window. */
function placeHint (anchor, bubble) {
	const at = anchor.getBoundingClientRect();
	const width = document.documentElement.clientWidth;
	const left = Math.min(at.left + at.width / 2 - bubble.offsetWidth / 2, width - bubble.offsetWidth - HINT_EDGE);
	const fitsBelow = at.bottom + bubble.offsetHeight + HINT_EDGE <= window.innerHeight;
	bubble.style.left = `${Math.max(HINT_EDGE, left)}px`;
	bubble.style.top = `${fitsBelow ? at.bottom : at.top - bubble.offsetHeight}px`;
}

/**
 * A short text that shows at once under the mouse or with the keyboard focus, where a `title` makes the user wait. A
 * touch screen shows none, as with a `title`. The child keeps the text in its accessible name, so that a screen reader
 * does not depend on the hint. Escape, a click and leaving close it.
 */
export function Hint ({text, children}) {
	const [open, setOpen] = useState(false);
	const anchor = useRef(null);
	const bubble = useRef(null);
	useLayoutEffect(() => {
		if (!open) return undefined;
		const place = () => placeHint(anchor.current, bubble.current);
		const onKey = e => e.key === "Escape" && setOpen(false);
		place();
		window.addEventListener("scroll", place, true);
		window.addEventListener("resize", place);
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("scroll", place, true);
			window.removeEventListener("resize", place);
			window.removeEventListener("keydown", onKey);
		};
	}, [open, text]);
	return <span ref={anchor} className="hint" onPointerEnter={e => e.pointerType !== "touch" && setOpen(true)} onPointerLeave={() => setOpen(false)}
		onFocus={e => e.target.matches(":focus-visible") && setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen(false)}>
		{children}
		{open ? <span ref={bubble} className="hint__bubble" role="tooltip">{text}</span> : null}
	</span>;
}

const BANNER_WAIT = 5000; // ms. How long a banner waits when the pointer or the focus is on it.

/**
 * A message above the page that the user can close. With `hideAfter` (ms), it goes by itself, counted from `since` (ms, else
 * from now). It stays while the pointer or the focus is on it, so that no button goes away below a click. Use it for what
 * happened or what somebody asks. A message about a state that goes on, such as "offline", stays without a button.
 */
export function Banner ({kind = "info", onClose, hideAfter = null, since = null, testId, role = "status", children}) {
	const t = useT();
	const box = useRef(null);
	const close = useRef(onClose);
	close.current = onClose;
	const over = hideAfter !== null && since !== null && Date.now() - since >= hideAfter;
	const [late] = useState(over);
	useEffect(() => {
		if (hideAfter === null) return undefined;
		let timer = 0;
		const check = () => {
			if (box.current?.matches(":hover, :focus-within")) timer = setTimeout(check, BANNER_WAIT);
			else close.current();
		};
		timer = setTimeout(check, Math.max(0, (since ?? Date.now()) + hideAfter - Date.now()));
		return () => clearTimeout(timer);
	}, [hideAfter, since]);
	// It was too old already when the page opened.
	if (late && over) return null;
	return <div ref={box} className={`alert alert-${kind} banner no-print`} role={role} data-testid={testId}>
		<div className="banner__body">{children}</div>
		<button type="button" className="plain-btn banner__close" aria-label={t("common.dismiss")} title={t("common.dismiss")} onClick={onClose}>{"✕"}</button>
	</div>;
}

export function Toasts () {
	const {toasts} = useApp();
	return <div className="toasts" aria-live="polite">{toasts.map(t => <div key={t.id} className={`toast toast--${t.kind}`}>{t.message}</div>)}</div>;
}

/** A bonus such as +3. With proficiency dice it is a text such as "+3+1d4", which can break before a die in a narrow cell. */
export function Bonus ({value}) {
	if (typeof value !== "string") return fmtMod(value);
	return <span className="bonus-dice">{fmtMod(value).split(/(?=[+−]\d*d)/).map((part, i) => <Fragment key={i}>{i ? <wbr /> : null}{part}</Fragment>)}</span>;
}

export function Spinner ({label}) {
	return <span className="muted"><span className="spinner" /> {label}</span>;
}

export function SourceBadge ({source}) {
	const {idx} = useApp();
	if (!source) return null; // an own item
	const s = idx?.sourceById.get(String(source || "").toLowerCase());
	return <span className={`src-badge ${sourceClass(s)}`} style={sourceStyle(s)} title={s?.name || source}>{sourceText(idx, source)}</span>;
}

export function Portrait ({src, name, size}) {
	const style = size ? {width: size, height: size} : undefined;
	if (src) return <img className="card__portrait" src={src} alt="" style={style} />;
	return <div className="card__portrait" style={style} aria-hidden="true">{String(name || "?").trim().charAt(0).toUpperCase() || "?"}</div>;
}

/** A six-sided die with five pips, drawn so that it cannot be mistaken for a close button. */
export function DieIcon ({size = 16}) {
	return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false" className="die-icon">
		<rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
		{[[5, 5], [11, 5], [8, 8], [5, 11], [11, 11]].map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.3" fill="currentColor" />)}
	</svg>;
}

export function DiceButton ({onClick, title, label}) {
	const t = useT();
	return <button type="button" className="btn btn-sm btn-dice" title={title || t("common.rerollTitle")} onClick={onClick}>
		<DieIcon /> {label || t("common.random")}
	</button>;
}

/** The server builds the rules data again after a change. The page takes the new data by itself. */
export function DataBuilding () {
	const t = useT();
	const {building} = useApp();
	return <div role="status">{building ? <p className="alert alert-info" data-testid="data-building">{t("data.building")}</p> : null}</div>;
}

/** Why a panel has no list: it did not load. */
export function NoList ({retry, message}) {
	const t = useT();
	return <div className="alert alert-danger" role="alert">
		{message || t("common.listNotLoaded")}{" "}
		<button type="button" className="btn btn-sm" onClick={retry}>{t("common.retry")}</button>
	</div>;
}

/** In place of a page that has no data yet: it loads, or it says why it did not and tries again. */
export function PageWait ({error, retry}) {
	const t = useT();
	return error ? <NoList message={error} retry={retry} /> : <Spinner label={t("common.loading")} />;
}

/** A question before a step that is hard to take back. `action` names the step, "Delete" without it. */
export function Confirm ({message, onYes, onNo, action}) {
	const t = useT();
	return <Modal title={action || t("common.delete")} onClose={onNo}
		footer={<>
			<button className="btn" onClick={onNo}>{t("common.cancel")}</button>
			<button className="btn btn-danger" onClick={onYes}>{action || t("common.delete")}</button>
		</>}>
		<p>{message}</p>
	</Modal>;
}

/**
 * A whole-number field that lets the user type freely. The value is stored only when the text is a
 * whole number in [min, max]; on leaving the field, invalid text goes back to the stored value.
 */
export function IntField ({value, min, max, onCommit, ...rest}) {
	const [text, setText] = useState(value == null ? "" : String(value));
	useEffect(() => setText(value == null ? "" : String(value)), [value]);
	const parse = str => {
		const n = Number(str);
		return String(str).trim() !== "" && Number.isInteger(n) && n >= min && n <= max ? n : null;
	};
	return <input type="number" inputMode="numeric" min={min} max={max} step={1} value={text} aria-invalid={parse(text) == null}
		onChange={e => {
			setText(e.target.value);
			const n = parse(e.target.value);
			if (n != null && n !== value) onCommit(n);
		}}
		onBlur={() => {
			if (parse(text) == null) setText(value == null ? "" : String(value));
		}} {...rest} />;
}

// Simple line icons (24×24, drawn with the current text color).
const ICONS = {
	sheet: <><path d="M6 2h9l5 5v15H6z" /><path d="M15 2v5h5" /><path d="M9 12h8M9 16h8" /></>,
	build: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M14 6l4 4" /></>,
	levelup: <><circle cx="12" cy="12" r="9" /><path d="M12 16V8M8.5 11.5L12 8l3.5 3.5" /></>,
	print: <><path d="M7 9V3h10v6" /><rect x="3" y="9" width="18" height="8" rx="1" /><path d="M7 14h10v7H7z" /></>,
	clone: <><rect x="8" y="8" width="12" height="12" rx="1" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></>,
	download: <><path d="M12 3v12M7 10l5 5 5-5" /><path d="M4 17v3h16v-3" /></>,
	upload: <><path d="M12 21V9M7 14l5-5 5 5" /><path d="M4 7V4h16v3" /></>,
	vtt: <><path d="M12 2.5l8.5 5v9L12 21.5l-8.5-5v-9z" /><path d="M12 7.5v7M8.8 11.8l3.2 3.2 3.2-3.2" /></>,
	trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /><path d="M10 11v6M14 11v6" /></>,
	plus: <path d="M12 5v14M5 12h14" />,
	grip: <path d="M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01" strokeWidth="3.5" />,
	eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
	sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3L7 7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7" /></>,
	moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />,
	hourglass: <path d="M6 3h12M6 21h12M7.5 3v3.5L12 12l4.5-5.5V3M7.5 21v-3.5L12 12l4.5 5.5V21" />,
	heart: <path d="M12 20.5C5 15.5 2.5 12 2.5 8.5A4.9 4.9 0 0 1 12 6.7a4.9 4.9 0 0 1 9.5 1.8C21.5 12 19 15.5 12 20.5z" />,
	star: <path d="M12 2.8l2.9 6 6.5.8-4.8 4.5 1.3 6.5-5.9-3.3-5.9 3.3 1.3-6.5-4.8-4.5 6.5-.8z" />,
	shuffle:<><path d="M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4" /><path d="M18 4l3 3-3 3M18 14l3 3-3 3" /></>,
	eyeoff:<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /><path d="M3 21L21 3" /></>,
	check: <path d="M5 12l5 5 9-10" />,
	lock: <><rect x="4" y="11" width="16" height="10" rx="1" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
	unlock: <><rect x="4" y="11" width="16" height="10" rx="1" /><path d="M8 11V7a4 4 0 0 1 7.5-2" /></>,
	users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .6 3.3 2.6 3.5 6" /></>,
	leave: <><path d="M10 4H5v16h5" /><path d="M14 8l4 4-4 4M18 12H9" /></>,
	link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
	search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>,
	shield: <path d="M12 2.5l8 3v6c0 4.8-3.3 8.4-8 10-4.7-1.6-8-5.2-8-10v-6z" />,
	attune: <path d="M12 3l1.6 7.4L21 12l-7.4 1.6L12 21l-1.6-7.4L3 12l7.4-1.6z" />,
	sword: <><path d="M20 4l-1 5-9 9-4-4 9-9z" /><path d="M4 12l8 8M7.5 16.5L4 20" /></>,
	book: <><path d="M12 6.5C10 5 7 4.5 3 4.5v14c4 0 7 .5 9 2 2-1.5 5-2 9-2v-14c-4 0-7 .5-9 2z" /><path d="M12 6.5v14" /></>,
	medal: <><circle cx="12" cy="9" r="6" /><path d="M8.5 14l-1.5 7.5 5-3 5 3-1.5-7.5" /></>,
	list: <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
	split: <path d="M12 21v-8M12 13L5 6M12 13l7-7M5 11V6h5M19 11V6h-5" />,
	combine: <path d="M12 3v10M5 21l7-8 7 8M8 9l4 4 4-4" />,
	bag: <><path d="M5 21v-9a7 7 0 0 1 14 0v9z" /><path d="M9 5.5V3h6v2.5M8 14h8v7" /></>,
};

export function Icon ({name, size = 18}) {
	return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
		strokeLinejoin="round" aria-hidden="true" focusable="false">{ICONS[name] || null}</svg>;
}

/**
 * A button with an icon. The label is the accessible name and shows as a tooltip on hover and
 * keyboard focus. On touch screens (no hover) the label shows under the icon, so it is one or two short words. In a
 * list, `aria-label` can add the name of the row.
 */
export function IconButton ({icon, label, onClick, variant = "", disabled, href, ...rest}) {
	const cls = `icon-btn${variant ? ` icon-btn--${variant}` : ""}`;
	const inner = <><Icon name={icon} /><span className="icon-btn__label">{label}</span></>;
	if (href) return <a className={cls} href={href} aria-label={label} data-tip={label} {...rest}>{inner}</a>;
	return <button type="button" className={cls} aria-label={label} data-tip={label} onClick={onClick} disabled={disabled} {...rest}>{inner}</button>;
}

/**
 * A number that goes to the server. It saves on Enter and when the field loses the focus, not on each key:
 * otherwise "25" would save "2" first, and the answer would overwrite what is still being typed.
 */
export function SavedNumber ({value, min, max, onSave, ...rest}) {
	const [text, setText] = useState(String(value));
	useEffect(() => setText(String(value)), [value]);
	const number = Number(text);
	const valid = text.trim() !== "" && Number.isSafeInteger(number) && number >= min && number <= max;
	const save = () => {
		if (!valid) setText(String(value));
		else if (number !== value) onSave(number);
	};
	return <input type="number" inputMode="numeric" min={min} max={max} step={1} value={text} aria-invalid={!valid}
		onChange={e => setText(e.target.value)} onBlur={save}
		onKeyDown={e => {
			if (e.key !== "Enter") return;
			e.preventDefault();
			save();
		}} {...rest} />;
}

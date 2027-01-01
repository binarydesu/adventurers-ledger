// The clocks of a party: the progress of a danger or a plan, as a circle with one part for each step. The DM moves
// them on the page "Notes". Everybody sees the visible ones there and on the page "Group".
import {useId, useState} from "react";
import {useT} from "../../i18n/index.js";
import {Confirm} from "../ui.jsx";
import {EditButtons} from "../EditSave.jsx";
import {useRecordSave} from "../../lib/use-autosave.js";
import {CLOCK_LIMITS} from "@shared/clocks.js";

const STEPS = Array.from({length: CLOCK_LIMITS.maxSteps - CLOCK_LIMITS.minSteps + 1}, (_, i) => CLOCK_LIMITS.minSteps + i);
const NEW = {name: "", steps: 6};

/** One part of the circle. The first one starts at the top. */
function slice (i, steps) {
	const at = n => {
		const angle = (n / steps) * 2 * Math.PI;
		return `${(20 + 18 * Math.sin(angle)).toFixed(2)} ${(20 - 18 * Math.cos(angle)).toFixed(2)}`;
	};
	return `M20 20L${at(i)}A18 18 0 0 1 ${at(i + 1)}Z`;
}

/** The picture, the name and the value. The value is text too, and a full clock says so. */
function ClockFace ({clock}) {
	const t = useT();
	const full = clock.value >= clock.steps;
	return <span className={`clock${full ? " clock--full" : ""}`}>
		<svg className="clock__face" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
			<circle className="clock__ring" cx="20" cy="20" r="19.25" />
			{Array.from({length: clock.steps}, (_, i) => <path key={i} className={i < clock.value ? "clock__on" : "clock__off"} d={slice(i, clock.steps)} />)}
		</svg>
		<span className="clock__text">
			<b className="clock__name">{clock.name}</b>
			<span className="small clock__value">
				{t("clocks.value", {value: clock.value, steps: clock.steps})}
				{full ? <b> · {t("clocks.full")}</b> : null}
			</span>
		</span>
	</span>;
}

/** What the players see. The DM sees the same on the page "Group". Without a visible clock, nothing shows. */
export function ClockRow ({clocks}) {
	const t = useT();
	const visible = (clocks || []).filter(c => c.visible);
	if (!visible.length) return null;
	return <ul className="clock-row" aria-label={t("clocks.title")}>{visible.map(c => <li key={c.id}><ClockFace clock={c} /></li>)}</ul>;
}

function ClockFields ({id, draft, change, focus}) {
	const t = useT();
	return <>
		<div className="field clock-form__name">
			<label htmlFor={`${id}-name`}>{t("clocks.name")}</label>
			<input id={`${id}-name`} type="text" autoComplete="off" autoFocus={focus} required maxLength={CLOCK_LIMITS.name}
				placeholder={t("clocks.nameHint")} value={draft.name} onChange={e => change({name: e.target.value})} />
		</div>
		<div className="field">
			<label htmlFor={`${id}-steps`}>{t("clocks.steps")}</label>
			<select id={`${id}-steps`} value={draft.steps} onChange={e => change({steps: Number(e.target.value)}, 0)}>{STEPS.map(n => <option key={n}
				value={n}>{n}</option>)}</select>
		</div>
	</>;
}

/** The form for a new clock. */
function NewClockForm ({onSave}) {
	const t = useT();
	const id = useId();
	const [draft, setDraft] = useState(NEW);
	const [busy, setBusy] = useState(false);
	return <form className="clock-form" onSubmit={async e => {
		e.preventDefault();
		setBusy(true);
		if (await onSave({name: draft.name.trim(), steps: draft.steps})) setDraft(NEW);
		setBusy(false);
	}}>
		<ClockFields id={id} draft={draft} change={part => setDraft(now => ({...now, ...part}))} />
		<button className="btn btn-sm" disabled={busy || !draft.name.trim()}>{t("clocks.create")}</button>
	</form>;
}

/** The form of a clock that exists. It saves each change by itself. */
function ClockEditForm ({clock, clocks, onDone}) {
	const t = useT();
	const id = useId();
	const {values, change, undo, canUndo, state, problem} = useRecordSave({
		record: clock,
		problemOf: (key, value) => (key === "name" && !value.trim() ? t("clocks.nameMissing") : null),
		send: next => clocks.store({...next, name: next.name.trim()}),
	});
	return <form className="clock-form" onSubmit={e => {
		e.preventDefault(); // saved already, so Enter closes
		onDone();
	}}>
		<ClockFields id={id} draft={values} change={change} focus />
		<EditButtons size="btn-sm" state={state} problem={problem} canUndo={canUndo} onUndo={undo} onDone={onDone} />
	</form>;
}

/** One clock with the controls of the DM. */
function ClockLine ({clock, clocks, onDelete}) {
	const t = useT();
	const [editing, setEditing] = useState(false);
	const {name} = clock;
	if (editing) {
		return <li className="clock-line clock-line--edit"><ClockEditForm clock={clock} clocks={clocks} onDone={() => setEditing(false)} /></li>;
	}
	return <li className="clock-line">
		<ClockFace clock={clock} />
		<span className="btn-group clock-line__move">
			<button type="button" className="btn" disabled={clock.value <= 0} aria-label={t("clocks.back", {name})} title={t("clocks.back", {name})}
				onClick={() => clocks.move(clock, -1)}>{"−"}</button>
			<button type="button" className="btn" disabled={clock.value >= clock.steps} aria-label={t("clocks.forward", {name})}
				title={t("clocks.forward", {name})} onClick={() => clocks.move(clock, 1)}>+</button>
		</span>
		<span className="clock-line__state">
			<span className={`pill${clock.visible ? " pill--ok" : " pill--warn"}`}>{t(clock.visible ? "pnotes.badgeVisible" : "pnotes.badgeHidden")}</span>
		</span>
		<span className="clock-line__tools">
			<button type="button" className="btn btn-xs" aria-label={t(clock.visible ? "clocks.hideOf" : "clocks.showOf", {name})}
				onClick={() => clocks.save({...clock, visible: !clock.visible})}>{t(clock.visible ? "pnotes.hide" : "pnotes.show")}</button>
			<button type="button" className="btn btn-xs" aria-label={t("clocks.editOf", {name})} onClick={() => setEditing(true)}>{t("common.edit")}</button>
			<button type="button" className="btn btn-xs btn-danger" aria-label={t("clocks.deleteOf", {
				name
			})} onClick={() => onDelete(clock)}>{t("common.delete")}</button>
		</span>
	</li>;
}

/** The part "Clocks" of the page "Notes". `clocks` comes from useClocks. */
export function Clocks ({clocks, isDm}) {
	const t = useT();
	const [confirm, setConfirm] = useState(null);
	const {list} = clocks;
	if (!list) return null;
	if (!isDm) return <ClockRow clocks={list} />;
	return <section className="panel mb" aria-label={t("clocks.title")}>
		<div className="panel__head"><h3 className="panel__title">{t("clocks.title")}</h3></div>
		<div className="panel__body">
			<p className="small muted clocks__intro">{t("clocks.introDm")}</p>
			{list.length ? <ul className="clock-lines">{list.map(c => <ClockLine key={c.id} clock={c} clocks={clocks} onDelete={setConfirm} />)}</ul> : null}
			{list.length < CLOCK_LIMITS.count
				? <NewClockForm onSave={clocks.add} />
				: <p className="small muted">{t("clocks.max", {n: CLOCK_LIMITS.count})}</p>}
		</div>
		{confirm ? <Confirm message={t("common.confirmDelete", {name: confirm.name})} onNo={() => setConfirm(null)} onYes={() => {
			setConfirm(null);
			clocks.remove(confirm);
		}} /> : null}
	</section>;
}

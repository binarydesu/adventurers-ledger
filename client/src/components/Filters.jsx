// The filters of a list, as on the list pages of 5etools: a button with the number of active filters, the dialog with one
// block for each group, and a summary where a click removes a filter.
// In the dialog, each group has All / Clear / None, a mode for included values (blue) and for excluded
// values (red), and a Hide button. A click on a value includes it, a second click excludes it, a third resets it.
import {useMemo, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {portalRoot} from "../lib/page.js";
import {useT} from "../i18n/index.js";
import {Modal} from "./ui.jsx";
import {useApp} from "../lib/app.jsx";
import {withBookNames} from "../lib/source-text.js";
import {
	cycleValue, pickedAs, setGroup, setRange, setValues, quickGroups, activePills, removePill, sameFilterState,
	handlesOf, moveHandle, nearestHandle, rangeLabel, MODES_IN, MODES_OUT
} from "../lib/filter-logic.js";
import {withoutRules} from "../lib/version-filter.js";

/**
 * The state of the filters of one list. `rows.filter(r => rowMatches(r, f.state, f.modes, f.combine))` gives the entries.
 * filters: [{id, label, options: [{value, label}], folded?: the dialog shows only the head of this group at first,
 *            kind?: "range" for numbers, with `steps`: the numbers of the entries in order. `unit`, `format`: how a
 *            number shows. `inline`: the list shows this range above its rows, not only in the dialog}]
 * preset:  the state at the start.
 */
export function useFilters (groupsOfValues, preset = null) {
	const {idx} = useApp();
	const filters = useMemo(() => withBookNames(groupsOfValues, idx), [groupsOfValues, idx]);
	const [state, setState] = useState(() => preset || {}); // filterId -> {value: "in" | "out"}, or {from, to} for a range
	const [modes, setModes] = useState({}); // filterId -> {in: "or" | "and" | "xor", out: "or" | "and"}
	const [combine, setCombine] = useState("and"); // how the groups combine
	const pills = useMemo(() => activePills(filters, state), [filters, state]);
	const reset = (to = {}) => {
		setState(to);
		setModes({});
		setCombine("and");
	};
	// The filters are exactly those of the preset. With AND between the groups and the usual modes.
	const atPreset = Boolean(preset) && combine === "and" && sameFilterState(withoutRules(state), withoutRules(preset))
		&& Object.values(modes).every(m => (m.in || "or") === "or" && (m.out || "or") === "or");
	return {filters, state, setState, modes, setModes, combine, setCombine, pills, count: pills.length, reset, atPreset};
}

/** The button that opens the dialog. `shown` is the number of entries that the list has now. With `startsOpen`, the dialog opens at once. */
export function FilterButton ({f, shown, startsOpen = false}) {
	const t = useT();
	const [open, setOpen] = useState(startsOpen);
	if (!f.filters.length) return null;
	return <>
		<button type="button" className={`btn flist__filterbtn${f.count ? " active" : ""}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
			{t("filter.open")}
			{f.count ? ` (${f.count})` : ""}
		</button>
		{/* A portal, because a list is a size container, and that would anchor the fixed dialog to the list. */}
		{open ? createPortal(<FilterDialog f={f} shown={shown} onClose={() => setOpen(false)} />, portalRoot()) : null}
	</>;
}

/** The summary of the active filters. A range that stands above the list needs no entry here. */
export function FilterPills ({f}) {
	const t = useT();
	const inline = new Set(f.filters.filter(x => x.inline).map(x => x.id));
	const pills = f.pills.filter(p => !inline.has(p.groupId));
	if (!pills.length) return null;
	return <div className="flist__pills" role="group" aria-label={t("filter.active")}>
		{pills.map(p => <button key={`${p.groupId}:${p.value}`} type="button" className={`fchip fchip--${p.state === "out" ? "out" : "in"}`}
			title={t("filter.removeOne")} onClick={() => f.setState(s => removePill(s, p))}>
			{p.state === "out" ? "− " : ""}{p.group}: {p.label} {"✕"}
		</button>)}
	</div>;
}

const nextOf = (list, cur) => list[(list.indexOf(cur) + 1) % list.length];

/** One end of a range: a list when the numbers have names, otherwise a field for any number. */
function RangeEnd ({filter, side, picked, onSet}) {
	const t = useT();
	const name = `${filter.label}: ${t(`filter.${side}`)}`;
	const end = side === "from" ? filter.steps[0] : filter.steps[filter.steps.length - 1];
	if (filter.options.length) {
		return <select className="frange__end" aria-label={name} value={picked[side] ?? end}
			onChange={e => onSet(Number(e.target.value) === end ? null : Number(e.target.value))}>
			{filter.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
		</select>;
	}
	// A half-typed number such as "0." has no value yet. The list waits for the rest.
	const type = ({target}) => target.validity.badInput || onSet(target.value === "" ? null : Number(target.value));
	return <label className="frange__end">
		<input type="number" inputMode="decimal" step="any" min={0} max={1e7} aria-label={name} placeholder={String(end)} value={picked[side] ?? ""}
			onChange={type} />
		{filter.unit ? <span className="small">{filter.unit}</span> : null}
	</label>;
}

/**
 * A group for numbers, as on 5etools: a track with two handles between the lowest and the highest number. The ends are
 * fields too, for an exact number. `filter.quick` has buttons for a usual range: [{label, range: {from, to}}].
 */
export function RangeFilter ({filter, state, setState}) {
	const t = useT();
	const track = useRef(null);
	const drag = useRef(null); // the handle that moves: "from", "to", or null while both stand at one place
	const before = useRef(null); // the range at the start of a touch
	const picked = state[filter.id] || {};
	const {steps} = filter;
	const last = steps.length - 1;
	const handles = handlesOf(steps, picked);
	const percent = position => (100 * position) / Math.max(last, 1);
	const move = (side, position) => setState(s => moveHandle(s, filter.id, steps, side, position));
	const follow = e => {
		const box = track.current.getBoundingClientRect();
		const position = Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1) * last;
		drag.current ||= nearestHandle(handles, position);
		if (drag.current) move(drag.current, Math.round(position));
	};
	return <div className="frange">
		<RangeEnd filter={filter} side="from" picked={picked} onSet={n => setState(s => setRange(s, filter.id, "from", n))} />
		<div className="frange__slider" onPointerDown={e => {
			if (e.button) return;
			e.currentTarget.setPointerCapture(e.pointerId);
			drag.current = null;
			before.current = picked;
			follow(e);
		}} onPointerCancel={() => setState(s => ({...s, [filter.id]: before.current})) /* The finger scrolls the page. */}
			onPointerMove={e => e.currentTarget.hasPointerCapture(e.pointerId) && follow(e)}>
			<div className="frange__track" ref={track}>
				<span className="frange__part" style={{left: `${percent(handles[0])}%`, right: `${100 - percent(handles[1])}%`}} />
				{/* The keyboard and screen readers use real sliders. A finger or the mouse uses the whole height of the track. */}
				{["from", "to"].map((side, i) => <input key={side} type="range" min={0} max={Math.max(last, 1)} step={1} value={handles[i]}
					aria-label={`${filter.label}: ${t(`filter.${side}`)}`} aria-valuetext={rangeLabel(filter, steps[handles[i]])}
					onChange={e => move(side, Number(e.target.value))} />)}
			</div>
		</div>
		<RangeEnd filter={filter} side="to" picked={picked} onSet={n => setState(s => setRange(s, filter.id, "to", n))} />
		{(filter.quick || []).map(q => <button key={q.label} type="button" className="btn btn-sm" onClick={() => setState(s => ({
			...s, [filter.id]: q.range
		}))}>{q.label}</button>)}
	</div>;
}

/** The filter dialog: one block per group, with the controls of the 5etools filter window. */
/** How a chip looks: its option is not chosen, included or excluded. */
const CHIP_STATES = {
	off: {cls: "", pressed: "false", title: null},
	in: {cls: " fchip--in", pressed: "true", title: "filter.included"},
	out: {cls: " fchip--out", pressed: "mixed", title: "filter.excluded"}
};

function FilterDialog ({f: {filters, state, setState, modes, setModes, combine, setCombine, reset}, shown, onClose}) {
	const t = useT();
	const {idx} = useApp();
	const [needle, setNeedle] = useState("");
	// A folded group with a chosen value opens at once: otherwise the player would search for it.
	const [hidden, setHidden] = useState(() => new Set(filters.filter(f => f.folded && !Object.keys(state[f.id] || {}).length).map(f => f.id)));
	const label = mode => t(`filter.mode.${mode}`);
	const lc = needle.trim().toLowerCase();
	const setMode = (id, kind, list) => setModes(m => ({...m, [id]: {...m[id], [kind]: nextOf(list, m[id]?.[kind] || list[0])}}));
	const toggleHidden = id => setHidden(h => {
		const n = new Set(h);
		if (n.has(id)) n.delete(id);
		else n.add(id);
		return n;
	});
	// A book is also found by its full name and its id.
	const fits = o => [o.label, o.title, o.value].some(text => String(text || "").toLowerCase().includes(lc));
	const groups = filters.filter(f => !lc || f.label.toLowerCase().includes(lc) || f.options.some(fits));
	return <Modal title={t("filter.filters")} wide onClose={onClose}
		footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t("filter.done", {n: shown})}</button>}>
		<div className="fdlg__top">
			<input type="search" className="fdlg__search" placeholder={t("filter.searchOptions")} aria-label={t("filter.searchOptions")} value={needle}
				onChange={e => setNeedle(e.target.value)} />
			<span className="fdlg__spacer" />
			<span className="fdlg__combine">{t("filter.combineAs")}
				<button type="button" className="btn btn-sm" title={t("filter.combineHelp")} onClick={() => setCombine(combine === "and"
					? "or"
					: "and")}>{label(combine)}</button>
			</span>
			<span className="fdlg__seg">
				<button type="button" className="btn btn-sm" onClick={() => setHidden(new Set())}>{t("filter.showAll")}</button>
				<button type="button" className="btn btn-sm" onClick={() => setHidden(new Set(filters.map(f => f.id)))}>{t("filter.hideAll")}</button>
			</span>
			<button type="button" className="btn btn-sm" onClick={() => reset()}>{t("filter.resetShort")}</button>
		</div>
		<p className="small muted">{t("filter.help")}</p>
		{groups.map(f => {
			// A search for an option opens the group that has it.
			const collapsed = hidden.has(f.id) && !lc;
			const picked = state[f.id] || {};
			const range = f.kind === "range";
			const count = Object.keys(picked).length;
			const options = lc && !f.label.toLowerCase().includes(lc) ? f.options.filter(fits) : f.options;
			return <div key={f.id} className="flist__group" data-group={f.id}>
				<div className="fgroup__head">
					<span className="flist__group-label">{f.label}</span>
					<span className="fgroup__ctrl">
						{collapsed && count ? <span className="small">{t("filter.picked", {n: range ? 1 : count})}</span> : null}
						{range && !collapsed
							? <button type="button" className="btn btn-xs" onClick={() => setState(s => ({...s, [f.id]: {}}))}>{t("filter.clear")}</button>
							: null}
						{range || collapsed ? null : <><span className="fdlg__seg">
							<button type="button" className="btn btn-xs" onClick={() => setState(s => setGroup(
								s, f.id, f.options, "in"
							))}>{t("filter.all")}</button>
							<button type="button" className="btn btn-xs" onClick={() => setState(s => setGroup(
								s, f.id, f.options, null
							))}>{t("filter.clear")}</button>
							<button type="button" className="btn btn-xs" onClick={() => setState(s => setGroup(
								s, f.id, f.options, "out"
							))}>{t("filter.noneBtn")}</button>
						</span>
						<span className="fdlg__seg">
							<button type="button" className="btn btn-xs fmode fmode--in" title={t("filter.modeIn")}
								onClick={() => setMode(f.id, "in", MODES_IN)}>{label(modes[f.id]?.in || "or")}</button>
							<button type="button" className="btn btn-xs fmode fmode--out" title={t("filter.modeOut")}
								onClick={() => setMode(f.id, "out", MODES_OUT)}>{label(modes[f.id]?.out || "or")}</button>
						</span></>}
						<button type="button" className="btn btn-xs" aria-label={`${f.label}: ${t(collapsed ? "filter.show" : "filter.hide")}`}
							aria-expanded={!collapsed} onClick={() => toggleHidden(f.id)}>{collapsed ? t("filter.show") : t("filter.hide")}</button>
					</span>
				</div>
				{f.id === "source" && !collapsed
					? <div className="fgroup__quick">{quickGroups(f.options, v => idx?.sourceById?.get(v.toLowerCase())?.group).map(q =>
						<button key={q.id} type="button" className="btn btn-xs" title={t("filter.quickHelp")}
							onClick={e => setState(s => setValues(s, f.id, q.values, "in", e.shiftKey))}>{t(`filter.quick.${q.id}`)}</button>)}</div>
					: null}
				{collapsed ? null : range ? <RangeFilter filter={f} state={state} setState={setState} /> : <div className="flist__chips">{options.map(o => {
					const st = pickedAs(picked, o.value);
					const {cls, pressed, title} = CHIP_STATES[st] || CHIP_STATES.off;
					const hint = [o.title, title ? t(title) : null].filter(Boolean).join(". ");
					return <button key={o.value} type="button" className={`fchip${cls}`} aria-pressed={pressed} title={hint}
						onClick={() => setState(s => cycleValue(s, f.id, o.value))}>{st === "out" ? "− " : ""}{o.label}</button>;
				})}</div>}
			</div>;
		})}
		{!groups.length ? <p className="muted small">{t("filter.none")}</p> : null}
	</Modal>;
}

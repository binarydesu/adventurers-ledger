// A filterable, sortable list in the style of the 5etools list pages: a search box with the result count,
// a Filter button that opens the filter dialog, a summary of the active filters, sortable columns,
// and one action button per row (select, add, ...).
// In the dialog, each group has All / Clear / None, a mode for included values (blue) and for excluded
// values (red), and a Hide button. A click on a value includes it, a second click excludes it, a third resets it.
import {memo, useDeferredValue, useEffect, useMemo, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {portalRoot} from "../lib/page.js";
import {useT} from "../i18n/index.js";
import {Icon, Modal, Spinner} from "./ui.jsx";
import {Money} from "./Coins.jsx";
import {useApp} from "../lib/app.jsx";
import {hueOf} from "@shared/crest.js";
import {stripTags} from "@shared/util.js";
import {spellFilterValues, featFilterValues, itemFilterValues, COST_ORDER} from "../lib/filter-values.js";
import {rowMatches, cycleValue, setGroup, setRange, setValues, quickGroups, activePills, removePill, sameFilterState, MODES_IN, MODES_OUT} from "../lib/filter-logic.js";

/**
 * rows:    [{key, name, values: {filterId: value | value[]}, cells: {columnId: node}, sort: {columnId: value},
 *            marks?: node beside the name, sub?: text below the name in a narrow list}]
 * columns: [{id, label, className}]  (the first column is the name)
 * filters: [{id, label, options: [{value, label}], folded?: the dialog shows only the head of this group at first,
 *            kind?: "range" for numbers. The dialog asks for the lowest and the highest one: from the options, or typed}]
 * action:  {label(row), active(row), disabled(row), hidden(row), onClick(row)}. A hidden row has no button.
 * preset:  {state, label, clearLabel}. The list starts with this filter state. One button brings it back, and
 *          one shows everything.
 * pickOnShow: a single choice. The entry that the list shows (click, keys, random) is the chosen one, and
 *          `action.onClick` chooses it.
 * random:  whether the list has the button that shows a random entry.
 */
/** Rows that a list draws at once. A long list draws the rest while the user scrolls toward its end. */
const CHUNK = 150;

export function FilterList ({rows, columns, filters = [], action, onShow, renderDetail, initialSort = "name", header = null, emptyText, detailBelow = false, preset = null, pickOnShow = false, random = true, searchLabel, className = ""}) {
	const t = useT();
	const {idx} = useApp();
	const pane = useRef(null);
	const [focus, setFocus] = useState(null);
	const focused = focus ? rows.find(r => r.key === focus) : null;
	// The detail pane shows beside the list when the list is wide enough (CSS container query).
	// On narrow screens it is hidden, and the row opens in the popover instead.
	const root = useRef(null);
	const [hideList, setHideList] = useState(false);
	const show = (r, open = true) => {
		const visible = renderDetail && pane.current && getComputedStyle(pane.current).display !== "none";
		setFocus(r.key);
		if (pickOnShow) action.onClick(r);
		else if (!visible && open) onShow?.(r);
	};
	// After the focus moved, bring the row into view and, for the keyboard, put the keyboard focus on its name.
	const reveal = focusName => requestAnimationFrame(() => {
		const row = root.current?.querySelector(".flist__row--focus");
		row?.scrollIntoView({block: "nearest"});
		if (focusName) row?.querySelector(".flist__name")?.focus();
	});
	const [q, setQ] = useState("");
	const [state, setState] = useState(() => preset?.state || {}); // filterId -> {value: "in" | "out"}
	const [modes, setModes] = useState({}); // filterId -> {in: "or" | "and" | "xor", out: "or" | "and"}
	const [combine, setCombine] = useState("and"); // how the groups combine
	const [dialog, setDialog] = useState(false);
	const [showPills, setShowPills] = useState(true);
	// "-modified" sorts by "modified", newest first.
	const [sort, setSort] = useState(initialSort.startsWith("-") ? {id: initialSort.slice(1), dir: -1} : {id: initialSort, dir: 1});
	const pills = useMemo(() => activePills(filters, state), [filters, state]);
	const activeCount = pills.length;
	const handlers = useRef(null);
	handlers.current = {show: r => show(r), act: r => (pickOnShow ? show(r, false) : action?.onClick(r))};
	const columnKey = columns.map(c => `${c.id}:${c.label}:${c.className || ""}`).join("|");
	// A long list takes a moment to draw. The search box answers at once, and the list follows.
	const search = useDeferredValue(q);

	const shown = useMemo(() => {
		const needle = search.trim().toLowerCase();
		const out = rows.filter(r => (!needle || r.name.toLowerCase().includes(needle)) && rowMatches(r, state, modes, combine));
		const key = r => r.sort?.[sort.id] ?? (sort.id === "name" ? r.name : "");
		out.sort((a, b) => {
			const x = key(a);
			const y = key(b);
			const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
			return (c || a.name.localeCompare(b.name)) * sort.dir;
		});
		return out;
	}, [rows, search, state, modes, combine, sort]);

	// Thousands of rows take seconds to lay out, and a box shows about twenty. So the list draws a first part and
	// adds to it near the end. A new search, filter or order starts again with the first part.
	const view = useMemo(() => ({}), [search, state, modes, combine, sort]);
	const [grown, setGrown] = useState({view: null, limit: CHUNK});
	const limit = grown.view === view ? grown.limit : CHUNK;
	const drawUpTo = count => setGrown({view, limit: Math.max(limit, count)});
	const wrap = useRef(null);
	const end = useRef(null);
	useEffect(() => {
		if (wrap.current) wrap.current.scrollTop = 0;
	}, [view]);
	useEffect(() => {
		if (!end.current) return undefined;
		const watch = new IntersectionObserver(seen => {
			if (seen.some(x => x.isIntersecting)) drawUpTo(limit + CHUNK * 2);
		}, {root: wrap.current, rootMargin: "0px 0px 600px 0px"});
		watch.observe(end.current);
		return () => watch.disconnect();
	}, [view, limit, shown.length]);

	// j and the down arrow go to the next entry, k and the up arrow to the previous one (as on 5etools).
	const move = delta => {
		if (!shown.length) return;
		const at = shown.findIndex(r => r.key === focus);
		const to = Math.max(0, Math.min(shown.length - 1, at < 0 ? (delta > 0 ? 0 : shown.length - 1) : at + delta));
		if (to >= limit) drawUpTo(to + CHUNK);
		show(shown[to], false);
		reveal(true);
	};
	const onKeyDown = e => {
		if (e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || !renderDetail) return;
		const delta = e.key === "j" || e.key === "ArrowDown" ? 1 : e.key === "k" || e.key === "ArrowUp" ? -1 : 0;
		if (!delta) return;
		e.preventDefault();
		move(delta);
	};
	const randomEntry = () => {
		if (!shown.length) return;
		const to = Math.floor(Math.random() * shown.length);
		if (to >= limit) drawUpTo(to + CHUNK);
		show(shown[to]);
		reveal(false);
	};

	const resetFilters = (to = {}) => {
		setState(to);
		setModes({});
		setCombine("and");
	};
	// The filters are exactly those of the preset. With AND between the groups and the usual modes.
	const atPreset = Boolean(preset) && combine === "and" && sameFilterState(state, preset.state)
		&& Object.values(modes).every(m => (m.in || "or") === "or" && (m.out || "or") === "or");

	return <div className={`flist${className ? ` ${className}` : ""}`} ref={root} onKeyDown={onKeyDown}>
		<div className="flist__bar">
			{filters.length ? <button type="button" className={`btn flist__filterbtn${activeCount ? " active" : ""}`} aria-haspopup="dialog" onClick={() => setDialog(true)}>
				{t("filter.open")}{activeCount ? ` (${activeCount})` : ""}
			</button> : null}
			{filters.length ? <button type="button" className="btn flist__sumbtn" aria-pressed={showPills} title={t("filter.toggleSummary")} aria-label={t("filter.toggleSummary")} onClick={() => setShowPills(!showPills)}>
				<Icon name={showPills ? "eye" : "eyeoff"} size={16} />
			</button> : null}
			<div className="flist__search">
				<span className="flist__search-icon"><Icon name="search" size={15} /></span>
				<input type="search" placeholder={searchLabel || t("common.search")} value={q} onChange={e => setQ(e.target.value)} aria-label={searchLabel || t("common.search")} />
				<span className="flist__count" title={t("filter.count", {n: shown.length, total: rows.length})}>{shown.length}/{rows.length}</span>
			</div>
			{random ? <button type="button" className="btn flist__randombtn" title={t("filter.randomEntry")} aria-label={t("filter.randomEntry")} disabled={!shown.length} onClick={randomEntry}><Icon name="shuffle" size={16} /></button> : null}
			{renderDetail ? <button type="button" className="btn flist__hidebtn" aria-pressed={hideList} onClick={() => setHideList(!hideList)}>{hideList ? t("filter.showList") : t("filter.hideList")}</button> : null}
			{preset ? <span className="fdlg__seg flist__preset">
				<button type="button" className={`btn${atPreset ? " active" : ""}`} aria-pressed={atPreset} onClick={() => resetFilters(preset.state)}>{preset.label}</button>
				<button type="button" className={`btn${activeCount ? "" : " active"}`} aria-pressed={!activeCount} onClick={() => resetFilters()}>{preset.clearLabel}</button>
			</span> : activeCount ? <button type="button" className="btn" onClick={() => resetFilters()}>{t("filter.resetShort")}</button> : null}
			{header}
		</div>
		{activeCount && showPills ? <div className="flist__pills" role="group" aria-label={t("filter.active")}>
			{pills.map(p => <button key={`${p.groupId}:${p.value}`} type="button" className={`fchip fchip--${p.state === "out" ? "out" : "in"}`} title={t("filter.removeOne")} onClick={() => setState(s => removePill(s, p))}>
				{p.state === "out" ? "− " : ""}{p.group}: {p.label} {"✕"}
			</button>)}
		</div> : null}
		{/* A portal, because the list is a size container, and that would anchor the fixed dialog to the list. */}
		{dialog ? createPortal(<FilterDialog filters={filters} state={state} setState={setState} modes={modes} setModes={setModes} combine={combine} setCombine={setCombine} onReset={() => resetFilters()} onClose={() => setDialog(false)} />, portalRoot()) : null}
		<div className={`flist__body${renderDetail ? " flist__body--split" : ""}${detailBelow ? " flist__body--below" : ""}${hideList ? " flist__body--solo" : ""}`}>
		<div className="flist__table-wrap" ref={wrap}>
			<table className="table flist__table">
				<thead><tr>
					{columns.map(c => <th key={c.id} className={`${c.className || ""} col-${c.id}`}>
						<button type="button" className="flist__sort" onClick={() => setSort(s => ({id: c.id, dir: s.id === c.id ? -s.dir : 1}))}>
							{c.label}{sort.id === c.id ? (sort.dir > 0 ? " ▲" : " ▼") : ""}
						</button>
					</th>)}
					{action ? <th className="flist__action" /> : null}
				</tr></thead>
				<tbody>{shown.slice(0, limit).map(r => <Row key={r.key} r={r} columns={columns} columnKey={columnKey} handlers={handlers} sources={idx?.sourceById}
					focused={r.key === focus} hasAction={Boolean(action)} pressable={Boolean(action?.active)} hidden={Boolean(action?.hidden?.(r))}
					active={Boolean(action?.active?.(r))} disabled={Boolean(action?.disabled?.(r))} label={action ? action.label(r) : null} />)}</tbody>
			</table>
			{limit < shown.length ? <p ref={end} className="flist__more small"><Spinner label={t("filter.loadingMore")} /></p> : null}
			{!shown.length ? <p className="muted small" style={{padding: 8}}>{emptyText || t("filter.none")}</p> : null}
		</div>
		{renderDetail ? <div className="flist__detail" ref={pane}>
			{focused ? <>
				{action && !pickOnShow && !action.hidden?.(focused) ? <div className="row mb">
					<button type="button" className={`btn btn-sm${action.active?.(focused) ? " btn-primary" : ""}`} disabled={action.disabled?.(focused)} onClick={() => action.onClick(focused)}>{action.label(focused)}</button>
				</div> : null}
				{renderDetail(focused)}
			</> : <p className="muted small">{t("filter.pickToRead")}</p>}
		</div> : null}
		</div>
	</div>;
}

/** The source of a row: the short name of a homebrew source, cut with "…" when it is long. The title has the full name. */
function SourceText ({id, info}) {
	return <span className="src-text" style={{"--h": hueOf(id)}} title={info?.name && info.name !== id ? `${info.name} (${id})` : id}>{info?.abbreviation || id}</span>;
}

/**
 * One row. The lists show every entry, which can be thousands, so a row renders again only when something of
 * its own changed. `handlers` is a ref with the current functions, so that it never causes a render.
 */
const Row = memo(function Row ({r, columns, handlers, sources, focused, hasAction, pressable, active, disabled, hidden, label}) {
	// A click anywhere in the row shows the entry, except on the action button. The name is a button for the keyboard.
	return <tr className={`${active ? "flist__row--on" : ""}${focused ? " flist__row--focus" : ""}`} onClick={e => !e.target.closest(".flist__action, .fav-star") && handlers.current.show(r)}>
		{columns.map((c, i) => <td key={c.id} className={`${c.className || ""} col-${c.id}`}>
			{i === 0 ? <>
				<button type="button" className="rd__ref flist__name">{r.cells?.[c.id] ?? r.name}</button>
				{r.marks}
				{r.sub ? <span className="flist__sub-inline small muted">{r.sub}</span> : null}
				{r.values?.source ? <span className="flist__src-inline src-badge" title={String(r.values.source)}>{sources?.get(String(r.values.source).toLowerCase())?.abbreviation || r.values.source}</span> : null}
			</> : c.id === "source" && r.cells?.[c.id] ? <SourceText id={r.cells[c.id]} info={sources?.get(String(r.cells[c.id]).toLowerCase())} /> : r.cells?.[c.id]}
		</td>)}
		{hasAction ? <td className="flist__action">
			{hidden ? null : <button type="button" className={`btn btn-sm${active ? " btn-primary" : ""}`} disabled={disabled} aria-pressed={pressable ? active : undefined} onClick={() => handlers.current.act(r)}>{label}</button>}
		</td> : null}
	</tr>;
}, (a, b) => a.r === b.r && a.sources === b.sources && a.columnKey === b.columnKey && a.focused === b.focused && a.active === b.active && a.disabled === b.disabled && a.label === b.label && a.hidden === b.hidden && a.hasAction === b.hasAction && a.pressable === b.pressable);

const nextOf = (list, cur) => list[(list.indexOf(cur) + 1) % list.length];

/** The lowest and the highest number of a group: two lists when the group has options, otherwise two fields. */
function RangeFields ({filter, picked, onSet}) {
	const t = useT();
	return <div className="frange">{["from", "to"].map(side => {
		const name = `${filter.label}: ${t(`filter.${side}`)}`;
		return <label key={side} className="frange__side"><span className="small">{t(`filter.${side}`)}</span>
			{filter.options.length ? <select aria-label={name} value={picked[side] ?? ""} onChange={e => onSet(side, e.target.value === "" ? null : Number(e.target.value))}>
				<option value="">{t("filter.any")}</option>
				{filter.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
			</select> : <input type="number" inputMode="numeric" min={0} max={99999} aria-label={name} placeholder={t("filter.any")} value={picked[side] ?? ""} onChange={e => onSet(side, e.target.value === "" ? null : Number(e.target.value))} />}
		</label>;
	})}</div>;
}

/** The filter dialog: one block per group, with the controls of the 5etools filter window. */
function FilterDialog ({filters, state, setState, modes, setModes, combine, setCombine, onReset, onClose}) {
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
	const groups = filters.filter(f => !lc || f.label.toLowerCase().includes(lc) || f.options.some(o => String(o.label).toLowerCase().includes(lc)));
	return <Modal title={t("filter.filters")} wide onClose={onClose} footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t("filter.done")}</button>}>
		<div className="fdlg__top">
			<input type="search" className="fdlg__search" placeholder={t("filter.searchOptions")} aria-label={t("filter.searchOptions")} value={needle} onChange={e => setNeedle(e.target.value)} />
			<span className="fdlg__spacer" />
			<span className="fdlg__combine">{t("filter.combineAs")}
				<button type="button" className="btn btn-sm" title={t("filter.combineHelp")} onClick={() => setCombine(combine === "and" ? "or" : "and")}>{label(combine)}</button>
			</span>
			<span className="fdlg__seg">
				<button type="button" className="btn btn-sm" onClick={() => setHidden(new Set())}>{t("filter.showAll")}</button>
				<button type="button" className="btn btn-sm" onClick={() => setHidden(new Set(filters.map(f => f.id)))}>{t("filter.hideAll")}</button>
			</span>
			<button type="button" className="btn btn-sm" onClick={onReset}>{t("filter.resetShort")}</button>
		</div>
		<p className="small muted">{t("filter.help")}</p>
		{groups.map(f => {
			// A search for an option opens the group that has it.
			const collapsed = hidden.has(f.id) && !lc;
			const picked = state[f.id] || {};
			const range = f.kind === "range";
			const count = Object.keys(picked).length;
			const options = lc && !f.label.toLowerCase().includes(lc) ? f.options.filter(o => String(o.label).toLowerCase().includes(lc)) : f.options;
			return <div key={f.id} className="flist__group" data-group={f.id}>
				<div className="fgroup__head">
					<span className="flist__group-label">{f.label}</span>
					<span className="fgroup__ctrl">
						{collapsed && count ? <span className="small">{t("filter.picked", {n: range ? 1 : count})}</span> : null}
						{range && !collapsed ? <button type="button" className="btn btn-xs" onClick={() => setState(s => ({...s, [f.id]: {}}))}>{t("filter.clear")}</button> : null}
						{range || collapsed ? null : <><span className="fdlg__seg">
							<button type="button" className="btn btn-xs" onClick={() => setState(s => setGroup(s, f.id, f.options, "in"))}>{t("filter.all")}</button>
							<button type="button" className="btn btn-xs" onClick={() => setState(s => setGroup(s, f.id, f.options, null))}>{t("filter.clear")}</button>
							<button type="button" className="btn btn-xs" onClick={() => setState(s => setGroup(s, f.id, f.options, "out"))}>{t("filter.noneBtn")}</button>
						</span>
						<span className="fdlg__seg">
							<button type="button" className="btn btn-xs fmode fmode--in" title={t("filter.modeIn")} onClick={() => setMode(f.id, "in", MODES_IN)}>{label(modes[f.id]?.in || "or")}</button>
							<button type="button" className="btn btn-xs fmode fmode--out" title={t("filter.modeOut")} onClick={() => setMode(f.id, "out", MODES_OUT)}>{label(modes[f.id]?.out || "or")}</button>
						</span></>}
						<button type="button" className="btn btn-xs" aria-label={`${f.label}: ${t(collapsed ? "filter.show" : "filter.hide")}`} aria-expanded={!collapsed} onClick={() => toggleHidden(f.id)}>{collapsed ? t("filter.show") : t("filter.hide")}</button>
					</span>
				</div>
				{f.id === "source" && !collapsed ? <div className="fgroup__quick">{quickGroups(f.options, v => idx?.sourceById?.get(v.toLowerCase())?.group).map(q =>
					<button key={q.id} type="button" className="btn btn-xs" title={t("filter.quickHelp")} onClick={e => setState(s => setValues(s, f.id, q.values, "in", e.shiftKey))}>{t(`filter.quick.${q.id}`)}</button>)}</div> : null}
				{collapsed ? null : range ? <RangeFields filter={f} picked={picked} onSet={(side, n) => setState(s => setRange(s, f.id, side, n))} /> : <div className="flist__chips">{options.map(o => {
					const st = picked[String(o.value)];
					return <button key={o.value} type="button" className={`fchip${st === "in" ? " fchip--in" : st === "out" ? " fchip--out" : ""}`}
						aria-pressed={st === "in" ? "true" : st === "out" ? "mixed" : "false"} title={st === "out" ? t("filter.excluded") : st === "in" ? t("filter.included") : ""}
						onClick={() => setState(s => cycleValue(s, f.id, o.value))}>{st === "out" ? "− " : ""}{o.label}</button>;
				})}</div>}
			</div>;
		})}
		{!groups.length ? <p className="muted small">{t("filter.none")}</p> : null}
	</Modal>;
}

// ---------------------------------------------------------------------------------------------
// Spell and item rows


export const SCHOOLS = {A: "Abjuration", C: "Conjuration", D: "Divination", E: "Enchantment", V: "Evocation", I: "Illusion", N: "Necromancy", T: "Transmutation"};

export function spellTime (sp) {
	const t0 = sp?.time?.[0];
	if (!t0) return "";
	const unit = {action: "Action", bonus: "Bonus", reaction: "Reaction", minute: "min", hour: "h", round: "rnd", day: "day"}[t0.unit] || t0.unit;
	return `${t0.number || 1} ${unit}`;
}

/** Casting time in seconds-like units for sorting: bonus < reaction < action < minutes < hours. */
function spellTimeSort (sp) {
	const t0 = sp?.time?.[0];
	if (!t0) return 1e9;
	const n = Number(t0.number) || 1;
	const base = {bonus: 1, reaction: 2, action: 3, round: 6, minute: 60, hour: 3600, day: 86400}[t0.unit] ?? 1e8;
	return ["round", "minute", "hour", "day"].includes(t0.unit) ? base * n : base;
}

/** Range for sorting: Self, Touch, distances in feet, Sight, Unlimited, Special (as on 5etools). */
function spellRangeSort (sp) {
	const r = sp?.range;
	if (!r) return 1e9;
	if (r.type === "special") return 1e8;
	const d = r.distance || {};
	if (d.type === "self") return 0;
	if (d.type === "touch") return 1;
	if (d.type === "sight") return 1e6;
	if (d.type === "unlimited") return 1e7;
	if (d.amount != null) return 2 + Number(d.amount) * (d.type === "miles" ? 5280 : 1);
	return 1e8;
}

export function spellRange (sp) {
	const r = sp?.range;
	if (!r) return "";
	if (r.type === "special") return "Special";
	const d = r.distance || {};
	if (d.type === "self") return "Self";
	if (d.type === "touch") return "Touch";
	if (d.type === "sight") return "Sight";
	if (d.type === "unlimited") return "Unlimited";
	if (d.amount != null) return `${d.amount} ${d.type === "feet" ? "ft." : d.type === "miles" ? "mi." : d.type}`;
	return "";
}

export function isConcentration (sp) {
	return (sp?.duration || []).some(d => d?.concentration);
}

export function spellRow (sp, key, extra = {}) {
	const conc = isConcentration(sp);
	const ritual = Boolean(sp?.meta?.ritual);
	return {
		key,
		name: sp.name,
		values: {level: String(sp.level), school: sp.school, source: sp.source, conc: conc ? "yes" : "no", ritual: ritual ? "yes" : "no", ...spellFilterValues(sp), ...extra.values},
		cells: {
			name: sp.name,
			level: sp.level === 0 ? "Cantrip" : sp.level,
			school: <span className={`school school--${sp.school}`}>{SCHOOLS[sp.school] || sp.school}</span>,
			time: spellTime(sp),
			range: spellRange(sp),
			tags: [conc ? "C" : "", ritual ? "R" : ""].filter(Boolean).join(" "),
			source: sp.source,
		},
		sort: {name: sp.name, level: sp.level, school: SCHOOLS[sp.school] || sp.school, time: spellTimeSort(sp), range: spellRangeSort(sp), tags: (conc ? 1 : 0) + (ritual ? 2 : 0), source: sp.source},
		entity: {kind: "spell", entity: sp},
		...extra.row,
	};
}

export function spellFilterDefs (rows, t) {
	const levels = [...new Set(rows.map(r => r.values.level))].sort((a, b) => Number(a) - Number(b));
	const schools = [...new Set(rows.map(r => r.values.school))].filter(Boolean).sort();
	const sources = [...new Set(rows.map(r => r.values.source))].sort();
	const group = (id, label, order) => {
		const options = valueOptions(rows, id, order);
		return options.length ? [{id, label, options}] : [];
	};
	return [
		{id: "level", label: t("filter.level"), options: levels.map(l => ({value: l, label: l === "0" ? t("filter.cantrip") : l}))},
		{id: "school", label: t("filter.school"), options: schools.map(s => ({value: s, label: SCHOOLS[s] || s}))},
		...group("time", t("filter.castingTime"), ["Action", "Bonus action", "Reaction", "Minute or longer", "Other"]),
		...group("duration", t("filter.duration"), ["Instantaneous", "Concentration", "Timed", "Permanent", "Special"]),
		...group("components", t("filter.components"), ["V", "S", "M"]).map(g => ({...g, options: g.options.map(o => ({...o, label: COMPONENT_NAMES.get(o.value) || o.label}))})),
		{id: "conc", label: t("filter.concentration"), options: [{value: "yes", label: t("common.yes")}, {value: "no", label: t("common.no")}]},
		{id: "ritual", label: t("filter.ritual"), options: [{value: "yes", label: t("common.yes")}, {value: "no", label: t("common.no")}]},
		...group("damage", t("filter.damageType")),
		...group("save", t("filter.savingThrow")),
		...group("condition", t("filter.conditionInflicted")),
		{id: "source", label: t("filter.source"), options: sources.map(s => ({value: s, label: s}))},
	];
}

const COMPONENT_NAMES = new Map([["V", "V (Verbal)"], ["S", "S (Somatic)"], ["M", "M (Material)"]]);

/** The distinct values of one filter group in the rows, as options. `order` lists the values that come first, in that order. */
function valueOptions (rows, id, order = []) {
	const seen = new Set(rows.flatMap(r => (Array.isArray(r.values?.[id]) ? r.values[id] : [r.values?.[id]])).filter(Boolean).map(String));
	const rank = v => (order.includes(v) ? order.indexOf(v) : order.length);
	return [...seen].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map(v => ({value: v, label: v}));
}

export function spellColumns (t) {
	return [
		{id: "name", label: t("filter.col.name")},
		{id: "level", label: t("filter.col.level"), className: "num"},
		{id: "school", label: t("filter.col.school"), className: "hide-sm"},
		{id: "time", label: t("filter.col.time"), className: "hide-sm"},
		{id: "range", label: t("filter.col.range"), className: "hide-sm"},
		{id: "tags", label: "C/R", className: "num"},
		{id: "source", label: t("filter.col.source"), className: "hide-sm"},
	];
}

const ITEM_TYPES = {
	M: "Melee weapon", R: "Ranged weapon", A: "Ammunition", LA: "Light armor", MA: "Medium armor", HA: "Heavy armor", S: "Shield",
	G: "Adventuring gear", AT: "Artisan's tools", T: "Tools", GS: "Gaming set", INS: "Instrument", SCF: "Spellcasting focus",
	P: "Potion", RG: "Ring", RD: "Rod", WD: "Wand", SC: "Scroll", MNT: "Mount", VEH: "Vehicle", TAH: "Tack and harness",
	TG: "Trade good", TB: "Trade bar", FD: "Food and drink", $: "Treasure", $A: "Treasure (art object)", $G: "Treasure (gemstone)", $C: "Coins",
	AF: "Ammunition (futuristic)", EXP: "Explosive", IDG: "Illegal drug", AIR: "Vehicle (air)", SHP: "Vehicle (water)", SPC: "Vehicle (space)",
	GV: "Generic variant", OTH: "Other",
};

export function itemTypeLabel (it) {
	const code = String(it?.type || "").split("|")[0];
	if (it?.wondrous) return "Wondrous item";
	return ITEM_TYPES[code] || (it?.weapon ? "Weapon" : it?.armor ? "Armor" : code || "Other");
}

function priceGp (it) {
	return typeof it?.value === "number" ? it.value / 100 : null;
}

/** The full names of the property and mastery codes of the data, such as "2H|XPHB". `idx` is the data index. */
function itemNames (idx) {
	const property = uid => {
		const [code, source = ""] = uid.toLowerCase().split("|");
		const entry = idx?.itemProperties?.get(`${code}|${source || "phb"}`);
		return entry?.name || entry?.entries?.[0]?.name || null;
	};
	const mastery = uid => {
		const [name, source = ""] = uid.toLowerCase().split("|");
		return idx?.itemMasteries?.get(`${name}|${source || "xphb"}`)?.name || null;
	};
	return {property, mastery};
}

export function itemRow (it, key, idx) {
	const rarity = it.rarity && it.rarity !== "none" ? it.rarity : "mundane";
	const attune = it.reqAttune ? "yes" : "no";
	const type = itemTypeLabel(it);
	const gp = priceGp(it);
	return {
		key,
		name: it.name,
		values: {type, rarity, attune, source: it.source, ...itemFilterValues(it, itemNames(idx))},
		cells: {name: it.name, type, rarity: rarity === "mundane" ? "" : rarity, cost: gp == null ? "" : <Money cp={Math.round(gp * 100)} />, weight: it.weight ? `${it.weight} lb.` : "", source: it.source},
		sort: {name: it.name, type, rarity: RARITY_ORDER.indexOf(rarity), cost: gp ?? -1, weight: Number(it.weight) || 0, source: it.source},
		entity: {kind: "item", entity: it},
	};
}

const RARITY_ORDER = ["mundane", "common", "uncommon", "rare", "very rare", "legendary", "artifact", "varies", "unknown", "unknown (magic)"];

export function itemFilterDefs (rows, t) {
	const types = [...new Set(rows.map(r => r.values.type))].sort();
	const rarities = [...new Set(rows.map(r => r.values.rarity))].sort((a, b) => RARITY_ORDER.indexOf(a) - RARITY_ORDER.indexOf(b));
	const sources = [...new Set(rows.map(r => r.values.source))].sort();
	// A group shows only when the rows have a value for it. The groups that few items need start folded.
	const group = (id, label, {order, folded = false} = {}) => {
		const options = valueOptions(rows, id, order);
		return options.length ? [{id, label, options, folded}] : [];
	};
	return [
		{id: "type", label: t("filter.type"), options: types.map(x => ({value: x, label: x}))},
		...group("cost", t("filter.cost"), {order: COST_ORDER}),
		...group("weapon", t("filter.weapon"), {order: ["Simple", "Martial", "Melee", "Ranged"]}),
		...group("property", t("filter.property")),
		...group("mastery", t("filter.mastery")),
		...group("damage", t("filter.damageType")),
		{id: "rarity", label: t("filter.rarity"), options: rarities.map(x => ({value: x, label: x}))},
		{id: "attune", label: t("filter.attunement"), options: [{value: "yes", label: t("common.yes")}, {value: "no", label: t("common.no")}]},
		...group("trait", t("filter.trait"), {order: ["Magic", "Mundane"]}),
		...group("bonus", t("filter.bonus"), {folded: true}),
		...group("guard", t("filter.guard"), {folded: true}),
		...group("focus", t("filter.focus"), {folded: true}),
		...group("attuneBy", t("filter.attuneBy"), {folded: true}),
		...group("recharge", t("filter.recharge"), {folded: true}),
		...group("tier", t("filter.tier"), {folded: true}),
		...group("poison", t("filter.poison"), {folded: true}),
		...group("age", t("filter.age"), {folded: true}),
		{id: "source", label: t("filter.source"), options: sources.map(s => ({value: s, label: s}))},
	];
}

export function itemColumns (t) {
	return [
		{id: "name", label: t("filter.col.name")},
		{id: "type", label: t("filter.col.type"), className: "hide-sm"},
		{id: "rarity", label: t("filter.col.rarity")},
		{id: "cost", label: t("filter.col.cost"), className: "num hide-sm"},
		{id: "weight", label: t("filter.col.weight"), className: "num hide-sm"},
		{id: "source", label: t("filter.col.source"), className: "hide-sm"},
	];
}

const FEAT_CATEGORY = {G: "General", O: "Origin", FS: "Fighting Style", "FS:P": "Fighting Style", "FS:R": "Fighting Style", EB: "Epic Boon", D: "Dragonmark"};

const ABBR = {str: "Str", dex: "Dex", con: "Con", int: "Int", wis: "Wis", cha: "Cha"};

/** Short prerequisite text, as in the 5etools feat list. */
export function prereqText (ent) {
	const alts = (ent?.prerequisite || []).map(p => {
		const parts = [];
		if (p.level != null) parts.push(typeof p.level === "object" ? `${p.level.class?.name || ""} level ${p.level.level}`.trim() : `Level ${p.level}`);
		for (const a of p.ability || []) parts.push(Object.entries(a).map(([k, v]) => `${ABBR[k] || k} ${v}`).join(" or "));
		if (p.race || p.species) parts.push((p.race || p.species).map(r => r.displayEntry || [r.name, r.subrace].filter(Boolean).join(" ")).join(" or "));
		if (p.spellcasting || p.spellcasting2020 || p.spellcastingFeature || p.spellcastingPrepared) parts.push("Spellcasting");
		for (const pr of p.proficiency || []) parts.push(Object.entries(pr).map(([k, v]) => `${v} ${k}`).join(", "));
		if (p.feat) parts.push(p.feat.map(f => String(f).split("|")[0]).join(", "));
		if (p.feature) parts.push(p.feature.join(", "));
		if (p.background) parts.push(p.background.map(b => b.name).join(" or "));
		if (p.pact) parts.push(`Pact of the ${p.pact}`);
		if (p.patron) parts.push(`${p.patron} patron`);
		if (p.spell) parts.push(p.spell.map(x => String(typeof x === "object" ? x.entry || x.name || "" : x).split("|")[0].split("#")[0]).join(", "));
		if (p.other) parts.push(stripTags(p.other));
		if (p.otherSummary?.entry) parts.push(stripTags(p.otherSummary.entry));
		return parts.filter(Boolean).join(", ");
	}).filter(Boolean);
	return alts.join(" or ");
}

export function featRow (ft, key) {
	const cat = FEAT_CATEGORY[ft.category] || (ft.category ? ft.category : "");
	const pre = prereqText(ft);
	return {
		key,
		name: ft.name,
		values: {category: cat || "—", source: ft.source, prereq: pre ? "yes" : "no", ...featFilterValues(ft)},
		cells: {name: ft.name, category: cat, prereq: pre, source: ft.source},
		sort: {name: ft.name, category: cat, prereq: pre, source: ft.source},
		entity: {kind: "feat", entity: ft},
	};
}

export function featFilterDefs (rows, t) {
	const cats = [...new Set(rows.map(r => r.values.category))].sort();
	const abilities = valueOptions(rows, "abilityBonus", ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"]);
	const levels = valueOptions(rows, "prereqLevel").sort((a, b) => Number(a.value.slice(6)) - Number(b.value.slice(6)));
	const sources = [...new Set(rows.map(r => r.values.source))].sort();
	return [
		...(cats.length > 1 ? [{id: "category", label: t("filter.category"), options: cats.map(x => ({value: x, label: x}))}] : []),
		...(abilities.length ? [{id: "abilityBonus", label: t("filter.abilityBonus"), options: abilities}] : []),
		{id: "prereq", label: t("filter.prerequisite"), options: [{value: "yes", label: t("common.yes")}, {value: "no", label: t("common.no")}]},
		...(levels.length ? [{id: "prereqLevel", label: t("filter.prereqLevel"), options: levels}] : []),
		{id: "source", label: t("filter.source"), options: sources.map(s => ({value: s, label: s}))},
	];
}

export function featColumns (t) {
	return [
		{id: "name", label: t("filter.col.name")},
		{id: "category", label: t("filter.col.category"), className: "hide-sm"},
		{id: "prereq", label: t("filter.col.prerequisite")},
		{id: "source", label: t("filter.col.source"), className: "hide-sm"},
	];
}

const OPT_TYPES = {EI: "Eldritch Invocation", MM: "Metamagic", "MV:B": "Maneuver", "MV:C2-UA": "Maneuver", AS: "Arcane Shot", "AS:V1-UA": "Arcane Shot", "AS:V2-UA": "Arcane Shot", "AI": "Artificer Infusion", ED: "Elemental Discipline", FS: "Fighting Style", "FS:F": "Fighting Style", "FS:B": "Fighting Style", "FS:P": "Fighting Style", "FS:R": "Fighting Style", PB: "Pact Boon", RN: "Rune", OTH: "Other"};

export function optionalFeatureRow (of, key) {
	const pre = prereqText(of);
	const type = (of._typeNames || of.featureType || []).map(x => OPT_TYPES[x] || x).filter((x, i, a) => a.indexOf(x) === i).join(", ");
	const lvl = (of.prerequisite || []).map(p => (typeof p.level === "object" ? p.level.level : p.level)).find(x => x != null);
	return {
		key,
		name: of.name,
		values: {type, source: of.source, level: lvl != null ? String(lvl) : "—"},
		cells: {name: of.name, type, prereq: pre, source: of.source},
		sort: {name: of.name, type, prereq: lvl ?? 0, source: of.source},
		entity: {kind: "optionalfeature", entity: of},
	};
}

export function optionalFeatureFilterDefs (rows, t) {
	const types = [...new Set(rows.map(r => r.values.type))].filter(Boolean).sort();
	const levels = [...new Set(rows.map(r => r.values.level))].sort((a, b) => (Number(a) || 0) - (Number(b) || 0));
	const sources = [...new Set(rows.map(r => r.values.source))].sort();
	return [
		...(types.length > 1 ? [{id: "type", label: t("filter.type"), options: types.map(x => ({value: x, label: x}))}] : []),
		{id: "level", label: t("filter.levelPrereq"), options: levels.map(x => ({value: x, label: x}))},
		{id: "source", label: t("filter.source"), options: sources.map(s => ({value: s, label: s}))},
	];
}

export function optionalFeatureColumns (t) {
	return [
		{id: "name", label: t("filter.col.name")},
		{id: "type", label: t("filter.col.type"), className: "hide-sm"},
		{id: "prereq", label: t("filter.col.prerequisite")},
		{id: "source", label: t("filter.col.source"), className: "hide-sm"},
	];
}

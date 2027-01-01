// A filterable, sortable list in the style of the 5etools list pages: a search box with the result count,
// a Filter button that opens the filter dialog, a summary of the active filters, sortable columns,
// and one action button per row (select, add, ...).
import {memo, useDeferredValue, useEffect, useMemo, useRef, useState} from "react";
import {useT} from "../i18n/index.js";
import {Icon, Spinner} from "./ui.jsx";
import {FilterButton, FilterPills, RangeFilter, useFilters} from "./Filters.jsx";
import {Money} from "./Coins.jsx";
import {useApp} from "../lib/app.jsx";
import {featCategoryName, prerequisiteText} from "@shared/prerequisite.js";
import {
	spellFilterValues, featFilterValues, itemFilterValues, prerequisiteValues,
	ABILITY_ORDER, AREA_ORDER, DURATIONS, NO_PREREQUISITE, RANGE_ORDER, SPELL_MISC_ORDER, TIME_ORDER
} from "../lib/filter-values.js";
import {sourceClass, sourceStyle} from "../lib/source-text.js";
import {rowMatches, choiceGroup, rangeGroup} from "../lib/filter-logic.js";
import {matchesRules, otherRules, rulesDefault, rulesFilter, rulesHidden, withoutRules} from "../lib/version-filter.js";
import {itemVersions} from "@shared/engine/rules-version.js";

/**
 * ruleset: the list starts with the entries of these rules, by `values.rules` of each row. `onState(state)` gets the filter state.
 * rows:    [{key, name, values: {filterId: value | value[]}, cells: {columnId: node}, sort: {columnId: value},
 *            marks?: node beside the name, sub?: text below the name in a narrow list, last?: true for a row that comes
 *            after all others in every order}]
 * columns: [{id, label, className}]  (the first column is the name)
 * filters: see `useFilters` in Filters.jsx
 * action:  {label(row), active(row), disabled(row), hidden(row), onClick(row)}. A hidden row has no button.
 * preset:  {state, label, clearLabel}. The list starts with this filter state. One button brings it back, and
 *          one shows everything.
 * pickOnShow: a single choice. The entry that the list shows (click, keys, random) is the chosen one, and
 *          `action.onClick` chooses it.
 * random:  whether the list has the button that shows a random entry.
 */
/** Rows that a list draws at once. A long list draws the rest while the user scrolls toward its end. */
const CHUNK = 150;

/** Whether the search and the filters let a row through, all but the filter of the rules version. */
function matcher ({search, state, modes, combine}) {
	const needle = search.trim().toLowerCase();
	const others = withoutRules(state);
	return r => (!needle || r.name.toLowerCase().includes(needle)) && rowMatches(r, others, modes, combine);
}

/** The rows that the search and the filters let through, in the chosen order. A row with `last` comes after the others. */
function shownRows (rows, {search, state, modes, combine, sort}) {
	const found = matcher({search, state, modes, combine});
	const out = rows.filter(r => found(r) && matchesRules(r, state.rules));
	const key = r => r.sort?.[sort.id] ?? (sort.id === "name" ? r.name : "");
	out.sort((a, b) => {
		if (Boolean(a.last) !== Boolean(b.last)) return a.last ? 1 : -1;
		const x = key(a);
		const y = key(b);
		const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
		return (c || a.name.localeCompare(b.name)) * sort.dir;
	});
	return out;
}

export function FilterList ({
	rows, columns, filters = [], action, onShow, renderDetail, initialSort = "name", header = null, emptyText, detailBelow = false, preset = null,
	pickOnShow = false, random = true, waitText = null, searchLabel, hideButton = true, className = "", ruleset, onState
}) {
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
	const {groups, presetState, startState} = useRulesGroups(rows, filters, preset, ruleset);
	const f = useFilters(groups, presetState || startState);
	useReportedState(f.state, onState);
	const [showPills, setShowPills] = useState(true);
	// "-modified" sorts by "modified", newest first.
	const [sort, setSort] = useState(initialSort.startsWith("-") ? {id: initialSort.slice(1), dir: -1} : {id: initialSort, dir: 1});
	const handlers = useRef(null);
	handlers.current = {show: r => show(r), act: r => (pickOnShow ? show(r, false) : action?.onClick(r))};
	const columnKey = columns.map(c => `${c.id}:${c.label}:${c.className || ""}`).join("|");
	// A long list takes a moment to draw. The search box and the filters answer at once, and the list follows.
	const search = useDeferredValue(q);
	const state = useDeferredValue(f.state);
	const {modes, combine} = f;

	// With `waitText`, the list starts empty. A word, a filter or a click on "Show all" fills it.
	const [showsAll, setShowsAll] = useState(!waitText);
	const waits = !showsAll && !search.trim() && !userFilters(f, groups, ruleset);
	const waiting = useMemo(() => (waits ? rows.filter(r => matchesRules(r, state.rules)).length : 0), [rows, state.rules, waits]);
	// Before that, there is nothing to read, so the boxes for the list and for the text do not show.
	const hasText = Boolean(renderDetail) && !waits;
	const shown = useMemo(() => (waits ? [] : shownRows(rows, {search, state, modes, combine, sort})), [rows, search, state, modes, combine, sort, waits]);
	const hidden = useRulesHidden(rows, {search, state, modes, combine}, shown, waits);
	// Thousands of rows take seconds to lay out, and a box shows about twenty. So the list draws a first part and
	// adds to it near the end. A new search, filter or order starts again with the first part.
	// eslint-disable-next-line react-hooks/exhaustive-deps -- a new object is the sign that one of them changed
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
		// eslint-disable-next-line react-hooks/exhaustive-deps -- "drawUpTo" uses only "view" and "limit"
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

	const bodyClass = listBodyClass({hasText, detailBelow, hideList});

	return <div className={`flist${className ? ` ${className}` : ""}`} ref={root} onKeyDown={onKeyDown}>
		<div className="flist__bar">
			<FilterButton f={f} shown={shown.length} />
			{groups.length ? <button type="button" className="btn flist__sumbtn" aria-pressed={showPills} title={t("filter.toggleSummary")}
				aria-label={t("filter.toggleSummary")} onClick={() => setShowPills(!showPills)}>
				<Icon name={showPills ? "eye" : "eyeoff"} size={16} />
			</button> : null}
			<div className="flist__search">
				<span className="flist__search-icon"><Icon name="search" size={15} /></span>
				<input type="search" placeholder={searchLabel || t("common.search")} value={q} onChange={e => setQ(e.target.value)}
					aria-label={searchLabel || t("common.search")} />
				<span className="flist__count"
					title={waits ? undefined : t("filter.count", {n: shown.length, total: rows.length})}>
					{waits ? waiting : `${shown.length}/${rows.length}`}
				</span>
			</div>
			{random && !waits ? <button type="button" className="btn flist__randombtn" title={t("filter.randomEntry")} aria-label={t("filter.randomEntry")}
				disabled={!shown.length} onClick={randomEntry}><Icon name="shuffle" size={16} /></button> : null}
			{hasText
				&& hideButton ? <button type="button" className="btn flist__hidebtn" aria-pressed={hideList} onClick={() => setHideList(!hideList)}>{hideList
					? t("filter.showList")
					: t("filter.hideList")}</button> : null}
			{preset ? <span className="fdlg__seg flist__preset">
				<button type="button" className={`btn${f.atPreset ? " active" : ""}`} aria-pressed={f.atPreset} onClick={() => f.reset(presetState)}>
					{preset.label}
				</button>
				<button type="button" className={`btn${f.count ? "" : " active"}`} aria-pressed={!f.count} onClick={() => f.reset()}>
					{preset.clearLabel}
				</button>
			</span> : <ResetButton show={userFilters(f, groups, ruleset)} onClick={() => f.reset(startState)} />}
			{header}
		</div>
		{groups.filter(x => x.inline).map(x => <div key={x.id} className="flist__range">
			<b className="small">{x.label}</b>
			<RangeFilter filter={x} state={f.state} setState={f.setState} />
		</div>)}
		{showPills ? <FilterPills f={f} /> : null}
		<RulesHint n={hidden} picked={state.rules} onShow={() => f.setState(withoutRules)} />
		{waits ? <WaitLine text={waitText} n={waiting} onShowAll={() => setShowsAll(true)} /> : <div className={bodyClass}>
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
				<tbody>{shown.slice(0, limit).map(r => <Row key={r.key} r={r} columns={columns} columnKey={columnKey} handlers={handlers}
					sources={idx?.sourceById}
					focused={r.key === focus} hasAction={Boolean(action)} pressable={Boolean(action?.active)} hidden={Boolean(action?.hidden?.(r))}
					active={Boolean(action?.active?.(r))} disabled={Boolean(action?.disabled?.(r))} label={action ? action.label(r) : null} />)}</tbody>
			</table>
			{limit < shown.length ? <p ref={end} className="flist__more small"><Spinner label={t("filter.loadingMore")} /></p> : null}
			{!shown.length ? <p className="muted small" style={{padding: 8}}>{emptyText || t("filter.none")}</p> : null}
		</div>
		{hasText ? <div className="flist__detail" ref={pane}>
			{focused ? <>
				{action && !pickOnShow && !action.hidden?.(focused) ? <div className="row mb">
					<button type="button" className={`btn btn-sm${action.active?.(focused) ? " btn-primary" : ""}`} disabled={action.disabled?.(focused)}
						onClick={() => action.onClick(focused)}>{action.label(focused)}</button>
				</div> : null}
				{renderDetail(focused)}
			</> : <p className="muted small">{t("filter.pickToRead")}</p>}
		</div> : null}
		</div>}
	</div>;
}

/** The filter groups with the one of the rules version, the state at the start, and the one of the preset. */
function useRulesGroups (rows, filters, preset, ruleset) {
	const t = useT();
	const ruleGroup = useMemo(() => rulesFilter(rows, t, ruleset), [rows, t, ruleset]);
	const groups = useMemo(() => [...ruleGroup, ...filters], [ruleGroup, filters]);
	const startState = useMemo(() => rulesDefault(ruleset), [ruleset]);
	const presetState = useMemo(() => (preset ? {...preset.state, ...startState} : null), [preset, startState]);
	return {groups, presetState, startState};
}

/** The number of filters that the user picked. The rules that the list starts with are no choice of the user. */
function userFilters (f, groups, ruleset) {
	const picked = Object.keys(f.state.rules || {});
	const atStart = groups.some(g => g.id === "rules") && picked.length === 1 && f.state.rules[ruleset] === "in";
	return f.count - (atStart ? 1 : 0);
}

/** Stands in place of the list until the user searches or wants to see all. */
function WaitLine ({text, n, onShowAll}) {
	const t = useT();
	return <p className="flist__wait small row">
		<span className="muted">{text}</span>
		<button type="button" className="btn btn-sm" onClick={onShowAll}>{t("filter.fill", {n})}</button>
	</p>;
}

const listBodyClass = ({hasText, detailBelow, hideList}) => [
	"flist__body", hasText ? "flist__body--split" : "", detailBelow ? "flist__body--below" : "", hideList ? "flist__body--solo" : ""
].filter(Boolean).join(" ");

/** How many entries only the rules filter hides from a search, or from a list without any entry. */
function useRulesHidden (rows, {search, state, modes, combine}, shown, waits) {
	return useMemo(() => (waits || (!search.trim() && shown.length)
		? 0
		: rulesHidden(rows, state, matcher({search, state, modes, combine}))), [rows, search, state, modes, combine, shown, waits]);
}

/** Tells the parent each new filter state, and the one at the start. */
function useReportedState (state, onState) {
	useEffect(() => {
		onState?.(state);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only a new state counts
	}, [state]);
}

function ResetButton ({show, onClick}) {
	const t = useT();
	return show ? <button type="button" className="btn" onClick={onClick}>{t("filter.resetShort")}</button> : null;
}

/** The line that says that `n` more entries are there under the other rules. */
export function RulesHint ({n, picked, onShow}) {
	const t = useT();
	if (!n) return null;
	return <p className="small row flist__rules" data-testid="rules-hint">
		<span className="muted">{t("filter.otherRules", {ruleset: otherRules(picked), n})}</span>
		<button type="button" className="btn btn-sm" onClick={onShow}>{t("filter.showOtherRules")}</button>
	</p>;
}

/** The source of a row: the short name of a homebrew source, cut with "…" when it is long. The title has the full name. */
function SourceText ({id, info}) {
	return <span className={`src-text ${sourceClass(info)}`} style={sourceStyle(info)}
		title={info?.name && info.name !== id ? `${info.name} (${id})` : id}>{info?.abbreviation || id}</span>;
}

/**
 * One row. The lists show every entry, which can be thousands, so a row renders again only when something of
 * its own changed. `handlers` is a ref with the current functions, so that it never causes a render.
 */
const Row = memo(function Row ({r, columns, handlers, sources, focused, hasAction, pressable, active, disabled, hidden, label}) {
	// A click anywhere in the row shows the entry, except on the action button. The name is a button for the keyboard.
	return <tr className={`${active ? "flist__row--on" : ""}${focused ? " flist__row--focus" : ""}`}
		onClick={e => !e.target.closest(".flist__action, .fav-star") && handlers.current.show(r)}>
		{columns.map((c, i) => <td key={c.id} className={`${c.className || ""} col-${c.id}`}>
			{i === 0 ? <>
				<button type="button" className="rd__ref flist__name">{r.cells?.[c.id] ?? r.name}</button>
				{r.marks}
				{r.sub ? <span className="flist__sub-inline small muted">{r.sub}</span> : null}
				{r.values?.source
					? <span className="flist__src-inline src-badge" title={String(r.values.source)}>
						{sources?.get(String(r.values.source).toLowerCase())?.abbreviation
							|| r.values.source}
					</span>
					: null}
			</> : c.id === "source" && r.cells?.[c.id]
				? <SourceText id={r.cells[c.id]} info={sources?.get(String(r.cells[c.id]).toLowerCase())} />
				: r.cells?.[c.id]}
		</td>)}
		{hasAction ? <td className="flist__action">
			{hidden ? null : <button type="button" className={`btn btn-sm${active ? " btn-primary" : ""}`} disabled={disabled}
				aria-pressed={pressable ? active : undefined} onClick={() => handlers.current.act(r)}>{label}</button>}
		</td> : null}
	</tr>;
}, (a, b) => a.r === b.r && a.sources === b.sources && a.columnKey === b.columnKey && a.focused === b.focused && a.active === b.active
	&& a.disabled === b.disabled
	&& a.label === b.label
	&& a.hidden === b.hidden
	&& a.hasAction === b.hasAction
	&& a.pressable === b.pressable);

// ---------------------------------------------------------------------------------------------
// Spell and item rows


// The keys of the tables in this file come from the data. `__proto__: null` keeps "constructor" and the like out.
export const SCHOOLS = {
	__proto__: null, A: "Abjuration", C: "Conjuration", D: "Divination", E: "Enchantment", V: "Evocation", I: "Illusion", N: "Necromancy", T: "Transmutation"
};

export function spellTime (sp) {
	const t0 = sp?.time?.[0];
	if (!t0) return "";
	const unit = {
		__proto__: null, action: "Action", bonus: "Bonus", reaction: "Reaction", minute: "min", hour: "h", round: "rnd", day: "day"
	}[t0.unit] || t0.unit;
	const number = t0.number || 1;
	return number === 1 && ["action", "bonus", "reaction"].includes(t0.unit) ? unit : `${number} ${unit}`;
}

/** Casting time in seconds-like units for sorting: bonus < reaction < action < minutes < hours. */
function spellTimeSort (sp) {
	const t0 = sp?.time?.[0];
	if (!t0) return 1e9;
	const n = Number(t0.number) || 1;
	const base = {__proto__: null, bonus: 1, reaction: 2, action: 3, round: 6, minute: 60, hour: 3600, day: 86400}[t0.unit] ?? 1e8;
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
		values: {level: String(sp.level), school: sp.school, source: sp.source, ...spellFilterValues(sp), ...extra.values},
		cells: {
			name: sp.name,
			level: sp.level === 0 ? "Cantrip" : sp.level,
			school: <span className={`school school--${sp.school}`}>{SCHOOLS[sp.school] || sp.school}</span>,
			time: spellTime(sp),
			range: spellRange(sp),
			tags: [conc ? "C" : "", ritual ? "R" : ""].filter(Boolean).join(" "),
			source: sp.source,
		},
		sort: {
			name: sp.name, level: sp.level, school: SCHOOLS[sp.school] || sp.school, time: spellTimeSort(sp), range: spellRangeSort(sp),
			tags: (conc ? 1 : 0) + (ritual ? 2 : 0), source: sp.source
		},
		entity: {kind: "spell", entity: sp},
		...extra.row,
	};
}

const sourceGroup = (rows, t) => choiceGroup(rows, "source", t("filter.source"));

/** The groups of the spell page of 5etools. The ones that few spells need start folded. */
export function spellFilterDefs (rows, t) {
	const group = (id, label, more) => choiceGroup(rows, id, t(label), more);
	const seen = new Set(rows.map(r => r.values.duration));
	const durations = DURATIONS.map((label, value) => ({value, label})).filter(o => seen.has(o.value));
	return [
		...group("level", "filter.level", {names: new Map([["0", t("filter.cantrip")]])}),
		...group("school", "filter.school", {names: new Map(Object.entries(SCHOOLS))}),
		...group("misc", "filter.componentsMisc", {order: SPELL_MISC_ORDER}),
		...group("time", "filter.castingTime", {order: TIME_ORDER}),
		...rangeGroup(rows, "duration", t("filter.duration"), {options: durations}),
		...group("range", "filter.range", {order: RANGE_ORDER}),
		...group("damage", "filter.damageType"),
		...group("save", "filter.savingThrow", {order: ABILITY_ORDER}),
		...group("condition", "filter.conditionInflicted"),
		...group("cls", "filter.class", {folded: true}),
		...group("area", "filter.area", {order: AREA_ORDER, folded: true}),
		...group("attack", "filter.spellAttack", {folded: true}),
		...group("check", "filter.abilityCheck", {order: ABILITY_ORDER, folded: true}),
		...group("creature", "filter.affectsCreature", {folded: true}),
		...sourceGroup(rows, t),
	];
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
	__proto__: null,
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
		values: {type, rarity, attune, source: it.source, rules: idx ? itemVersions(idx, it) : undefined, ...itemFilterValues(it, itemNames(idx))},
		cells: {
			name: it.name, type, rarity: rarity === "mundane" ? "" : rarity, cost: gp == null ? "" : <Money cp={Math.round(gp * 100)} />,
			weight: it.weight ? `${it.weight} lb.` : "", source: it.source
		},
		sort: {name: it.name, type, rarity: RARITY_ORDER.indexOf(rarity), cost: gp ?? -1, weight: Number(it.weight) || 0, source: it.source},
		entity: {kind: "item", entity: it},
	};
}

const RARITY_ORDER = ["mundane", "common", "uncommon", "rare", "very rare", "legendary", "artifact", "varies", "unknown", "unknown (magic)"];

/** A price in gp as text: below one gold piece in silver or copper. */
export function priceLabel (gp) {
	const cp = Math.round(gp * 100);
	return cp >= 100 || !cp ? `${(cp / 100).toLocaleString("en")} gp` : cp % 10 ? `${cp} cp` : `${cp / 10} sp`;
}

/** The groups of the item page of 5etools. A group shows only when the rows have a value for it. The ones that few items need start folded. */
export function itemFilterDefs (rows, t) {
	const group = (id, label, more) => choiceGroup(rows, id, t(label), more);
	const range = (id, label, more) => rangeGroup(rows, id, t(label), more);
	const feet = t("filter.unit.feet");
	return [
		...group("type", "filter.type"),
		...range("cost", "filter.cost", {unit: t("filter.unit.gp"), format: priceLabel}),
		...group("rarity", "filter.rarity", {order: RARITY_ORDER}),
		...group("attune", "filter.attunement", {names: new Map([["yes", t("common.yes")], ["no", t("common.no")]]), order: ["yes", "no"]}),
		...group("weapon", "filter.weapon", {order: ["Simple", "Martial", "Melee", "Ranged"]}),
		...group("property", "filter.property"),
		...group("mastery", "filter.mastery"),
		...group("damage", "filter.damageType"),
		...group("dice", "filter.damageDice"),
		...range("ac", "filter.ac"),
		...group("trait", "filter.trait", {order: ["Magic", "Mundane"]}),
		...range("weight", "filter.weight", {unit: t("filter.unit.pounds")}),
		...range("rangeNormal", "filter.rangeNormal", {unit: feet, folded: true}),
		...range("rangeLong", "filter.rangeLong", {unit: feet, folded: true}),
		...["bonus", "guard", "focus", "attuneBy", "recharge", "tier", "poison", "age"].flatMap(id => group(id, `filter.${id}`, {folded: true})),
		...sourceGroup(rows, t),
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

export function featRow (ft, key) {
	const cat = featCategoryName(ft.category);
	const pre = prerequisiteText(ft.prerequisite);
	return {
		key,
		name: ft.name,
		values: {category: cat || "—", source: ft.source, ...featFilterValues(ft)},
		cells: {name: ft.name, category: cat, prereq: pre, source: ft.source},
		sort: {name: ft.name, category: cat, prereq: pre, source: ft.source},
		entity: {kind: "feat", entity: ft},
	};
}

export function featFilterDefs (rows, t) {
	const group = (id, label, more) => choiceGroup(rows, id, t(label), more);
	return [
		...group("category", "filter.category"),
		...group("abilityBonus", "filter.abilityBonus", {order: ABILITY_ORDER}),
		...group("prereqLevel", "filter.prereqLevel"),
		...group("prereq", "filter.prerequisite", {order: [NO_PREREQUISITE]}),
		...group("benefit", "filter.benefit"),
		...group("guard", "filter.guard", {folded: true}),
		...sourceGroup(rows, t),
	];
}

/** A background in the list of the background features: the feature, and the background that it comes from. */
export function backgroundFeatureRow (bg, key, feature) {
	return {
		key,
		name: `${feature} \u00b7 ${bg.name}`,
		values: {source: bg.source},
		cells: {name: feature, background: bg.name, source: bg.source},
		sort: {name: feature, background: bg.name, source: bg.source},
		entity: {kind: "background", entity: bg},
	};
}

export function backgroundFeatureColumns (t) {
	return [
		{id: "name", label: t("filter.col.feature")},
		{id: "background", label: t("filter.col.background")},
		{id: "source", label: t("filter.col.source"), className: "hide-sm"},
	];
}

/** A subclass or a variant of a species. */
export function namedRow (ent, key, kind) {
	return {
		key,
		name: ent.name,
		values: {source: ent.source},
		cells: {name: ent.name, source: ent.source},
		sort: {name: ent.name, source: ent.source},
		entity: {kind, entity: ent},
	};
}

export function namedColumns (t) {
	return [
		{id: "name", label: t("filter.col.name")},
		{id: "source", label: t("filter.col.source")},
	];
}

export function sourceFilterDefs (rows, t) {
	return sourceGroup(rows, t);
}

export function featColumns (t) {
	return [
		{id: "name", label: t("filter.col.name")},
		{id: "category", label: t("filter.col.category"), className: "hide-sm"},
		{id: "prereq", label: t("filter.col.prerequisite")},
		{id: "source", label: t("filter.col.source"), className: "hide-sm"},
	];
}

const OPT_TYPES = {
	__proto__: null, EI: "Eldritch Invocation", MM: "Metamagic", "MV:B": "Maneuver", "MV:C2-UA": "Maneuver", AS: "Arcane Shot", "AS:V1-UA": "Arcane Shot",
	"AS:V2-UA": "Arcane Shot", "AI": "Artificer Infusion", ED: "Elemental Discipline", FS: "Fighting Style", "FS:F": "Fighting Style",
	"FS:B": "Fighting Style", "FS:P": "Fighting Style", "FS:R": "Fighting Style", PB: "Pact Boon", RN: "Rune", OTH: "Other"
};

export function optionalFeatureRow (of, key) {
	const pre = prerequisiteText(of.prerequisite);
	const type = (of._typeNames || of.featureType || []).map(x => OPT_TYPES[x] || x).filter((x, i, a) => a.indexOf(x) === i).join(", ");
	const lvl = (of.prerequisite || []).map(p => (typeof p.level === "object" ? p.level.level : p.level)).find(x => x != null);
	return {
		key,
		name: of.name,
		values: {type, source: of.source, level: lvl != null ? String(lvl) : "—", prereq: prerequisiteValues(of)},
		cells: {name: of.name, type, prereq: pre, source: of.source},
		sort: {name: of.name, type, prereq: lvl ?? 0, source: of.source},
		entity: {kind: "optionalfeature", entity: of},
	};
}

export function optionalFeatureFilterDefs (rows, t) {
	return [
		...choiceGroup(rows, "type", t("filter.type")),
		...choiceGroup(rows, "level", t("filter.levelPrereq"), {order: ["—"]}),
		...choiceGroup(rows, "prereq", t("filter.prerequisite"), {order: [NO_PREREQUISITE]}),
		...sourceGroup(rows, t),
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

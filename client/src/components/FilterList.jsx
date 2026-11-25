// A filterable, sortable list in the style of the 5etools list pages: a search box, filter buttons
// per category (click once to include, twice to exclude, three times to reset), sortable columns,
// and one action button per row (select, add, ...).
import {useMemo, useRef, useState} from "react";
import {useT} from "../i18n/index.js";

const PAGE = 150;

/**
 * rows:    [{key, name, values: {filterId: value | value[]}, cells: {columnId: node}, sort: {columnId: value}}]
 * columns: [{id, label, className}]  (the first column is the name)
 * filters: [{id, label, options: [{value, label}]}]
 * action:  {label(row), active(row), disabled(row), onClick(row)}
 */
export function FilterList ({rows, columns, filters = [], action, onShow, renderDetail, initialSort = "name", header = null, emptyText, detailBelow = false}) {
	const t = useT();
	const pane = useRef(null);
	const [focus, setFocus] = useState(null);
	const focused = focus ? rows.find(r => r.key === focus) : null;
	// The detail pane shows beside the list when the list is wide enough (CSS container query).
	// On narrow screens it is hidden, and the row opens in the popover instead.
	const show = r => {
		const visible = renderDetail && pane.current && getComputedStyle(pane.current).display !== "none";
		setFocus(r.key);
		if (!visible) onShow?.(r);
	};
	const [q, setQ] = useState("");
	const [state, setState] = useState({}); // filterId -> {value: "in" | "out"}
	// "-modified" sorts by "modified", newest first.
	const [sort, setSort] = useState(initialSort.startsWith("-") ? {id: initialSort.slice(1), dir: -1} : {id: initialSort, dir: 1});
	const [limit, setLimit] = useState(PAGE);
	const [showFilters, setShowFilters] = useState(false);
	const activeCount = Object.values(state).reduce((a, m) => a + Object.keys(m).length, 0);

	const shown = useMemo(() => {
		const needle = q.trim().toLowerCase();
		const out = rows.filter(r => {
			if (needle && !r.name.toLowerCase().includes(needle)) return false;
			for (const [fid, m] of Object.entries(state)) {
				const entries = Object.entries(m);
				if (!entries.length) continue;
				const raw = r.values?.[fid];
				const vals = (Array.isArray(raw) ? raw : raw == null ? [] : [raw]).map(String);
				const inc = entries.filter(([, s]) => s === "in").map(([v]) => v);
				const exc = entries.filter(([, s]) => s === "out").map(([v]) => v);
				if (inc.length && !inc.some(v => vals.includes(v))) return false;
				if (exc.some(v => vals.includes(v))) return false;
			}
			return true;
		});
		const key = r => r.sort?.[sort.id] ?? (sort.id === "name" ? r.name : "");
		out.sort((a, b) => {
			const x = key(a);
			const y = key(b);
			const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
			return (c || a.name.localeCompare(b.name)) * sort.dir;
		});
		return out;
	}, [rows, q, state, sort]);

	const cycle = (fid, value) => setState(s => {
		const m = {...(s[fid] || {})};
		const cur = m[value];
		if (!cur) m[value] = "in";
		else if (cur === "in") m[value] = "out";
		else delete m[value];
		return {...s, [fid]: m};
	});

	return <div className="flist">
		<div className="flist__bar">
			<input type="search" placeholder={t("common.search")} value={q} onChange={e => {
				setQ(e.target.value);
				setLimit(PAGE);
			}} aria-label={t("common.search")} />
			{filters.length ? <button type="button" className={`btn btn-sm${showFilters ? " active" : ""}`} aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
				{t("filter.filters")}{activeCount ? ` (${activeCount})` : ""}
			</button> : null}
			{activeCount ? <button type="button" className="btn btn-sm" onClick={() => setState({})}>{t("filter.reset")}</button> : null}
			<span className="small muted">{t("filter.count", {n: shown.length, total: rows.length})}</span>
			{header}
		</div>
		{showFilters ? <div className="flist__filters">
			<p className="small muted">{t("filter.help")}</p>
			{filters.map(f => <div key={f.id} className="flist__group">
				<div className="flist__group-label">{f.label}</div>
				<div className="flist__chips">{f.options.map(o => {
					const st = state[f.id]?.[String(o.value)];
					return <button key={o.value} type="button" className={`fchip${st === "in" ? " fchip--in" : st === "out" ? " fchip--out" : ""}`}
						aria-pressed={st === "in" ? "true" : st === "out" ? "mixed" : "false"} title={st === "out" ? t("filter.excluded") : st === "in" ? t("filter.included") : ""}
						onClick={() => cycle(f.id, String(o.value))}>{st === "out" ? "− " : ""}{o.label}</button>;
				})}</div>
			</div>)}
		</div> : null}
		<div className={`flist__body${renderDetail ? " flist__body--split" : ""}${detailBelow ? " flist__body--below" : ""}`}>
		<div className="flist__table-wrap">
			<table className="table flist__table">
				<thead><tr>
					{columns.map(c => <th key={c.id} className={c.className || ""}>
						<button type="button" className="flist__sort" onClick={() => setSort(s => ({id: c.id, dir: s.id === c.id ? -s.dir : 1}))}>
							{c.label}{sort.id === c.id ? (sort.dir > 0 ? " ▲" : " ▼") : ""}
						</button>
					</th>)}
					{action ? <th /> : null}
				</tr></thead>
				<tbody>{shown.slice(0, limit).map(r => {
					const active = action?.active?.(r);
					return <tr key={r.key} className={`${active ? "flist__row--on" : ""}${r.key === focus ? " flist__row--focus" : ""}`}>
						{columns.map((c, i) => <td key={c.id} className={c.className || ""}>
							{i === 0 ? <>
								<button type="button" className="rd__ref flist__name" onClick={() => show(r)}>{r.cells?.[c.id] ?? r.name}</button>
								{r.values?.source ? <span className="flist__src-inline src-badge">{r.values.source}</span> : null}
							</> : r.cells?.[c.id]}
						</td>)}
						{action ? <td className="flist__action">
							<button type="button" className={`btn btn-sm${active ? " btn-primary" : ""}`} disabled={action.disabled?.(r)} aria-pressed={action.active ? Boolean(active) : undefined} onClick={() => action.onClick(r)}>{action.label(r)}</button>
						</td> : null}
					</tr>;
				})}</tbody>
			</table>
			{!shown.length ? <p className="muted small" style={{padding: 8}}>{emptyText || t("filter.none")}</p> : null}
		</div>
		{renderDetail ? <div className="flist__detail" ref={pane}>
			{focused ? <>
				{action ? <div className="row mb">
					<button type="button" className={`btn btn-sm${action.active?.(focused) ? " btn-primary" : ""}`} disabled={action.disabled?.(focused)} onClick={() => action.onClick(focused)}>{action.label(focused)}</button>
				</div> : null}
				{renderDetail(focused)}
			</> : <p className="muted small">{t("filter.pickToRead")}</p>}
		</div> : null}
		</div>
		{shown.length > limit ? <button type="button" className="btn btn-sm mt" onClick={() => setLimit(limit + PAGE)}>{t("filter.more", {n: shown.length - limit})}</button> : null}
	</div>;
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
		values: {level: String(sp.level), school: sp.school, source: sp.source, conc: conc ? "yes" : "no", ritual: ritual ? "yes" : "no", ...extra.values},
		cells: {
			name: sp.name,
			level: sp.level === 0 ? "Cantrip" : sp.level,
			school: SCHOOLS[sp.school] || sp.school,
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
	return [
		{id: "level", label: t("filter.level"), options: levels.map(l => ({value: l, label: l === "0" ? t("filter.cantrip") : l}))},
		{id: "school", label: t("filter.school"), options: schools.map(s => ({value: s, label: SCHOOLS[s] || s}))},
		{id: "conc", label: t("filter.concentration"), options: [{value: "yes", label: t("common.yes")}, {value: "no", label: t("common.no")}]},
		{id: "ritual", label: t("filter.ritual"), options: [{value: "yes", label: t("common.yes")}, {value: "no", label: t("common.no")}]},
		{id: "source", label: t("filter.source"), options: sources.map(s => ({value: s, label: s}))},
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

export function itemRow (it, key) {
	const rarity = it.rarity && it.rarity !== "none" ? it.rarity : "mundane";
	const attune = it.reqAttune ? "yes" : "no";
	const type = itemTypeLabel(it);
	const gp = priceGp(it);
	return {
		key,
		name: it.name,
		values: {type, rarity, attune, source: it.source},
		cells: {name: it.name, type, rarity: rarity === "mundane" ? "" : rarity, cost: gp == null ? "" : `${gp} gp`, weight: it.weight ? `${it.weight} lb.` : "", source: it.source},
		sort: {name: it.name, type, rarity: RARITY_ORDER.indexOf(rarity), cost: gp ?? -1, weight: Number(it.weight) || 0, source: it.source},
		entity: {kind: "item", entity: it},
	};
}

const RARITY_ORDER = ["mundane", "common", "uncommon", "rare", "very rare", "legendary", "artifact", "varies", "unknown", "unknown (magic)"];

export function itemFilterDefs (rows, t) {
	const types = [...new Set(rows.map(r => r.values.type))].sort();
	const rarities = [...new Set(rows.map(r => r.values.rarity))].sort((a, b) => RARITY_ORDER.indexOf(a) - RARITY_ORDER.indexOf(b));
	const sources = [...new Set(rows.map(r => r.values.source))].sort();
	return [
		{id: "type", label: t("filter.type"), options: types.map(x => ({value: x, label: x}))},
		{id: "rarity", label: t("filter.rarity"), options: rarities.map(x => ({value: x, label: x}))},
		{id: "attune", label: t("filter.attunement"), options: [{value: "yes", label: t("common.yes")}, {value: "no", label: t("common.no")}]},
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
		if (p.other) parts.push(p.other);
		if (p.otherSummary?.entry) parts.push(p.otherSummary.entry);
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
		values: {category: cat || "—", source: ft.source, prereq: pre ? "yes" : "no"},
		cells: {name: ft.name, category: cat, prereq: pre, source: ft.source},
		sort: {name: ft.name, category: cat, prereq: pre, source: ft.source},
		entity: {kind: "feat", entity: ft},
	};
}

export function featFilterDefs (rows, t) {
	const cats = [...new Set(rows.map(r => r.values.category))].sort();
	const sources = [...new Set(rows.map(r => r.values.source))].sort();
	return [
		...(cats.length > 1 ? [{id: "category", label: t("filter.category"), options: cats.map(x => ({value: x, label: x}))}] : []),
		{id: "prereq", label: t("filter.prerequisite"), options: [{value: "yes", label: t("common.yes")}, {value: "no", label: t("common.no")}]},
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
	const type = (of.featureType || []).map(x => OPT_TYPES[x] || x).filter((x, i, a) => a.indexOf(x) === i).join(", ");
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

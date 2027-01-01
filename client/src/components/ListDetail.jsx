// 5etools-style list page: searchable/filterable list on the left, detail on the right.
import {useEffect, useId, useMemo, useRef, useState} from "react";
import {SourceBadge, DiceButton, Icon} from "./ui.jsx";
import {CompareDialog, startColumns} from "./Compare.jsx";
import {FilterButton, FilterPills, useFilters} from "./Filters.jsx";
import {useT} from "../i18n/index.js";
import {rowMatches} from "../lib/filter-logic.js";
import {cryptoRandInt} from "@shared/dice.js";

/** The names of the columns. A screen reader gets the values with each entry, so it skips this line. */
function ColumnHead ({valueLabel}) {
	const t = useT();
	return <div className="ld__head" aria-hidden="true">
		<span>{t("common.name")}</span>
		{valueLabel ? <span className="ld__value">{valueLabel}</span> : null}
		<span className="src-badge">{t("common.source")}</span>
	</div>;
}

/**
 * items: [{key, name, source, values, meta?, value?, disabled?, older?}]. `values` has the values for `filters`, see `useFilters`.
 * `meta` is a note beside the name. `value` has a column of its own, which `valueLabel` names.
 * renderDetail(item) -> element; chosenKey highlights the chosen item; onChoose(key)
 * entityOf(key) -> {kind, entity} for the window that compares entries side by side.
 * A list with `older` entries hides them behind a check box.
 * `onMark` gets {name, select, compare, keep} while the shown entry is not the chosen one, and null otherwise. `keep` is
 * {name, click} of the entry that is chosen, or null when nothing is chosen: `onKeep` closes the list. The page has the
 * buttons for them in its bar, so that they are in view also below a long text.
 */
export function ListDetail ({items, chosenKey, onChoose, renderDetail, filters, emptyText, listLabel, entityOf, valueLabel, onMark, onKeep}) {
	const t = useT();
	const uid = useId();
	const rowsRef = useRef(null);
	const rowId = key => `${uid}-${String(key).replace(/[^a-z0-9]+/gi, "-")}`;
	// Choosing the entry that is already chosen would reset its decisions (subclass, custom name, ...).
	const choose = key => {
		const it = items.find(i => i.key === key);
		if (!it || it.disabled || key === chosenKey) return;
		onChoose(key);
	};
	const [q, setQ] = useState("");
	const [sel, setSel] = useState(chosenKey || null);
	const f = useFilters(filters);
	const [comparing, setComparing] = useState(false);
	const [withOlder, setWithOlder] = useState(false);
	const older = items.filter(i => i.older && i.key !== chosenKey).length;
	const comparable = useMemo(() => items.map(i => ({key: i.key, label: i.name, source: i.source})), [items]);
	const shown = useMemo(() => {
		const needle = q.trim().toLowerCase();
		return items.filter(i => (!needle || i.name.toLowerCase().includes(needle)) && rowMatches(i, f.state, f.modes, f.combine)
			&& (withOlder || !i.older || i.key === chosenKey));
	}, [items, q, f.state, f.modes, f.combine, withOlder, chosenKey]);
	const current = items.find(i => i.key === sel) || items.find(i => i.key === chosenKey) || null;
	const latest = useRef(null);
	latest.current = {choose, onKeep};
	const canCompare = items.length > 1;
	const markedKey = current && !current.disabled && current.key !== chosenKey ? current.key : null;
	const markedName = markedKey == null ? "" : current.name;
	const chosenName = items.find(i => i.key === chosenKey)?.name;
	useEffect(() => {
		if (markedKey == null) return undefined;
		onMark({
			name: markedName, select: () => latest.current.choose(markedKey), compare: canCompare ? () => setComparing(true) : null,
			keep: chosenName ? {name: chosenName, click: () => latest.current.onKeep()} : null
		});
		return () => onMark(null);
	}, [onMark, markedKey, markedName, canCompare, chosenName]);
	return <div className="ld" data-open={!chosenKey ? "true" : undefined}>
		<div className="ld__list">
			<div className="ld__filters">
				<FilterButton f={f} shown={shown.length} />
				<div className="flist__search">
					<span className="flist__search-icon"><Icon name="search" size={15} /></span>
					<input type="search" placeholder={t("common.search")} value={q} onChange={e => setQ(e.target.value)} aria-label={t("common.search")} />
					<span className="flist__count" title={t("filter.count", {n: shown.length, total: items.length})}>{shown.length}/{items.length}</span>
				</div>
				<DiceButton onClick={() => {
					const pool = shown.filter(i => !i.disabled);
					if (!pool.length) return;
					const it = pool[cryptoRandInt(pool.length) - 1];
					setSel(it.key);
					onChoose(it.key);
				}} />
				{f.count ? <button type="button" className="btn btn-sm" onClick={() => f.reset()}>{t("filter.resetShort")}</button> : null}
				<FilterPills f={f} />
				{older ? <label className="row small ld__older">
					<input type="checkbox" checked={withOlder} onChange={e => setWithOlder(e.target.checked)} />{" "}
					{t("builder.olderPrints", {n: older})}
				</label> : null}
			</div>
			<div className={`ld__rows${valueLabel ? " ld__rows--value" : ""}`} role="listbox" ref={rowsRef} tabIndex={0}
				aria-label={listLabel || t("common.list")}
				aria-activedescendant={shown.some(i => i.key === sel) ? rowId(sel) : undefined}
				onKeyDown={e => {
					// The arrow keys, or j and k as on 5etools, move through the list. Enter chooses the highlighted entry.
					const ix = shown.findIndex(i => i.key === sel);
					let next;
					if (e.altKey || e.ctrlKey || e.metaKey) return;
					if (e.key === "ArrowDown" || e.key === "j") next = shown[Math.min(shown.length - 1, ix + 1)];
					else if (e.key === "ArrowUp" || e.key === "k") next = shown[Math.max(0, ix - 1)];
					else if (e.key === "Home") next = shown[0];
					else if (e.key === "End") next = shown[shown.length - 1];
					else if (e.key === "Enter" && sel) {
						e.preventDefault();
						choose(sel);
						return;
					} else return;
					e.preventDefault();
					if (!next) return;
					setSel(next.key);
					document.getElementById(rowId(next.key))?.scrollIntoView({block: "nearest"});
				}}>
				{shown.length ? <ColumnHead valueLabel={valueLabel} /> : null}
				{shown.length ? shown.map(i => <div key={i.key} id={rowId(i.key)} role="option" aria-selected={i.key === sel}
					className={`ld__row${i.key === sel ? " selected" : ""}${i.key === chosenKey ? " chosen" : ""}`} onClick={() => setSel(i.key)}
					onDoubleClick={() => choose(i.key)}>
					<span className="ld__main">
						<span className="ld__name">{i.name}</span>
						{i.meta ? <span className="ld__meta" title={i.meta}>{i.meta}</span> : null}
					</span>
					{valueLabel ? <span className="ld__value">{i.value}</span> : null}
					<SourceBadge source={i.source} />
				</div>) : <div className="ld__empty">{emptyText || t("filter.none")}</div>}
			</div>
		</div>
		<div className="ld__detail">
			{current ? renderDetail(current) : <div className="ld__empty">{emptyText || t("filter.pickToRead")}</div>}
		</div>
		{comparing && current ? <CompareDialog title={`${t("compare.button")}: ${listLabel}`} options={comparable}
			start={startColumns(comparable, current.key, chosenKey)} chosen={chosenKey ? [chosenKey] : []} entityOf={entityOf} onChoose={choose}
			onClose={() => setComparing(false)} /> : null}
	</div>;
}

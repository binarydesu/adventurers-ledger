// 5etools-style list page: searchable/filterable list on the left, detail on the right.
import {useEffect, useId, useMemo, useRef, useState} from "react";
import {SourceBadge, DiceButton} from "./ui.jsx";
import {CompareButton} from "./Compare.jsx";
import {useT} from "../i18n/index.js";
import {useApp} from "../lib/app.jsx";
import {sourceText} from "../lib/source-text.js";
import {cryptoRandInt} from "@shared/dice.js";

/**
 * items: [{key, name, source, meta?, group?, disabled?}]
 * renderDetail(item) -> element; chosenKey highlights the chosen item; onChoose(key)
 * entityOf(key) -> {kind, entity} adds a button that compares entries side by side.
 * A list with `older` entries hides them behind a check box.
 * `onMark` gets {name, select} while the shown entry is not the chosen one, and null otherwise.
 */
export function ListDetail ({items, chosenKey, onChoose, renderDetail, filters, emptyText, chooseLabel, extraFilter, listLabel, entityOf, onMark}) {
	const t = useT();
	const {idx} = useApp();
	const uid = useId();
	const rowsRef = useRef(null);
	const rowId = key => `${uid}-${String(key).replace(/[^a-z0-9]+/gi, "-")}`;
	// Choosing the entry that is already chosen would reset its decisions (subclass, custom name, ...).
	const choose = key => {
		const it = items.find(i => i.key === key);
		if (!it || it.disabled || key === chosenKey) return;
		onChoose?.(key);
	};
	const [q, setQ] = useState("");
	const [sel, setSel] = useState(chosenKey || null);
	const [src, setSrc] = useState("");
	const [withOlder, setWithOlder] = useState(false);
	const older = items.filter(i => i.older && i.key !== chosenKey).length;
	const sources = useMemo(() => [...new Set(items.map(i => i.source))].sort(), [items]);
	const comparable = useMemo(() => items.map(i => ({key: i.key, label: i.name, source: i.source})), [items]);
	const shown = useMemo(() => {
		const needle = q.trim().toLowerCase();
		return items.filter(i => (!needle || i.name.toLowerCase().includes(needle)) && (!src || i.source === src) && (!extraFilter || extraFilter(i)) && (withOlder || !i.older || i.key === chosenKey));
	}, [items, q, src, extraFilter, withOlder, chosenKey]);
	const current = items.find(i => i.key === sel) || items.find(i => i.key === chosenKey) || null;
	const latest = useRef(choose);
	latest.current = choose;
	const markedKey = current && !current.disabled && current.key !== chosenKey ? current.key : null;
	const markedName = markedKey == null ? "" : current.name;
	useEffect(() => {
		if (!onMark || markedKey == null) return undefined;
		onMark({name: markedName, select: () => latest.current(markedKey)});
		return () => onMark(null);
	}, [onMark, markedKey, markedName]);
	return <div className="ld" data-open={onMark && !chosenKey ? "true" : undefined}>
		<div className="ld__list">
			<div className="ld__filters">
				<input type="search" placeholder={t("common.search")} value={q} onChange={e => setQ(e.target.value)} aria-label={t("common.search")} />
				{sources.length > 1 ? <select value={src} onChange={e => setSrc(e.target.value)} aria-label={t("common.source")}>
					<option value="">{t("common.source")}: {t("common.all")}</option>
					{sources.map(s => <option key={s} value={s}>{sourceText(idx, s)}</option>)}
				</select> : null}
				{filters}
				{onChoose ? <DiceButton onClick={() => {
					const pool = shown.filter(i => !i.disabled);
					if (!pool.length) return;
					const it = pool[cryptoRandInt(pool.length) - 1];
					setSel(it.key);
					onChoose(it.key);
				}} /> : null}
				{older ? <label className="row small ld__older"><input type="checkbox" checked={withOlder} onChange={e => setWithOlder(e.target.checked)} /> {t("builder.olderPrints", {n: older})}</label> : null}
			</div>
			<div className="ld__rows" role="listbox" ref={rowsRef} tabIndex={0} aria-label={listLabel || t("common.list")}
				aria-activedescendant={shown.some(i => i.key === sel) ? rowId(sel) : undefined}
				onKeyDown={e => {
					// Arrow keys move through the list, Enter chooses the highlighted entry.
					const ix = shown.findIndex(i => i.key === sel);
					let next = null;
					if (e.key === "ArrowDown") next = shown[Math.min(shown.length - 1, ix + 1)];
					else if (e.key === "ArrowUp") next = shown[Math.max(0, ix - 1)];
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
				{shown.length ? shown.map(i => <div key={i.key} id={rowId(i.key)} role="option" aria-selected={i.key === sel} className={`ld__row${i.key === sel ? " selected" : ""}${i.key === chosenKey ? " chosen" : ""}`} onClick={() => setSel(i.key)} onDoubleClick={() => choose(i.key)}>
					<span className="ld__name">{i.name}</span>
					{i.meta ? <span className="ld__meta" title={i.meta}>{i.meta}</span> : null}
					<SourceBadge source={i.source} />
				</div>) : <div className="ld__empty">{emptyText || t("common.none")}</div>}
			</div>
		</div>
		<div className="ld__detail">
			{current ? <>
				{onChoose ? <div className="row mb">
					<button className="btn btn-primary ld__choose" disabled={current.key === chosenKey || current.disabled} onClick={() => choose(current.key)}>{current.key === chosenKey ? t("builder.chosen") : (chooseLabel || t("common.select"))}</button>
					{entityOf ? <CompareButton title={listLabel} options={comparable} current={current.key} chosen={chosenKey ? [chosenKey] : []} entityOf={entityOf} onChoose={choose} /> : null}
				</div> : null}
				{renderDetail(current)}
			</> : <div className="ld__empty">{emptyText}</div>}
		</div>
	</div>;
}

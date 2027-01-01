// Compare entries side by side: species, variants, classes, subclasses, feats and other options.
import {useMemo, useState} from "react";
import {useT} from "../i18n/index.js";
import {sourceText} from "../lib/source-text.js";
import {useApp} from "../lib/app.jsx";
import {compareRows, partsOf} from "../lib/compare.js";
import {Entries, RenderString} from "./Entries.jsx";
import {EntityImage, entityFacts} from "./EntityView.jsx";
import {Modal} from "./ui.jsx";

const narrow = () => window.innerWidth < 700;

/** The first columns: the current entry, then the chosen one if there is another, or the next ones of the list. */
export function startColumns (options, current, chosen = null) {
	if (chosen && chosen !== current && options.some(o => o.key === chosen)) return [current, chosen];
	const max = options.length === 3 && !narrow() ? 3 : 2;
	const at = Math.max(0, options.findIndex(o => o.key === current));
	return [...options.slice(at), ...options.slice(0, at)].slice(0, max).map(o => o.key);
}

/** One cell of the table. A fact is a short text, a part has entries. */
function cellContent (cell, list, column) {
	if (cell == null) return <span className="muted">{"—"}</span>;
	if (list === "facts") return <RenderString str={String(cell)} />;
	return <Entries entries={cell} ctx={{label: column.entity?.name}} />;
}

/** options: [{key, label, source}]. entityOf(key) gives {kind, entity}. */
export function CompareDialog ({title, options, start, chosen = [], entityOf, onChoose, onClose}) {
	const t = useT();
	const {idx} = useApp();
	const [keys, setKeys] = useState(start);
	const [onlyDifferent, setOnlyDifferent] = useState(true);
	const columns = useMemo(() => keys.map(key => {
		const {kind, entity} = entityOf(key) || {};
		return {key, kind, entity, facts: entity ? entityFacts(kind, entity, t, idx).facts : [], parts: partsOf(idx, kind, entity)};
	}), [keys, idx, entityOf, t]);
	const rows = useMemo(() => compareRows(columns), [columns]);
	const hidden = [...rows.facts, ...rows.parts].filter(r => r.equal).length;
	const shown = list => (onlyDifferent && columns.length > 1 ? list.filter(r => !r.equal) : list);
	const set = (i, key) => setKeys(keys.map((k, j) => (j === i ? key : k)));
	const max = narrow() ? 2 : 4;
	const free = options.find(o => !keys.includes(o.key));
	const heading = r => (r.title.level != null ? t("compare.level", {n: r.title.level}) : r.title.text ? t("compare.text") : r.title.name);
	return <Modal title={title} onClose={onClose} variant="compare" footer={<>
		{columns.length > 1 && hidden ? <label className="row small">
			<input type="checkbox" checked={onlyDifferent} onChange={e => setOnlyDifferent(e.target.checked)} />{" "}
			{t("compare.onlyDifferent", {n: hidden})}
		</label> : null}
		<span className="grow" />
		{free && keys.length < max ? <button type="button" className="btn" onClick={() => setKeys([...keys, free.key])}>{t("compare.add")}</button> : null}
		<button type="button" className="btn" onClick={onClose}>{t("common.close")}</button>
	</>}>
		<table className="compare" style={{"--columns": columns.length}}>
			<thead><tr>{columns.map((c, i) => <th key={i} scope="col">
				<span className="compare__pick">
					<select value={c.key} aria-label={t("compare.column", {n: i + 1})} onChange={e => set(i, e.target.value)}>
						{options.map(o => <option key={o.key} value={o.key} disabled={o.key !== c.key && keys.includes(o.key)}>
							{o.label}
							{o.source ? ` (${sourceText(idx, o.source)})` : ""}
						</option>)}
					</select>
					{columns.length > 2 ? <button type="button" className="btn btn-sm" aria-label={t("compare.remove", {n: i + 1})}
						onClick={() => setKeys(keys.filter((_, j) => j !== i))}>{"✕"}</button> : null}
				</span>
				{onChoose ? <button type="button" className={`btn btn-sm${chosen.includes(c.key) ? "" : " btn-primary"}`} disabled={chosen.includes(c.key)}
					onClick={() => {
						onChoose(c.key);
						onClose();
					}}>{chosen.includes(c.key) ? t("builder.chosen") : t("common.select")}</button> : null}
			</th>)}</tr></thead>
			<tbody>
				{columns.some(c => c.entity) ? <tr className="compare__pictures">{columns.map((c, i) => <td key={i}>
					<EntityImage kind={c.kind} entity={c.entity} />
				</td>)}</tr> : null}
				{[["facts", shown(rows.facts)], ["parts", shown(rows.parts)]].map(([name, list]) => list.map(r => [
					<tr key={`${name}${r.key}h`} className="compare__label"><th colSpan={columns.length} scope="colgroup">{heading(r)}</th></tr>,
					<tr key={`${name}${r.key}`}>{r.cells.map((cell, i) => <td key={i}>{cellContent(cell, name, columns[i])}</td>)}</tr>,
				]))}
			</tbody>
		</table>
		{!shown(rows.facts).length && !shown(rows.parts).length ? <p className="muted">{t("compare.same")}</p> : null}
	</Modal>;
}

/** The button with its window. Without two entries to compare it shows nothing. */
export function CompareButton ({title, options, current, chosen, entityOf, onChoose}) {
	const t = useT();
	const [open, setOpen] = useState(false);
	if (options.length < 2) return null;
	return <>
		<button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>{t("compare.button")}</button>
		{open ? <CompareDialog title={`${t("compare.button")}: ${title}`} options={options} start={startColumns(options, current)} chosen={chosen}
			entityOf={entityOf} onChoose={onChoose} onClose={() => setOpen(false)} /> : null}
	</>;
}

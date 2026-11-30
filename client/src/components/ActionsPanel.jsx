// The "Actions" box of the Main tab: what the features of a character let it do with an action, a bonus action or a
// reaction. The app reads this from the rule texts, so the owner can hide a row and add one by hand.
import {useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {ACTION_TYPES, addAction, featureId, hideAction, showAction} from "@shared/engine/actions.js";

/** The heading under which the sheet lists a feature: its class, its subclass, "Species: Dwarf" and so on. */
export function originGroup (origin, t) {
	const o = origin || {};
	if (o.type === "class" || o.type === "subclass") return o.name;
	if (o.type === "species" || o.type === "background") return `${t(`origin.${o.type}`)}: ${o.name}`;
	if (o.type === "feat") return t("sheet.feats");
	if (o.type === "optionalfeature") return o.pool || t("sheet.options");
	return t("sheet.otherFeatures");
}

/** Where a row comes from, short: "Monk's Focus · Monk 2" for a named part, or "Rogue 3". */
function rowOrigin (row, t) {
	const o = row.origin || {};
	const base = o.type === "class" || o.type === "subclass" ? `${o.name} ${o.level}` : o.type === "feat" ? t("sheet.actions.feat") : o.type === "optionalfeature" ? o.pool || t("sheet.options") : o.name;
	return [row.from, base].filter(Boolean).join(" · ");
}

function AddRow ({features, onAdd}) {
	const t = useT();
	const [picked, setPicked] = useState("");
	const [type, setType] = useState("bonus");
	// Each feature once, under the same headings as on the Features tab.
	const groups = new Map();
	const seen = new Set();
	for (const f of features) {
		const id = featureId(f);
		if (!f.name || seen.has(id)) continue;
		seen.add(id);
		const label = originGroup(f.origin, t);
		if (!groups.has(label)) groups.set(label, []);
		groups.get(label).push({id, name: f.name});
	}
	return <div className="row mt actions-add">
		<select className="actions-add__feature" aria-label={t("sheet.actions.addFeature")} value={picked} onChange={e => setPicked(e.target.value)}>
			<option value="">{t("sheet.actions.pickFeature")}</option>
			{[...groups.entries()].map(([label, list]) => <optgroup key={label} label={label}>{list.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>)}
		</select>
		<select aria-label={t("sheet.actions.addType")} value={type} onChange={e => setType(e.target.value)}>
			{ACTION_TYPES.map(k => <option key={k} value={k}>{t(`sheet.actionType.${k}`)}</option>)}
		</select>
		<button type="button" className="btn btn-sm" disabled={!picked} onClick={() => {
			onAdd(picked, type);
			setPicked("");
		}}>{t("common.add")}</button>
	</div>;
}

/** `update` is null in a read-only view. */
export function ActionsPanel ({char, sheet, features, update}) {
	const t = useT();
	const {setPopover} = useApp();
	const [editing, setEditing] = useState(false);
	const {rows, hidden} = sheet.actions;
	if (!features.length) return null;
	const edit = editing && Boolean(update);
	const groups = ACTION_TYPES.map(type => [type, rows.filter(row => row.type === type)]).filter(([, list]) => list.length);
	return <div className="panel actions-panel">
		<div className="panel__head"><h3 className="panel__title">{t("sheet.actions")}</h3>
			{update ? <button type="button" className="btn btn-sm no-print" aria-pressed={editing} title={t("sheet.actions.editHelp")} onClick={() => setEditing(!editing)}>{t(editing ? "common.done" : "common.edit")}</button> : null}
		</div>
		<div className="panel__body">
			{edit ? <p className="small muted actions-panel__note">{t("sheet.actions.note")}</p> : null}
			{groups.length ? <table className={`table action-cols${edit ? " action-cols--edit" : ""}`}>
				<colgroup><col className="attack-cols__name" /><col />{edit ? <col className="action-cols__tool" /> : null}</colgroup>
				{groups.map(([type, list]) => <tbody key={type}>
					<tr className="action-cols__group"><th scope="rowgroup" colSpan={edit ? 3 : 2}>{t(`sheet.actionType.${type}`)}</th></tr>
					{list.map(row => <tr key={row.id}>
						<td><button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={() => setPopover({kind: "feature", entity: {name: row.name, source: row.source, entries: row.entries}})}><b>{row.name}</b> <span className="small muted">ⓘ</span></button></td>
						<td className="small muted">{rowOrigin(row, t)}</td>
						{edit ? <td><button type="button" className="btn btn-xs" aria-label={t(row.manual ? "sheet.actions.removeOf" : "sheet.actions.hideOf", {name: row.name})} onClick={() => update(hideAction(char, row))}>{t(row.manual ? "common.remove" : "sheet.actions.hide")}</button></td> : null}
					</tr>)}
				</tbody>)}
			</table> : <p className="small muted">{t(update ? "sheet.actions.noneEdit" : "sheet.actions.none")}</p>}
			{edit ? <>
				<AddRow features={features} onAdd={(id, type) => update(addAction(char, id, type))} />
				{hidden.length ? <div className="row mt small actions-hidden" role="group" aria-label={t("sheet.actions.hidden")}>
					<span>{t("sheet.actions.hidden")}:</span>
					{hidden.map(row => <button key={row.id} type="button" className="chip" aria-label={t("sheet.actions.showOf", {name: row.name})} title={t("sheet.actions.showOf", {name: row.name})} onClick={() => update(showAction(char, row.id))}>{`↺ ${row.name} · ${t(`sheet.actionType.${row.type}`)}`}</button>)}
				</div> : null}
			</> : null}
		</div>
	</div>;
}

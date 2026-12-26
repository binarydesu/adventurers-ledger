// The "Actions" box of the Main tab: what a character can do with an action, a bonus action or a reaction. The rules
// are in @shared/engine/actions.js. The app reads features and items from their texts, so the owner can hide a row
// and add one by hand.
import {useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {spellLevelLabel} from "../lib/format.js";
import {Icon} from "./ui.jsx";
import {Counter} from "./Counter.jsx";
import {CastDialog, useCast} from "./CastDialog.jsx";
import {ACTION_TYPES, actionItems, addAction, featureId, hideAction, showAction} from "@shared/engine/actions.js";
import {TURN_ACTIONS} from "@shared/used-actions.js";
import {setSpent, spentUses, usesLeft} from "@shared/engine/counters.js";

/** The heading under which the sheet lists a feature: its class, its subclass, "Species: Dwarf" and so on. */
export function originGroup (origin, t) {
	const o = origin || {};
	if (o.type === "class" || o.type === "subclass") return o.name;
	if (o.type === "species" || o.type === "background") return `${t(`origin.${o.type}`)}: ${o.name}`;
	if (o.type === "feat") return t("sheet.feats");
	if (o.type === "optionalfeature") return o.pool || t("sheet.options");
	if (o.type === "item") return t("sheet.actions.items");
	return t("sheet.otherFeatures");
}

/** Where a row comes from, short: "Monk's Focus · Monk 2" for a named part, "Item", or "1st-level spell · Cleric". */
function rowOrigin (row, t) {
	const o = row.origin || {};
	if (row.spell) {
		const level = row.spell.level ? t("sheet.actions.spellLevel", {level: spellLevelLabel(row.spell.level)}) : spellLevelLabel(0);
		return [level, o.name || (o.fromType ? t(`sheet.fromType.${o.fromType}`) : ""), row.spell.when].filter(Boolean).join(" · ");
	}
	const base = o.type === "class" || o.type === "subclass" ? `${o.name} ${o.level}` : o.type === "feat" ? t("sheet.actions.feat") : o.type === "optionalfeature" ? o.pool || t("sheet.options") : o.type === "item" ? t("sheet.actions.item") : o.name;
	return [row.from, base].filter(Boolean).join(" · ");
}

/** The counters of the resources that a row uses. A shared pool has the same counter in every row that spends it. */
function Uses ({row, resources, state, setState}) {
	const t = useT();
	// The counter of the row itself needs no name: "Lay on Hands (pool)" in the row of Lay on Hands, or the charges
	// of a wand in the row of a spell that the wand gives, which names the wand already. Two equal items need names.
	// Beside another counter it needs its name too: a free use next to a pool looks like one more of the pool.
	const ofRow = name => name.toLowerCase().replace(/\s*\(.*\)$/, "") === row.name.toLowerCase();
	const single = resources.filter(r => ofRow(r.name)).length === 1;
	const sameName = name => single && ofRow(name);
	const named = name => !(sameName(name) && resources.length === 1) && !(row.spell && name === row.origin.name);
	return resources.map(r => <span key={r.id} className="action-use">
		{named(r.name) ? <span className="small muted">{r.name}</span> : null}
		{r.unlimited ? <span className="small">{t("sheet.unlimited")}</span>
			: setState ? <Counter max={r.max} used={spentUses(state, r)} label={sameName(r.name) ? t("sheet.actions.usesOwn", {name: row.name}) : t("sheet.actions.usesOf", {pool: r.name, name: row.name})} onSet={n => setState(s => {
				setSpent(s, r, n);
			})} />
				: <span className="small">{usesLeft(state, r)} / {r.max}</span>}
	</span>);
}

function AddRow ({sources, onAdd}) {
	const t = useT();
	const [picked, setPicked] = useState("");
	const [type, setType] = useState("bonus");
	// Each feature and item once, under the same headings as on the Features tab.
	const groups = new Map();
	const seen = new Set();
	for (const f of sources) {
		const id = featureId(f);
		if (!f.name || seen.has(id)) continue;
		seen.add(id);
		const label = originGroup(f.origin, t);
		if (!groups.has(label)) groups.set(label, []);
		groups.get(label).push({id, name: f.label || f.name});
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

/** One shape for each type of action, so that the groups differ also without their color. */
const TYPE_SHAPES = {
	action: <circle cx="8" cy="8" r="6" fill="currentColor" />,
	bonus: <path d="M8 2 15 14H1Z" fill="currentColor" />,
	reaction: <path d="M3 8a5 5 0 1 0 2-4M5 1v3.5h3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />,
	other: <path d="M8 1.5 14.5 8 8 14.5 1.5 8Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />,
};
const TypeIcon = ({type}) => <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false">{TYPE_SHAPES[type]}</svg>;

/** What the player used in this turn. It only reminds: a used action does not lock a row. */
function UsedActions ({turn}) {
	const t = useT();
	return <div className="actions-used no-print">
		<span className="actions-used__set" role="group" aria-label={t("sheet.actions.used")} title={t("sheet.actions.usedHelp")}>
			<span className="small muted" aria-hidden="true">{t("sheet.actions.used")}:</span>
			<span className="actions-used__switches">{TURN_ACTIONS.map(type => {
				const used = turn.used.includes(type);
				return <button key={type} type="button" className={`btn btn-sm actions-used__one actions-used__one--${type}${used ? " active" : ""}`} aria-pressed={used} onClick={() => turn.toggle(type)}>{used ? <Icon name="check" size={14} /> : <TypeIcon type={type} />} {t(`sheet.actionType.${type}`)}</button>;
			})}</span>
		</span>
		<button type="button" className="btn btn-sm" title={t("sheet.actions.newTurnHelp")} onClick={turn.clear}>{t("sheet.actions.newTurn")}</button>
	</div>;
}

/**
 * `update` is null in a read-only view. `canEditState` allows counters and casts, as for the owner and the DM. `turn` is
 * what the player used in this turn (useUsedActions). Without it, the switches do not show.
 */
export function ActionsPanel ({char, sheet, features, update, setState, canEditState, turn = null, roll, modeOf, idx}) {
	const t = useT();
	const {setPopover} = useApp();
	const [editing, setEditing] = useState(false);
	const casting = useCast({char, sheet, idx, setState});
	const {rows, hidden} = sheet.actions;
	if (!features.length && !rows.length) return null;
	const edit = editing && Boolean(update);
	const groups = ACTION_TYPES.map(type => ({type, list: rows.filter(row => row.type === type), standard: sheet.standardActions.filter(a => a.type === type)}))
		.filter(g => g.list.length || g.standard.length);
	const resourcesOf = row => (row.uses || []).map(id => sheet.resources.find(r => r.id === id)).filter(Boolean);
	const showUses = rows.some(row => row.uses?.length || (row.spell && canEditState));
	const columns = 2 + (showUses ? 1 : 0) + (edit ? 1 : 0);
	const classBox = row => sheet.spellcasting.classes.find(b => b.classKey === row.spell.classKey) || null;
	const show = row => {
		if (row.spell) return setPopover({kind: "spell", entity: idx.spells.get(row.spell.key)});
		setPopover({kind: "feature", entity: {name: row.name, source: row.source, entries: row.entries}});
	};
	return <div className="panel actions-panel">
		<div className="panel__head"><h3 className="panel__title">{t("sheet.actions")}</h3>
			{update ? <button type="button" className="btn btn-sm no-print" aria-pressed={editing} title={t("sheet.actions.editHelp")} onClick={() => setEditing(!editing)}>{t(editing ? "common.done" : "common.edit")}</button> : null}
		</div>
		<div className="panel__body">
			{turn ? <UsedActions turn={turn} /> : null}
			{edit ? <p className="small muted actions-panel__note">{t("sheet.actions.note")}</p> : null}
			{rows.length ? null : <p className="small muted">{t(update ? "sheet.actions.noneEdit" : "sheet.actions.none")}</p>}
			{groups.length ? <table className={`table action-cols${showUses ? " action-cols--uses" : ""}${edit ? " action-cols--edit" : ""}`}>
				<colgroup><col className="attack-cols__name" /><col />{showUses ? <col className="action-cols__uses" /> : null}{edit ? <col className="action-cols__tool" /> : null}</colgroup>
				{groups.map(({type, list, standard}) => <tbody key={type} className={`action-cols__type action-cols__type--${type}`}>
					<tr className="action-cols__group"><th scope="rowgroup" colSpan={columns}><span className="action-cols__title"><TypeIcon type={type} /> {t(`sheet.actionType.${type}`)}</span></th></tr>
					{list.map(row => <tr key={row.id} className="action-cols__row">
						<td><button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={() => show(row)}><b>{row.name}</b> <span className="small muted">ⓘ</span></button></td>
						<td className="small muted">{rowOrigin(row, t)}</td>
						{showUses ? <td className="action-cols__use">{row.uses?.length || (row.spell && canEditState) ? <div className="action-cols__box">
							{row.uses?.length ? <Uses row={row} resources={resourcesOf(row)} state={char.state} setState={canEditState ? setState : null} /> : null}
							{row.spell && canEditState ? <button type="button" className="btn btn-xs" aria-haspopup="dialog" aria-label={t("cast.title", {spell: row.name})} onClick={() => casting.open(row.spell.row, classBox(row))}>{t("cast.button")}</button> : null}
						</div> : null}</td> : null}
						{edit ? <td className="action-cols__hide"><button type="button" className="btn btn-xs" aria-label={t(row.manual ? "sheet.actions.removeOf" : "sheet.actions.hideOf", {name: row.name})} onClick={() => update(hideAction(char, row))}>{t(row.manual ? "common.remove" : "sheet.actions.hide")}</button></td> : null}
					</tr>)}
					{standard.length ? <tr className="action-cols__standard"><td colSpan={columns}><div className="chips">
						<span className="small muted">{t("sheet.actions.standard")}</span>
						{standard.map(a => <button key={a.id} type="button" className="chip" onClick={() => setPopover({kind: "feature", entity: {name: a.name, source: a.source, entries: a.entries}})}>{a.name}</button>)}
					</div></td></tr> : null}
				</tbody>)}
			</table> : null}
			{edit ? <>
				<AddRow sources={[...features, ...actionItems(sheet.inventory, char.ruleset)]} onAdd={(id, type) => update(addAction(char, id, type))} />
				{hidden.length ? <div className="row mt small actions-hidden" role="group" aria-label={t("sheet.actions.hidden")}>
					<span>{t("sheet.actions.hidden")}:</span>
					{hidden.map(row => <button key={row.id} type="button" className="chip" aria-label={t("sheet.actions.showOf", {name: row.name})} title={t("sheet.actions.showOf", {name: row.name})} onClick={() => update(showAction(char, row.id))}>{`↺ ${row.name} · ${t(`sheet.actionType.${row.type}`)}`}</button>)}
				</div> : null}
			</> : null}
		</div>
		{casting.cast ? <CastDialog key={casting.cast.open} cast={casting.cast} char={char} sheet={sheet} idx={idx} setState={setState} roll={roll} modeOf={modeOf} onClose={casting.close} /> : null}
	</div>;
}

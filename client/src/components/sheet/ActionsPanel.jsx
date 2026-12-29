// The "Actions" box of the Main tab: the weapons, the spells and the features that a character uses with an action, a
// bonus action or a reaction. The rules are in @shared/engine/actions.js, and the rows are in ActionRows.jsx. The app
// reads features and items from their texts, so the owner can hide a row and add one by hand.
import {useMemo, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {spellLevelLabel} from "../../lib/format.js";
import {ClassDice, FeatureRow, MoreSpells, SpellRow, WeaponRow, originGroup} from "./ActionRows.jsx";
import {Icon} from "../ui.jsx";
import {CastDialog, useCast} from "./CastDialog.jsx";
import {EffectLine} from "./Effects.jsx";
import {SlotLine} from "./SpellSlots.jsx";
import {ACTION_TYPES, actionItems, addAction, attackRows, featureId, hideAction, showAction, spellValues, splitStandard} from "@shared/engine/actions.js";
import {TURN_ACTIONS} from "@shared/used-actions.js";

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

/** From this number of spell rows in a group, buttons for the levels make the list short. */
const LONG_LIST = 11;

/**
 * The spells of one group: a row for each spell that has a value to show, and one line for the others. A long list has
 * buttons for the spell levels in its head.
 */
function SpellPart ({list, columns, rowProps, moreProps}) {
	const t = useT();
	const [level, setLevel] = useState(null);
	const levels = [...new Set(list.map(x => x.sp.level))];
	const long = levels.length > 1 && list.filter(x => x.values.row).length >= LONG_LIST;
	const shown = long && levels.includes(level) ? list.filter(x => x.sp.level === level) : list;
	const [rows, more] = [shown.filter(x => x.values.row), shown.filter(x => !x.values.row)];
	const button = (value, label) => <button key={label} type="button" className={`btn btn-xs${(shown === list ? null : level) === value ? " active" : ""}`} aria-pressed={(shown === list ? null : level) === value} onClick={() => setLevel(value)}>{label}</button>;
	return <>
		<Part name={t("sheet.actions.spells")} columns={columns}>
			{long ? <span className="action-cols__levels" role="group" aria-label={t("sheet.actions.levels")}>{button(null, t("common.all"))}{levels.map(n => button(n, n ? spellLevelLabel(n) : t("sheet.cantrips")))}</span> : null}
		</Part>
		{rows.map(x => <SpellRow key={x.row.id} {...x} {...rowProps(x.row)} />)}
		{more.length ? <tr className="action-cols__standard"><td colSpan={columns}><MoreSpells list={more} {...moreProps} /></td></tr> : null}
	</>;
}

const Part = ({name, columns, children = null}) => <tr className="action-cols__part"><th scope="rowgroup" colSpan={columns}><span className="action-cols__head">{name}{children}</span></th></tr>;

/** The standard actions of a group. The rare ones show after a click. */
function StandardActions ({list}) {
	const t = useT();
	const {setPopover} = useApp();
	const [open, setOpen] = useState(false);
	const {common, more} = list;
	return <div className="chips">
		<span className="small muted">{t("sheet.actions.standard")}</span>
		{[...common, ...(open ? more : [])].map(a => <button key={a.id} type="button" className="chip" onClick={() => setPopover({kind: "feature", entity: {name: a.name, source: a.source, entries: a.entries}})}>{a.name}</button>)}
		{more.length ? <button type="button" className="chip chip--more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t("sheet.actions.fewer") : t("sheet.actions.more", {n: more.length})}</button> : null}
	</div>;
}

/**
 * `update` and `change` are null in a read-only view. `canEditState` allows counters and casts, as for the owner and the
 * DM. `turn` is what the player used in this turn (useUsedActions). Without it, the switches do not show. `attacks` has
 * the rolls of the attacks, which the favorites use too.
 */
export function ActionsPanel ({char, sheet, features, attacks, update, change, setState, canEditState, turn = null, roll, modeOf, idx}) {
	const t = useT();
	const [editing, setEditing] = useState(false);
	const casting = useCast({char, sheet, idx, setState});
	const weapons = useMemo(() => attackRows(sheet.attacks, char.actionList), [sheet.attacks, char.actionList]);
	const spells = useMemo(() => new Map(sheet.actions.rows.filter(row => row.spell).map(row => {
		const sp = idx.spells.get(row.spell.key);
		return [row.id, {row, sp, values: spellValues(sp, row.spell.row, {characterLevel: sheet.totalLevel, mod: sheet.mod})}];
	})), [sheet, idx]);
	const {rows} = sheet.actions;
	const hidden = [...weapons.hidden, ...sheet.actions.hidden];
	const edit = editing && Boolean(update);
	const groups = ACTION_TYPES.map(type => {
		const list = rows.filter(row => row.type === type);
		const of = {type, weapons: type === "action" ? weapons.rows : [], dice: type === "action" && sheet.classDice.length > 0, spells: list.filter(row => row.spell).map(row => spells.get(row.id)), features: list.filter(row => !row.spell)};
		return {...of, standard: splitStandard(sheet.standardActions.filter(a => a.type === type), {weapons: of.weapons.length > 0, spells: of.spells.length > 0})};
	}).filter(g => g.weapons.length || g.dice || g.spells.length || g.features.length || g.standard.common.length);
	const resourcesOf = row => (row.uses || []).map(id => sheet.resources.find(r => r.id === id)).filter(Boolean);
	const showEnd = rows.some(row => (row.spell ? canEditState && spells.get(row.id).values.row : row.uses?.length));
	const columns = 4 + (showEnd ? 1 : 0) + (edit ? 1 : 0);
	const hideButton = row => (edit ? <td className="action-cols__hide"><button type="button" className="btn btn-xs" aria-label={t(row.manual ? "sheet.actions.removeOf" : "sheet.actions.hideOf", {name: row.name})} onClick={() => update(hideAction(char, row))}>{t(row.manual ? "common.remove" : "sheet.actions.hide")}</button></td> : null);
	const state = {state: char.state, setState: canEditState ? setState : null};
	const cast = canEditState ? row => casting.open(row.spell.row, sheet.spellcasting.classes.find(b => b.classKey === row.spell.classKey) || null) : null;
	const manyClasses = sheet.spellcasting.classes.length > 1;
	const spellProps = {
		columns,
		rowProps: row => ({...state, manyClasses, resources: resourcesOf(row), onCast: cast && (() => cast(row)), roll, modeOf, mods: sheet.rollMods, showEnd, hide: hideButton(row)}),
		moreProps: {state: char.state, manyClasses, resourcesOf, onCast: cast, onHide: edit ? row => update(hideAction(char, row)) : null},
	};
	return <div className="panel actions-panel">
		<div className="panel__head"><h3 className="panel__title">{t("sheet.actions")}</h3>
			{update ? <button type="button" className="btn btn-sm no-print" aria-pressed={editing} title={t("sheet.actions.editHelp")} onClick={() => setEditing(!editing)}>{t(editing ? "common.done" : "common.edit")}</button> : null}
		</div>
		<div className="panel__body">
			{turn ? <UsedActions turn={turn} /> : null}
			<EffectLine char={char} sheet={sheet} idx={idx} update={update} setState={state.setState} />
			<SlotLine casting={sheet.spellcasting} {...state} />
			{edit ? <p className="small muted actions-panel__note">{t("sheet.actions.note")}</p> : null}
			{rows.length || weapons.rows.length ? null : <p className="small muted">{t(update ? "sheet.actions.noneEdit" : "sheet.actions.none")}</p>}
			{groups.length ? <table className={`table action-cols${showEnd ? " action-cols--uses" : ""}${edit ? " action-cols--edit" : ""}`}>
				<colgroup><col className="attack-cols__name" /><col className="attack-cols__hit" /><col /><col className="action-cols__reach" />{showEnd ? <col className="action-cols__uses" /> : null}{edit ? <col className="action-cols__tool" /> : null}</colgroup>
				{groups.map(g => <tbody key={g.type} className={`action-cols__type action-cols__type--${g.type}`}>
					<tr className="action-cols__group"><th scope="rowgroup" colSpan={columns}><span className="action-cols__title"><TypeIcon type={g.type} /> <span className="grow">{t(`sheet.actionType.${g.type}`)}</span>{g.type === "action" ? <span className="small action-cols__count">{t("sheet.attacksPerAction", {n: sheet.attacksPerAction})}</span> : null}</span></th></tr>
					{g.weapons.length || g.dice ? <Part name={t("sheet.actions.weapons")} columns={columns} /> : null}
					{g.weapons.map(row => <WeaponRow key={row.id} a={row.attack} sheet={sheet} features={features} idx={idx} attacks={attacks} change={change} showEnd={showEnd} hide={hideButton(row)} />)}
					{g.dice ? <tr className="action-cols__standard"><td colSpan={columns}><ClassDice sheet={sheet} roll={roll} /></td></tr> : null}
					{g.spells.length ? <SpellPart list={g.spells} {...spellProps} /> : null}
					{g.features.length ? <Part name={t(g.features.some(row => row.origin?.type === "item") ? "sheet.actions.featuresItems" : "sheet.actions.features")} columns={columns} /> : null}
					{g.features.map(row => <FeatureRow key={row.id} row={row} resources={resourcesOf(row)} {...state} showEnd={showEnd} hide={hideButton(row)} />)}
					{g.standard.common.length ? <tr className="action-cols__standard"><td colSpan={columns}><StandardActions list={g.standard} /></td></tr> : null}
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

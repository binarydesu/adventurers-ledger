// The "Actions" box of the Main tab: the weapons, the spells and the features that a character uses with an action, a
// bonus action or a reaction. The rules are in @shared/engine/actions.js, and the rows are in ActionRows.jsx. The app
// reads features and items from their texts, so the owner chooses in the dialog of ActionPicker.jsx what stands in the
// main list and what is a small button below it.
import {useMemo, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {spellLevelLabel} from "../../lib/format.js";
import {
	ClassDice, FeatureChips, FeatureRow, HitDamage,
	PartLabel, shownHitDamage, SpellChips, SpellPreview, SpellRow, WeaponChips, WeaponRow,
} from "./ActionRows.jsx";
import {Icon} from "../ui.jsx";
import {stateOfRow} from "./States.jsx";
import {CastDialog, useCast} from "./CastDialog.jsx";
import {ActionPicker} from "./ActionPicker.jsx";
import {SlotLine} from "./SpellSlots.jsx";
import {ACTION_TYPES, attackCount, attackRows, pickWeapon, spellValues, splitStandard, splitTimed} from "@shared/engine/actions.js";
import {timeText} from "@shared/engine/attack-time.js";
import {TURN_ACTIONS} from "@shared/used-actions.js";

/** One shape for each type of action, so that the groups differ also without their color. */
const TYPE_SHAPES = {
	action: <circle cx="8" cy="8" r="6" fill="currentColor" />,
	bonus: <path d="M8 2 15 14H1Z" fill="currentColor" />,
	reaction: <path d="M3 8a5 5 0 1 0 2-4M5 1v3.5h3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />,
	other: <path d="M8 1.5 14.5 8 8 14.5 1.5 8Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />,
};
const TypeIcon = ({type}) => <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false">{TYPE_SHAPES[type]}</svg>;

/**
 * The names of the value columns, once in each group. The first column has the to-hit value of an attack or the save of a
 * spell. The styles hide the line in a group without such values.
 */
function ColumnLabels ({showEnd}) {
	const t = useT();
	return <tr className="action-cols__labels">
		<td />
		<th scope="col">{t("sheet.actions.hitOrDc")}</th>
		<th scope="col">{t("sheet.damage")}</th>
		<th scope="col">{t("sheet.range")}</th>
		{showEnd ? <td /> : null}
	</tr>;
}

/** What the player used in this turn. It only reminds: a used action does not lock a row. */
function UsedActions ({turn}) {
	const t = useT();
	return <div className="actions-used no-print">
		<span className="actions-used__set" role="group" aria-label={t("sheet.actions.used")} title={t("sheet.actions.usedHelp")}>
			<span className="small muted" aria-hidden="true">{t("sheet.actions.used")}:</span>
			<span className="actions-used__switches">{TURN_ACTIONS.map(type => {
				const used = turn.used.includes(type);
				return <button key={type} type="button" className={`btn btn-sm actions-used__one actions-used__one--${type}${used ? " active" : ""}`}
					aria-pressed={used} onClick={() => turn.toggle(type)}>
					{used ? <Icon name="check" size={14} /> : <TypeIcon type={type} />}{" "}
					{t(`sheet.actionType.${type}`)}
				</button>;
			})}</span>
		</span>
		<button type="button" className="btn btn-sm" title={t("sheet.actions.newTurnHelp")} onClick={turn.clear}>{t("sheet.actions.newTurn")}</button>
	</div>;
}

/**
 * One part of a group: its rows, and below them the small buttons `more`. Without a row, the name of the part and the
 * buttons share one line, so that no empty heading stands above them. `head` is a control beside the name.
 */
function Part ({part, name = part, icon, columns, head = null, rows, more}) {
	const t = useT();
	if (!rows && !more) return null;
	return <>
		{rows ? <tr className="action-cols__part">
			<th scope="rowgroup" colSpan={columns}>
				<span className="action-cols__head"><PartLabel icon={icon}>{t(`sheet.actions.${name}`)}</PartLabel>{head}</span>
			</th>
		</tr> : null}
		{rows}
		{more ? <tr className="action-cols__line">
			<td colSpan={columns}>
				<div className="chips" data-more={part}>
					<PartLabel icon={icon}>{rows ? t(`sheet.actions.more.${part}`) : `${t(`sheet.actions.${name}`)}:`}</PartLabel>
					{more}
				</div>
			</td>
		</tr> : null}
	</>;
}

/**
 * The attacks that exist only for a time, such as claws during a rage. They show after a click on their line. It names the
 * time, or "Situational" when they have different times. Each row names its own time too.
 */
function TimedWeapons ({group, columns, children}) {
	const t = useT();
	const [open, setOpen] = useState(false);
	const {when, rows} = group;
	return <>
		<tr className="action-cols__line action-cols__timed">
			<td colSpan={columns}>
				<button type="button" className="chip chip--more" aria-expanded={open} onClick={() => setOpen(!open)}>
					{open ? "▾" : "▸"} <b>{when ? timeText(when, t) : t("sheet.actions.situational")}:</b> {rows.map(row => row.name).join(", ")}
				</button>
			</td>
		</tr>
		{open ? children : null}
	</>;
}

/** The spells of one group. Rows with more than one spell level have buttons for the levels in their head. */
function SpellPart ({list, more, columns, rowProps, moreProps}) {
	const t = useT();
	const [level, setLevel] = useState(null);
	const levels = [...new Set([...list, ...more].map(x => x.sp.level))].sort((a, b) => a - b);
	const choice = levels.length > 1 && list.length > 0;
	const only = choice && levels.includes(level) ? level : null;
	const [rows, chips] = [list, more].map(spells => (only === null ? spells : spells.filter(x => x.sp.level === only)));
	const button = (value, label) => <button key={label} type="button" className={`btn btn-xs${only === value ? " active" : ""}`} aria-pressed={only === value}
		onClick={() => setLevel(value)}>{label}</button>;
	const buttons = choice ? <span className="action-cols__levels" role="group" aria-label={t("sheet.actions.levels")}>
		{button(null, t("common.all"))}
		{levels.map(n => button(n, n ? spellLevelLabel(n) : t("sheet.cantrips")))}
	</span> : null;
	return <Part part="spells" icon="book" columns={columns} head={buttons}
		rows={rows.length || choice ? rows.map(x => <SpellRow key={x.row.id} {...x} {...rowProps(x.row)} />) : null}
		more={chips.length ? <SpellChips list={chips} {...moreProps} /> : null} />;
}

/** The standard actions of a group. The rare ones show after a click. */
function StandardActions ({list}) {
	const t = useT();
	const {setPopover} = useApp();
	const [open, setOpen] = useState(false);
	const {common, more} = list;
	return <div className="chips">
		<PartLabel icon="list">{t("sheet.actions.standard")}</PartLabel>
		{[...common, ...(open ? more : [])].map(a => <button key={a.id} type="button" className="chip"
			onClick={() => setPopover({kind: "feature", entity: {name: a.name, source: a.source, entries: a.entries}})}>{a.name}</button>)}
		{more.length ? <button type="button" className="chip chip--more" aria-expanded={open} onClick={() => setOpen(!open)}>{open
			? t("sheet.actions.fewer")
			: t("sheet.actions.more", {n: more.length})}</button> : null}
	</div>;
}

/**
 * `update` and `change` are null in a read-only view. `canEditState` allows counters and casts, as for the owner and the
 * DM. `turn` is what the player used in this turn (useUsedActions). Without it, the switches do not show. `attacks` has
 * the rolls of the attacks.
 */
export function ActionsPanel ({char, sheet, features, attacks, update, change, setState, canEditState, turn = null, roll, modeOf, idx}) {
	const t = useT();
	const [picker, setPicker] = useState(false);
	const [preview, setPreview] = useState(null); // {row, sp} of a small button for a spell
	const casting = useCast({char, sheet, idx, setState});
	const weapons = useMemo(() => attackRows(sheet.attacks, char.actionList), [sheet.attacks, char.actionList]);
	const spells = useMemo(() => new Map([...sheet.actions.rows, ...sheet.actions.more].filter(row => row.spell).map(row => {
		const sp = idx.spells.get(row.spell.key);
		return [row.id, {row, sp, values: spellValues(sp, row.spell.row, {characterLevel: sheet.totalLevel, mod: sheet.mod, hitDice: sheet.hitDice})}];
	})), [sheet, idx]);
	const {rows, more} = sheet.actions;
	const groups = ACTION_TYPES.map(type => {
		const [list, small] = [rows, more].map(x => x.filter(row => row.type === type));
		const spellsOf = x => x.filter(row => row.spell).map(row => spells.get(row.id));
		const featuresOf = x => x.filter(row => !row.spell);
		const {always, timed} = splitTimed(weapons.rows.filter(row => row.type === type));
		const of = {
			type, dice: type === "action" && sheet.classDice.length > 0, hits: type === "action" && shownHitDamage(sheet).length > 0,
			weapons: always, timed, moreWeapons: weapons.more.filter(row => row.type === type),
			spells: spellsOf(list), moreSpells: spellsOf(small), features: featuresOf(list), moreFeatures: featuresOf(small),
		};
		return {
			...of,
			standard: splitStandard(sheet.standardActions.filter(a => a.type === type), {
				weapons: of.weapons.length + of.moreWeapons.length > 0 || Boolean(of.timed),
				spells: of.spells.length + of.moreSpells.length > 0,
				secondWeapon: of.weapons.some(row => row.attack.isOffhand),
			})
		};
	}).filter(g => g.dice || g.hits || g.timed || g.standard.common.length || [
		g.weapons, g.moreWeapons, g.spells, g.moreSpells, g.features, g.moreFeatures,
	].some(x => x.length));
	const resourcesOf = row => (row.uses || []).map(id => sheet.resources.find(r => r.id === id)).filter(Boolean);
	const potionOf = row => (change && row.itemId && sheet.inventory.find(it => it.id === row.itemId)) || null;
	const showEnd = rows.some(row => (row.spell ? canEditState : row.uses?.length || potionOf(row) || (canEditState && stateOfRow(sheet, row))));
	const columns = 4 + (showEnd ? 1 : 0);
	const state = {state: char.state, setState: canEditState ? setState : null};
	const cast = canEditState ? row => casting.open(row.spell.row, sheet.spellcasting.classes.find(b => b.classKey === row.spell.classKey) || null) : null;
	const pick = update ? (row, id) => update(pickWeapon(char, row, id)) : null;
	const manyClasses = sheet.spellcasting.classes.length > 1;
	const spellProps = {
		columns,
		rowProps: row => ({...state, manyClasses, resources: resourcesOf(row), onCast: cast && (() => cast(row)), roll, modeOf, mods: sheet.rollMods, attacks,
			spellCritical: sheet.spellCritical, showEnd}),
		moreProps: {state: char.state, manyClasses, resourcesOf, onShow: setPreview},
	};
	const weaponProps = {sheet, features, idx, attacks, change, showEnd};
	const weaponRow = row => <WeaponRow key={row.id} a={row.attack} {...weaponProps} />;
	return <div className="panel actions-panel">
		<div className="panel__head"><h3 className="panel__title">{t("sheet.actions")}</h3>
			{update ? <button type="button" className="btn btn-sm no-print" aria-haspopup="dialog" title={t("sheet.actions.editHelp")}
				onClick={() => setPicker(true)}>{t("sheet.actions.choose")}</button> : null}
		</div>
		<div className="panel__body">
			{turn ? <UsedActions turn={turn} /> : null}
			<SlotLine casting={sheet.spellcasting} {...state} />
			{rows.length || more.length || weapons.rows.length || weapons.more.length ? null : <p className="small muted">
				{t(update ? "sheet.actions.noneEdit" : "sheet.actions.none")}
			</p>}
			{groups.length ? <table className={`table action-cols${showEnd ? " action-cols--uses" : ""}`}>
				<colgroup>
					<col className="attack-cols__name" />
					<col className="attack-cols__hit" />
					<col />
					<col className="action-cols__reach" />
					{showEnd ? <col className="action-cols__uses" /> : null}
				</colgroup>
				{groups.map(g => <tbody key={g.type} className={`action-cols__type action-cols__type--${g.type}`}>
					<tr className="action-cols__group">
						<th scope="rowgroup" colSpan={columns}>
							<span className="action-cols__title">
								<TypeIcon type={g.type} />{" "}
								<span className="grow">{t(`sheet.actionType.${g.type}`)}</span>
								{g.type === "action"
									? <span className="small action-cols__count">{attackCount(sheet, t)}</span>
									: null}
							</span>
						</th>
					</tr>
					<ColumnLabels showEnd={showEnd} />
					<Part part="weapons" icon="sword" columns={columns}
						more={g.moreWeapons.length ? <WeaponChips list={g.moreWeapons} sheet={sheet} features={features} idx={idx} /> : null}
						rows={g.weapons.length || g.timed || g.dice || g.hits ? <>
							{g.weapons.map(weaponRow)}
							{g.timed ? <TimedWeapons group={g.timed} columns={columns}>{g.timed.rows.map(weaponRow)}</TimedWeapons> : null}
							{g.dice ? <tr className="action-cols__line"><td colSpan={columns}>
								<ClassDice sheet={sheet} roll={roll} attacks={attacks} />
							</td></tr> : null}
							{g.hits ? <tr className="action-cols__line"><td colSpan={columns}>
								<HitDamage sheet={sheet} roll={roll} attacks={attacks} />
							</td></tr> : null}
						</> : null} />
					<SpellPart list={g.spells} more={g.moreSpells} {...spellProps} />
					<Part part="features" name={[...g.features, ...g.moreFeatures].some(row => row.origin?.type === "item") ? "featuresItems" : "features"}
						icon="medal" columns={columns}
						rows={g.features.length ? g.features.map(row => <FeatureRow key={row.id} row={row} resources={resourcesOf(row)} {...state}
							potion={potionOf(row)} sheet={sheet} attacks={attacks} roll={roll} change={change} onPick={pick} showEnd={showEnd} />) : null}
						more={g.moreFeatures.length ? <FeatureChips list={g.moreFeatures} resourcesOf={resourcesOf}
							state={char.state} sheet={sheet} /> : null} />
					{g.standard.common.length ? <tr className="action-cols__line"><td colSpan={columns}><StandardActions list={g.standard} /></td></tr> : null}
				</tbody>)}
			</table> : null}
		</div>
		{picker && update ? <ActionPicker char={char} sheet={sheet} features={features} update={update} onClose={() => setPicker(false)} /> : null}
		{preview ? <SpellPreview sp={preview.sp} onClose={() => setPreview(null)} onCast={cast && (() => {
			setPreview(null);
			cast(preview.row);
		})} /> : null}
		{casting.cast ? <CastDialog key={casting.cast.open} cast={casting.cast} char={char} sheet={sheet} idx={idx} setState={setState} roll={roll}
			attacks={attacks} modeOf={modeOf} onDone={casting.finish} onClose={casting.close} /> : null}
	</div>;
}

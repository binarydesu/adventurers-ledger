// The "Effects" box of the Main tab: effects such as "Blessed" that the player makes once and switches on and off.
// The rules are in @shared/engine/roll-mods.js. The switches are play state, so the DM can use them too.
import {useState} from "react";
import {useT} from "../i18n/index.js";
import {Icon, Modal} from "./ui.jsx";
import {displayName, fmtMod} from "@shared/util.js";
import {LIMITS} from "@shared/character.js";
import {abilitiesOf} from "@shared/engine/more-abilities.js";
import {newItemId} from "@shared/engine/equipment.js";
import {EFFECT_DICE_RE, isRollTarget} from "@shared/engine/roll-mods.js";

/** What a bonus can change for a character, in groups for a list. */
export const targetsOf = sheet => [
	["effects.group.rolls", ["attack", "damage", "spellAttack", "check", "save", "initiative"]],
	["effects.group.numbers", ["ac", "hp", "speed", "spellDc", "passive.perception"]],
	["sheet.saves", abilitiesOf(sheet).map(a => `save.${a}`)],
	["effects.group.abilities", abilitiesOf(sheet).map(a => `ability.${a}`)],
	["sheet.skills", Object.keys(sheet.skills).map(s => `skill.${s}`)],
];

/** The name of such a value for the player. */
export function targetLabel (t, target) {
	const [kind, of] = target.split(".");
	if (kind === "save" && of) return t("effects.target.saveOf", {ability: t(`ability.${of}`)});
	if (kind === "ability") return t("effects.target.score", {ability: t(`ability.${of}`)});
	if (kind === "skill") return t(`skill.${of}`, {fallback: displayName(of)});
	return t(`effects.target.${kind}`);
}

const amount = (t, c) => (c.mode ? t(`sheet.rollMode.${c.mode}`) : c.dice ? (/^[+-]/.test(c.dice) ? c.dice : `+${c.dice}`) : fmtMod(c.value));
const changeText = (t, c) => `${targetLabel(t, c.target)}: ${amount(t, c)}`;

/** What the player typed as a change: a whole number or dice. null when the target cannot have it. */
function parseAmount (target, text) {
	const clean = text.replace(/\s+/g, "").replace(/[−–]/g, "-").toLowerCase();
	if (/^[+-]?\d{1,2}$/.test(clean)) return {target, value: Number(clean)};
	return EFFECT_DICE_RE.test(clean) && isRollTarget(target) ? {target, dice: clean} : null;
}

function EffectDialog ({sheet, effect, onSave, onClose}) {
	const t = useT();
	const [name, setName] = useState(effect?.name || "");
	const [until, setUntil] = useState(effect?.until || "");
	const [rows, setRows] = useState(() => (effect?.changes || [{target: "attack", value: 1}]).map(c => ({target: c.target, how: c.mode || "bonus", text: c.mode ? "" : c.dice || fmtMod(c.value)})));
	const setRow = (i, patch) => setRows(rows.map((r, j) => (j === i ? {...r, ...patch} : r)));
	const canMode = target => isRollTarget(target) && target !== "damage";
	const changes = rows.map(r => (r.how === "bonus" || !canMode(r.target) ? parseAmount(r.target, r.text) : {target: r.target, mode: r.how}));
	const ready = Boolean(name.trim()) && changes.every(Boolean);
	return <Modal title={t(effect ? "effects.editTitle" : "effects.newTitle")} onClose={onClose} footer={<>
		<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
		<button type="submit" form="effect-dialog" className="btn btn-primary" disabled={!ready}>{t("common.save")}</button>
	</>}>
		<form id="effect-dialog" className="item-dialog effect-dialog" onSubmit={e => {
			e.preventDefault();
			if (ready) onSave({name: name.trim(), until: until || null, changes});
		}}>
			<label className="item-dialog__field"><span>{t("effects.name")}</span><input type="text" maxLength={LIMITS.name} value={name} onChange={e => setName(e.target.value)} /></label>
			<fieldset className="effect-dialog__changes"><legend>{t("effects.changes")}</legend>
				{rows.map((r, i) => <div key={i} className="effect-dialog__row">
					<select aria-label={t("effects.what", {n: i + 1})} value={r.target} onChange={e => setRow(i, {target: e.target.value, how: canMode(e.target.value) ? r.how : "bonus"})}>
						{targetsOf(sheet).some(([, list]) => list.includes(r.target)) ? null : <option value={r.target}>{targetLabel(t, r.target)}</option>}
						{targetsOf(sheet).map(([label, list]) => <optgroup key={label} label={t(label)}>{list.map(x => <option key={x} value={x}>{targetLabel(t, x)}</option>)}</optgroup>)}
					</select>
					<select aria-label={t("effects.how", {n: i + 1})} value={r.how} disabled={!canMode(r.target)} onChange={e => setRow(i, {how: e.target.value})}>
						<option value="bonus">{t("effects.bonus")}</option>
						<option value="advantage">{t("sheet.rollMode.advantage")}</option>
						<option value="disadvantage">{t("sheet.rollMode.disadvantage")}</option>
					</select>
					{r.how === "bonus" ? <input type="text" maxLength={8} aria-label={t("effects.amount", {n: i + 1})} placeholder={isRollTarget(r.target) ? "+1d4" : "+2"} value={r.text} aria-invalid={!changes[i]} className={r.text && !changes[i] ? "invalid" : ""} onChange={e => setRow(i, {text: e.target.value})} /> : <span />}
					<button type="button" className="plain-btn" disabled={rows.length < 2} aria-label={t("effects.removeChange", {n: i + 1})} onClick={() => setRows(rows.filter((_, j) => j !== i))}>{"✕"}</button>
				</div>)}
				<button type="button" className="btn btn-sm" disabled={rows.length >= LIMITS.effectChanges} onClick={() => setRows([...rows, {target: "save", how: "bonus", text: rows[rows.length - 1].text}])}>{`+ ${t("effects.addChange")}`}</button>
				<p className="small muted">{t("effects.amountHelp")}</p>
			</fieldset>
			<label className="item-dialog__field"><span>{t("effects.until")}</span>
				<select value={until} onChange={e => setUntil(e.target.value)}>{["", "short", "long"].map(x => <option key={x} value={x}>{t(`effects.until.${x || "none"}`)}</option>)}</select>
			</label>
		</form>
	</Modal>;
}

/** `update` is null in a read-only view, and `setState` is null for a viewer who cannot change the play state. */
export function EffectsPanel ({char, sheet, update, setState}) {
	const t = useT();
	const [dialog, setDialog] = useState(null); // {effect} while the dialog is open. Without an effect it makes a new one.
	if (!sheet.effects.length && !update) return null;
	const toggle = effect => setState(s => {
		s.activeEffects = effect.on ? s.activeEffects.filter(id => id !== effect.id) : [...(s.activeEffects || []), effect.id];
	});
	const save = fields => {
		const list = char.effects || [];
		if (dialog.effect) update({...char, effects: list.map(e => (e.id === dialog.effect.id ? {id: e.id, ...fields} : e))});
		else {
			const id = newItemId();
			update({...char, effects: [...list, {id, ...fields}], state: {...char.state, activeEffects: [...(char.state.activeEffects || []), id]}});
		}
		setDialog(null);
	};
	return <div className="panel effects-panel" data-testid="effects-panel">
		<div className="panel__head"><h3 className="panel__title">{t("effects.title")}</h3>
			{update ? <button type="button" className="btn btn-sm no-print" aria-haspopup="dialog" disabled={sheet.effects.length >= LIMITS.effects} onClick={() => setDialog({})}>{`+ ${t("effects.new")}`}</button> : null}
		</div>
		<div className="panel__body">
			{sheet.effects.length ? <ul className="list-plain">{sheet.effects.map(e => <li key={e.id}>
				<button type="button" className={`chip${e.on ? " on" : ""}`} aria-pressed={e.on} disabled={!setState} onClick={() => toggle(e)}>{e.name}</button>
				<span className="grow small muted">{[...e.changes.map(c => changeText(t, c)), ...(e.until ? [t(`effects.ends.${e.until}`)] : [])].join(" · ")}</span>
				{update ? <>
					<button type="button" className="plain-btn" aria-haspopup="dialog" aria-label={t("effects.edit", {name: e.name})} title={t("effects.edit", {name: e.name})} onClick={() => setDialog({effect: e})}><Icon name="build" size={15} /></button>
					<button type="button" className="plain-btn" aria-label={`${t("common.remove")}: ${e.name}`} onClick={() => update({...char, effects: char.effects.filter(x => x.id !== e.id)})}>{"✕"}</button>
				</> : null}
			</li>)}</ul> : <p className="small muted">{t("effects.none")}</p>}
		</div>
		{dialog ? <EffectDialog sheet={sheet} effect={dialog.effect} onSave={save} onClose={() => setDialog(null)} /> : null}
	</div>;
}

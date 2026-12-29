// The effects of a character: the line at the top of the box "Actions" with those that are on, and the dialog of
// "+ Effect" with the ready-made ones and those that the player makes. The rules are in @shared/engine/roll-mods.js and
// @shared/engine/spell-effects.js. What is on is play state, so the DM can change it too.
import {useMemo, useState} from "react";
import {useT} from "../../i18n/index.js";
import {Icon, Modal} from "../ui.jsx";
import {ConcentrationMark} from "./ConcentrationMark.jsx";
import {displayName, fmtMod} from "@shared/util.js";
import {LIMITS} from "@shared/character.js";
import {abilitiesOf} from "@shared/engine/more-abilities.js";
import {newItemId} from "@shared/engine/equipment.js";
import {EFFECT_DICE_RE, isRollTarget} from "@shared/engine/roll-mods.js";
import {endSpellEffect, offeredSpellEffects, putSpellEffect, spellEffect} from "@shared/engine/spell-effects.js";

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

const amount = (t, c) => (c.mode ? t(`sheet.rollMode.${c.mode}`) : c.dice ? fmtMod(/^[+-]/.test(c.dice) ? c.dice : `+${c.dice}`) : fmtMod(c.value));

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

const MODES = ["advantage", "disadvantage"];

/** The changes of an effect in a few words: "+1d4 attacks, saves". */
export function effectText (t, changes) {
	const byAmount = new Map();
	for (const c of changes) {
		const key = c.mode || (c.dice ? amount(t, c) : fmtMod(c.value));
		byAmount.set(key, [...(byAmount.get(key) || []), c.target]);
	}
	return [...byAmount.entries()].map(([key, targets]) => {
		const attacks = targets.includes("attack") && targets.includes("spellAttack");
		const what = [...(attacks ? [t("effects.short.attacks")] : []), ...targets.filter(x => !(attacks && /^(attack|spellAttack)$/.test(x))).map(x => {
			const [kind, of] = x.split(".");
			if (kind === "skill" && of) return targetLabel(t, x);
			if (of && kind !== "passive") return t(`effects.short.${kind}Of`, {ability: t(`abilityShort.${of}`)});
			return t(`effects.short.${kind}`);
		})].join(", ");
		return MODES.includes(key) ? t(`effects.short.${key}`, {what}) : `${key} ${what}`;
	}).join(" · ");
}

/** The skill for an effect such as Guidance of the 2024 rules. The first entry is empty, so the player chooses. */
export function EffectChoice ({sheet, value, onChange, name}) {
	const t = useT();
	const skills = Object.keys(sheet.skills).map(s => [`skill.${s}`, targetLabel(t, `skill.${s}`)]).sort((a, b) => a[1].localeCompare(b[1]));
	return <select className="effect-choice" aria-label={t("effects.skillFor", {name})} value={value} onChange={e => onChange(e.target.value)}>
		<option value="">{t("effects.pickSkill")}</option>
		{skills.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
	</select>;
}

/** One ready-made effect in the dialog. */
function ReadyRow ({effect, sheet, active, setState, onDone}) {
	const t = useT();
	const [choice, setChoice] = useState(active?.choice || "");
	const text = effect.choice ? t("effects.oneSkill", {amount: amount(t, effect.changes[0])}) : effectText(t, effect.changes);
	return <li className="effect-row">
		<span className="grow"><b>{effect.name}</b> {effect.concentration ? <ConcentrationMark /> : null}<span className="small muted effect-row__text">{text}{effect.long ? ` · ${t("effects.ends.long")}` : ""}</span></span>
		{effect.choice && !active ? <EffectChoice sheet={sheet} value={choice} onChange={setChoice} name={effect.name} /> : null}
		{active ? <button type="button" className="btn btn-sm" aria-label={t("effects.endOf", {name: effect.name})} onClick={() => setState(s => endSpellEffect(s, active.key))}>{t("effects.end")}</button>
			: <button type="button" className="btn btn-sm" disabled={Boolean(effect.choice) && !choice} aria-label={t("effects.addOf", {name: effect.name})} onClick={() => {
				setState(s => putSpellEffect(s, effect.key, choice || null));
				onDone();
			}}>{t("common.add")}</button>}
	</li>;
}

/** The dialog of "+ Effect": the own effects, the ready-made ones, and "New effect". */
function EffectPicker ({char, sheet, idx, update, setState, onNew, onEdit, onClose}) {
	const t = useT();
	const [q, setQ] = useState("");
	const fits = e => e.name.toLowerCase().includes(q.trim().toLowerCase());
	const offered = useMemo(() => offeredSpellEffects(idx, char.ruleset), [idx, char.ruleset]);
	const own = sheet.effects.filter(fits);
	const ready = offered.filter(e => fits(e) && !ownIsOn(sheet, e.name));
	return <Modal title={t("effects.addTitle")} onClose={onClose} footer={<>
		{update ? <button type="button" className="btn" disabled={sheet.effects.length >= LIMITS.effects} onClick={onNew}>{t("effects.newTitle")}</button> : null}
		<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.close")}</button>
	</>}>
		<div className="effect-picker">
			<input type="search" placeholder={t("common.search")} aria-label={t("effects.search")} value={q} onChange={e => setQ(e.target.value)} />
			{own.length ? <><h4 className="section-title">{t("effects.own")}</h4>
				<ul className="list-plain">{own.map(e => <li key={e.id} className="effect-row">
					<span className="grow"><b>{e.name}</b><span className="small muted effect-row__text">{[effectText(t, e.changes), ...(e.until ? [t(`effects.ends.${e.until}`)] : [])].join(" · ")}</span></span>
					{update ? <>
						<button type="button" className="plain-btn" aria-haspopup="dialog" aria-label={t("effects.edit", {name: e.name})} title={t("effects.edit", {name: e.name})} onClick={() => onEdit(e)}><Icon name="build" size={15} /></button>
						<button type="button" className="plain-btn" aria-label={`${t("common.remove")}: ${e.name}`} title={t("common.remove")} onClick={() => update({...char, effects: char.effects.filter(x => x.id !== e.id)})}><Icon name="trash" size={15} /></button>
					</> : null}
					<button type="button" className="btn btn-sm" aria-label={t(e.on ? "effects.endOf" : "effects.addOf", {name: e.name})} onClick={() => {
						toggleOwn(setState, e);
						if (!e.on) onClose();
					}}>{t(e.on ? "effects.end" : "common.add")}</button>
				</li>)}</ul></> : null}
			{ready.length ? <><h4 className="section-title">{t("effects.spells")}</h4>
				<p className="small muted">{t("effects.spellsHelp")}</p>
				<ul className="list-plain">{ready.map(e => <ReadyRow key={e.key} effect={e} sheet={sheet} active={sheet.spellEffects.find(x => x.name === e.name)} setState={setState} onDone={onClose} />)}</ul></> : null}
			{own.length || ready.length ? null : <p className="small muted">{t(q ? "effects.noMatch" : "effects.none")}</p>}
		</div>
	</Modal>;
}

/** An own effect with the name of a spell counts instead of the ready-made one. */
const ownIsOn = (sheet, name) => sheet.effects.some(e => e.on && e.name.toLowerCase() === name.toLowerCase());

const toggleOwn = (setState, effect) => setState(s => {
	s.activeEffects = effect.on ? s.activeEffects.filter(id => id !== effect.id) : [...(s.activeEffects || []), effect.id];
});

/**
 * The effects that are on, at the top of the box "Actions", with "+ Effect". `update` is null in a read-only view, and
 * `setState` is null for a viewer who cannot change the play state.
 */
export function EffectLine ({char, sheet, idx, update, setState}) {
	const t = useT();
	const [dialog, setDialog] = useState(null); // {pick} or {effect}. Without an effect the form makes a new one.
	const active = [
		...sheet.effects.filter(e => e.on).map(e => ({id: e.id, name: e.name, changes: e.changes, end: () => toggleOwn(setState, e)})),
		...sheet.spellEffects.map(e => ({id: e.key, name: e.name, changes: e.changes, own: e.own, end: () => setState(s => endSpellEffect(s, e.key))})),
	];
	if (!active.length && !setState) return null;
	const close = () => setDialog(null);
	const save = fields => {
		const list = char.effects || [];
		if (dialog.effect) update({...char, effects: list.map(e => (e.id === dialog.effect.id ? {id: e.id, ...fields} : e))});
		else {
			const id = newItemId();
			update({...char, effects: [...list, {id, ...fields}], state: {...char.state, activeEffects: [...(char.state.activeEffects || []), id]}});
		}
		close();
	};
	return <div className="effect-line" role="group" aria-label={t("effects.title")} data-testid="effects">
		<span className="small muted" aria-hidden="true">{t("effects.title")}:</span>
		{active.map(e => <span key={e.id} className="effect-chip">
			<span><b>{e.name}</b> <span className="effect-chip__text">{effectText(t, e.changes)}</span></span>
			{e.own ? <ConcentrationMark /> : null}
			{setState ? <button type="button" className="plain-btn effect-chip__end no-print" aria-label={t("effects.endOf", {name: e.name})} title={t("effects.endOf", {name: e.name})} onClick={e.end}>{"✕"}</button> : null}
		</span>)}
		{setState ? <button type="button" className="btn btn-xs no-print" aria-haspopup="dialog" onClick={() => setDialog({pick: true})}>{`+ ${t("effects.new")}`}</button> : null}
		{dialog?.pick ? <EffectPicker char={char} sheet={sheet} idx={idx} update={update} setState={setState} onNew={() => setDialog({})} onEdit={effect => setDialog({effect})} onClose={close} />
			: dialog ? <EffectDialog sheet={sheet} effect={dialog.effect} onSave={save} onClose={close} /> : null}
	</div>;
}

/** The button "Put it on me" after a cast. It shows only for a spell of the list that helps. */
export function PutOnMe ({spellKey, name, sheet, setState}) {
	const t = useT();
	const [choice, setChoice] = useState("");
	const row = spellEffect(spellKey);
	if (!row || row.harmful || ownIsOn(sheet, name)) return null;
	if (sheet.spellEffects.some(e => e.name === name)) return <p role="status" data-testid="on-me">{t("effects.onMe", {name, change: effectText(t, sheet.spellEffects.find(e => e.name === name).changes)})}</p>;
	return <div className="row put-on-me">
		{row.choice ? <EffectChoice sheet={sheet} value={choice} onChange={setChoice} name={name} /> : null}
		<button type="button" className="btn" disabled={Boolean(row.choice) && !choice} onClick={() => setState(s => putSpellEffect(s, spellKey, choice || null))}>{t("effects.putOnMe")}</button>
		<span className="small muted">{row.choice ? t("effects.oneSkill", {amount: amount(t, row.changes[0])}) : effectText(t, row.changes)}</span>
	</div>;
}

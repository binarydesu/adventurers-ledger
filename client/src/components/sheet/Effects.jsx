// The effects of a character: the dialog of "+ Effect" with the ready-made ones and those that the player makes. The line
// "On you" (OnYou.jsx) shows those that are on. The rules are in @shared/engine/roll-mods.js and
// @shared/engine/spell-effects.js. What is on is play state, so the DM can change it too.
import {useEffect, useMemo, useRef, useState} from "react";
import {useT} from "../../i18n/index.js";
import {Icon, Modal} from "../ui.jsx";
import {EditButtons} from "../EditSave.jsx";
import {ConcentrationMark} from "./ConcentrationMark.jsx";
import {CoverPicker} from "./Cover.jsx";
import {amount, effectText, stateText, targetLabel} from "./effect-text.js";
import {MarkRows} from "./MasteryMarks.jsx";
import {StateList} from "./States.jsx";
import {fmtMod} from "@shared/util.js";
import {LIMITS} from "@shared/character.js";
import {EFFECT_TIMES} from "@shared/engine/duration-of.js";
import {abilitiesOf} from "@shared/engine/more-abilities.js";
import {newItemId} from "@shared/engine/equipment.js";
import {stateRows} from "@shared/engine/state-values.js";
import {lastingMasteries} from "@shared/engine/mastery-rules.js";
import {addMark} from "@shared/mastery-marks.js";
import {EFFECT_DICE_RE, isRollTarget} from "@shared/engine/roll-mods.js";
import {
	endSpellEffect, helpfulOptions, isHarmful, offeredSpellEffects, putSpellEffect, spellEffect, usualValues, weaponsForSpell,
} from "@shared/engine/spell-effects.js";

/** What a bonus can change for a character, in groups for a list. */
export const targetsOf = sheet => [
	["effects.group.rolls", ["attack", "damage", "spellAttack", "check", "save", "initiative"]],
	["effects.group.numbers", ["ac", "hp", "speed", "spellDc", "passive.perception"]],
	["sheet.saves", abilitiesOf(sheet).map(a => `save.${a}`)],
	["effects.group.abilities", abilitiesOf(sheet).map(a => `ability.${a}`)],
	["sheet.skills", Object.keys(sheet.skills).map(s => `skill.${s}`)],
];

/** What the player typed as a change: a whole number or dice. null when the target cannot have it. */
function parseAmount (target, text) {
	const clean = text.replace(/\s+/g, "").replace(/[−–]/g, "-").toLowerCase();
	if (/^[+-]?\d{1,2}$/.test(clean)) return {target, value: Number(clean)};
	return EFFECT_DICE_RE.test(clean) && isRollTarget(target) ? {target, dice: clean} : null;
}

/** Without `effect`, the dialog makes a new one. With it, each valid change saves itself. */
function EffectDialog ({sheet, effect, onSave, onUndo, onClose}) {
	const t = useT();
	const [name, setName] = useState(effect?.name || "");
	const [until, setUntil] = useState(effect?.until || "");
	const [rows, setRows] = useState(() => (effect?.changes || [
		{target: "attack", value: 1}
	]).map(c => ({target: c.target, how: c.mode || "bonus", text: c.mode ? "" : c.dice || fmtMod(c.value)})));
	const setRow = (i, patch) => setRows(rows.map((r, j) => (j === i ? {...r, ...patch} : r)));
	const canMode = target => isRollTarget(target) && target !== "damage";
	const changes = rows.map(r => (r.how === "bonus" || !canMode(r.target) ? parseAmount(r.target, r.text) : {target: r.target, mode: r.how}));
	const ready = Boolean(name.trim()) && changes.every(Boolean);
	const fields = {name: name.trim(), until: until || null, changes};
	const [opened] = useState({name, until, rows});
	const saved = useRef(JSON.stringify(fields));
	const [changed, setChanged] = useState(false);
	useEffect(() => {
		const now = JSON.stringify(fields);
		if (!effect || !ready || now === saved.current) return;
		saved.current = now;
		setChanged(true);
		onSave(fields);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only after a change of a field
	}, [JSON.stringify(fields), ready]);
	const undo = () => {
		setName(opened.name);
		setUntil(opened.until);
		setRows(opened.rows);
		// The stored effect comes back as it was, so the dialog does not save it again.
		saved.current = JSON.stringify({name: effect.name.trim(), until: effect.until || null, changes: effect.changes});
		setChanged(false);
		onUndo();
	};
	const problem = () => {
		if (!name.trim()) return t("effects.nameMissing");
		return ready ? null : t("item.wrongField");
	};
	const footer = effect
		? <EditButtons state={changed ? {status: "saved"} : null} problem={problem()} canUndo={changed} onUndo={undo} onDone={onClose} />
		: <>
			<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
			<button type="submit" form="effect-dialog" className="btn btn-primary" disabled={!ready}>{t("common.save")}</button>
		</>;
	return <Modal title={t(effect ? "effects.editTitle" : "effects.newTitle")} onClose={onClose} footer={footer}>
		<form id="effect-dialog" className="item-dialog effect-dialog" onSubmit={e => {
			e.preventDefault();
			if (effect) onClose(); // it is saved, so Enter closes
			else if (ready) onSave(fields);
		}}>
			<label className="item-dialog__field">
				<span>{t("effects.name")}</span>
				<input type="text" maxLength={LIMITS.name} value={name} onChange={e => setName(e.target.value)} />
			</label>
			<fieldset className="effect-dialog__changes"><legend>{t("effects.changes")}</legend>
				{rows.map((r, i) => <div key={i} className="effect-dialog__row">
					<select aria-label={t("effects.what", {n: i + 1})} value={r.target}
						onChange={e => setRow(i, {target: e.target.value, how: canMode(e.target.value) ? r.how : "bonus"})}>
						{targetsOf(sheet).some(([, list]) => list.includes(r.target)) ? null : <option value={r.target}>{targetLabel(t, r.target)}</option>}
						{targetsOf(sheet).map(([label, list]) => <optgroup key={label} label={t(label)}>{list.map(x => <option key={x} value={x}>{targetLabel(
							t, x
						)}</option>)}</optgroup>)}
					</select>
					<select aria-label={t("effects.how", {n: i + 1})} value={r.how} disabled={!canMode(r.target)}
						onChange={e => setRow(i, {how: e.target.value})}>
						<option value="bonus">{t("effects.bonus")}</option>
						<option value="advantage">{t("sheet.rollMode.advantage")}</option>
						<option value="disadvantage">{t("sheet.rollMode.disadvantage")}</option>
					</select>
					{r.how === "bonus" ? <input type="text" maxLength={8} aria-label={t("effects.amount", {n: i + 1})}
						placeholder={isRollTarget(r.target) ? "+1d4" : "+2"} value={r.text} aria-invalid={!changes[i]}
						className={r.text && !changes[i] ? "invalid" : ""} onChange={e => setRow(i, {text: e.target.value})} /> : <span />}
					<button type="button" className="plain-btn" disabled={rows.length < 2} aria-label={t("effects.removeChange", {n: i + 1})}
						onClick={() => setRows(rows.filter((_, j) => j !== i))}>{"✕"}</button>
				</div>)}
				<button type="button" className="btn btn-sm" disabled={rows.length >= LIMITS.effectChanges}
					onClick={() => setRows([
						...rows, {target: "save", how: "bonus", text: rows[rows.length - 1].text}
					])}>{`+ ${t("effects.addChange")}`}</button>
				<p className="small muted">{t("effects.amountHelp")}</p>
			</fieldset>
			<label className="item-dialog__field"><span>{t("effects.until")}</span>
				<select value={until} onChange={e => setUntil(e.target.value)}>{[
					"", ...EFFECT_TIMES.keys(), "short", "long"
				].map(x => <option key={x} value={x}>{t(`effects.until.${x || "none"}`)}</option>)}</select>
			</label>
		</form>
	</Modal>;
}

/** What the effect of a spell does before the player has chosen anything. */
function readyText (t, {changes, values, options, choice}, sheet) {
	if (choice) return t("effects.oneSkill", {amount: amount(t, changes[0])});
	const text = stateText(t, {gives: stateRows(values, {mod: sheet.mod, pb: sheet.pb}), changes});
	return [text, options.length ? t("effects.oneOf", {n: options.length}) : ""].filter(Boolean).join(" · ");
}

/** The option for an effect such as Enlarge/Reduce, or the skill for one such as Guidance of the 2024 rules. The first entry is empty. */
function EffectChoice ({sheet, options = [], value, onChange, name}) {
	const t = useT();
	if (options.length) return <select className="effect-choice" aria-label={t("effects.optionFor", {name})} value={value}
		onChange={e => onChange(e.target.value)}>
		<option value="">{t("effects.pickOption")}</option>
		{options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
	</select>;
	const skills = Object.keys(sheet.skills).map(s => [`skill.${s}`, targetLabel(t, `skill.${s}`)]).sort((a, b) => a[1].localeCompare(b[1]));
	return <select className="effect-choice" aria-label={t("effects.skillFor", {name})} value={value} onChange={e => onChange(e.target.value)}>
		<option value="">{t("effects.pickSkill")}</option>
		{skills.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
	</select>;
}

/** The attack that a spell such as Magic Weapon makes better. The first entry is empty. */
function WeaponChoice ({weapons, value, onChange, name}) {
	const t = useT();
	return <select className="effect-choice" aria-label={t("effects.weaponFor", {name})} value={value} onChange={e => onChange(e.target.value)}>
		<option value="">{t("effects.pickWeapon")}</option>
		{weapons.map(weapon => <option key={weapon.id} value={weapon.id}>{weapon.name}</option>)}
	</select>;
}

/** What the player picks for an effect: {choice, weapon, isReady, fields, hint}. `effect` is {name, choice, options, onWeapon}. */
function usePicks (effect, sheet) {
	const t = useT();
	const [choice, setChoice] = useState("");
	const [weapon, setWeapon] = useState("");
	const {name, options, onWeapon} = effect;
	const weapons = onWeapon ? weaponsForSpell(sheet.attacks, onWeapon) : [];
	const needsChoice = Boolean(effect.choice || options.length);
	const hasNoWeapon = Boolean(onWeapon) && !weapons.length;
	return {
		choice: choice || null,
		weapon: weapon || null,
		isReady: Boolean((choice || !needsChoice) && (weapon || !onWeapon)),
		fields: hasNoWeapon || !(onWeapon || needsChoice) ? null : <span className={`effect-picks${onWeapon && needsChoice ? " effect-picks--two" : ""}`}>
			{onWeapon ? <WeaponChoice weapons={weapons} value={weapon} onChange={setWeapon} name={name} /> : null}
			{needsChoice ? <EffectChoice sheet={sheet} options={options} value={choice} onChange={setChoice} name={name} /> : null}
		</span>,
		hint: hasNoWeapon ? t("effects.noWeapon") : null,
	};
}

/** One ready-made effect in the dialog. */
function ReadyRow ({effect, sheet, active, setState, onDone}) {
	const t = useT();
	const {choice, weapon, isReady, fields, hint} = usePicks(effect, sheet);
	const text = active ? activeText(t, active, sheet) : [readyText(t, effect, sheet), hint].filter(Boolean).join(" · ");
	return <li className="effect-row">
		<span className="grow">
			<b>{effect.name}</b>{" "}
			{effect.concentration ? <ConcentrationMark /> : null}
			<span className="small muted effect-row__text">{text}{effect.long ? ` · ${t("effects.ends.long")}` : ""}</span>
		</span>
		{active ? null : fields}
		{active ? <button type="button" className="btn btn-sm" aria-label={t("effects.endOf", {name: effect.name})}
			onClick={() => setState(s => endSpellEffect(s, active.key))}>{t("effects.end")}</button>
			: <button type="button" className="btn btn-sm" disabled={!isReady} aria-label={t("effects.addOf", {name: effect.name})}
				onClick={() => {
					setState(s => putSpellEffect(s, effect.key, choice, weapon));
					onDone();
				}}>{t("common.add")}</button>}
	</li>;
}

/** The dialog of "+ Effect": the own effects, the ready-made ones, and "New effect". */
function EffectPicker ({char, sheet, idx, policy, update, setState, onNew, onEdit, onClose}) {
	const t = useT();
	const [q, setQ] = useState("");
	const fits = e => e.name.toLowerCase().includes(q.trim().toLowerCase());
	const offered = useMemo(() => offeredSpellEffects(idx, char.ruleset, policy), [idx, char.ruleset, policy]);
	const masteries = lastingMasteries(idx, {ruleset: char.ruleset, policy}).filter(fits);
	const marks = char.state.masteryMarks || [];
	const putMark = mark => {
		setState(s => {
			s.masteryMarks = addMark(s.masteryMarks || [], mark, newItemId);
		});
		onClose();
	};
	const own = sheet.effects.filter(fits);
	const states = (sheet.states || []).filter(fits);
	const ready = offered.filter(e => fits(e) && !ownIsOn(sheet, e.name));
	return <Modal title={t("effects.addTitle")} onClose={onClose} footer={<>
		{update
			? <button type="button" className="btn" disabled={sheet.effects.length >= LIMITS.effects} onClick={onNew}>{t("effects.newTitle")}</button>
			: null}
		<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.close")}</button>
	</>}>
		<div className="effect-picker">
			<input type="search" placeholder={t("common.search")} aria-label={t("effects.search")} value={q} onChange={e => setQ(e.target.value)} />
			{q ? null : <CoverPicker value={char.state.cover} given={sheet.cover} setState={setState} />}
			{states.length ? <><h4 className="section-title">{t("states.title")}</h4>
				<p className="small muted">{t("states.help")}</p>
				<StateList states={states} state={char.state} sheet={sheet} setState={setState} /></> : null}
			{own.length ? <><h4 className="section-title">{t("effects.own")}</h4>
				<ul className="list-plain">{own.map(e => <li key={e.id} className="effect-row">
					<span className="grow">
						<b>{e.name}</b>
						<span className="small muted effect-row__text">{[
							effectText(t, e.changes), ...(e.until ? [t(`effects.ends.${e.until}`)] : [])
						].join(" · ")}</span>
					</span>
					{update ? <>
						<button type="button" className="plain-btn" aria-haspopup="dialog" aria-label={t("effects.edit", {name: e.name})}
							title={t("effects.edit", {name: e.name})} onClick={() => onEdit(e)}><Icon name="build" size={15} /></button>
						<button type="button" className="plain-btn" aria-label={`${t("common.remove")}: ${e.name}`} title={t("common.remove")}
							onClick={() => update({...char, effects: char.effects.filter(x => x.id !== e.id)})}><Icon name="trash" size={15} /></button>
					</> : null}
					<button type="button" className="btn btn-sm" aria-label={t(e.on ? "effects.endOf" : "effects.addOf", {name: e.name})} onClick={() => {
						toggleOwn(setState, e);
						if (!e.on) onClose();
					}}>{t(e.on ? "effects.end" : "common.add")}</button>
				</li>)}</ul></> : null}
			<MarkRows offered={masteries} count={marks.length} onAdd={putMark} />
			{ready.length ? <><h4 className="section-title">{t("effects.spells")}</h4>
				<p className="small muted">{t("effects.spellsHelp")}</p>
				<ul className="list-plain">{ready.map(e => <ReadyRow key={e.key} effect={e} sheet={sheet}
					active={sheet.spellEffects.find(x => x.name === e.name)} setState={setState} onDone={onClose} />)}</ul></> : null}
			{states.length || own.length || ready.length || masteries.length ? null
				: <p className="small muted">{t(q ? "effects.noMatch" : "effects.none")}</p>}
		</div>
	</Modal>;
}

/** An own effect with the name of a spell counts instead of the ready-made one. */
const ownIsOn = (sheet, name) => sheet.effects.some(e => e.on && e.name.toLowerCase() === name.toLowerCase());

const toggleOwn = (setState, effect) => setState(s => {
	s.activeEffects = effect.on ? s.activeEffects.filter(id => id !== effect.id) : [...(s.activeEffects || []), effect.id];
});

/** What the effect of a spell that is on does, with the weapon and the option that the player chose. */
function activeText (t, effect, sheet) {
	const weapon = effect.weapon && sheet.attacks.find(({id}) => id === effect.weapon)?.name;
	return [weapon, effect.label, stateText(t, effect)].filter(Boolean).join(" · ");
}

/** The effects that are on: [{id, timer, name, changes, text, isHarmful, own, end}]. `own` is one of the own concentration. */
export const activeEffects = (t, sheet, setState) => [
	...sheet.effects.filter(e => e.on).map(e => ({
		id: e.id, timer: `effect:${e.id}`, name: e.name, changes: e.changes, text: effectText(t, e.changes), end: () => toggleOwn(setState, e)
	})),
	...sheet.spellEffects.map(e => ({
		id: e.key, timer: `spell:${e.key}`, name: e.name, changes: e.changes, text: activeText(t, e, sheet), isHarmful: e.harmful, own: e.own,
		end: () => setState(s => endSpellEffect(s, e.key)),
	})),
];

/** The dialog of "+ Effect", and from it the form for an own effect. `update` is null in a read-only view. */
export function EffectDialogs ({char, sheet, idx, policy, update, setState, onClose}) {
	const [form, setForm] = useState(null); // {effect}. Without an effect the form makes a new one.
	const put = effect => update({...char, effects: (char.effects || []).map(e => (e.id === effect.id ? effect : e))});
	const save = fields => {
		if (form.effect) return put({id: form.effect.id, ...fields});
		const id = newItemId();
		const activeEffects = [...(char.state.activeEffects || []), id];
		update({...char, effects: [...(char.effects || []), {id, ...fields}], state: {...char.state, activeEffects}});
		onClose();
	};
	return form ? <EffectDialog sheet={sheet} effect={form.effect} onSave={save} onUndo={() => put(form.effect)} onClose={onClose} />
		: <EffectPicker char={char} sheet={sheet} idx={idx} policy={policy} update={update} setState={setState} onNew={() => setForm({})}
			onEdit={effect => setForm({effect})} onClose={onClose} />;
}

/** Whether a spell has an effect that helps the caster. An own effect with its name counts instead. */
export function canPutOnMe (spellKey, name, sheet, idx) {
	const row = spellEffect(spellKey, idx);
	return Boolean(row) && !isHarmful(row) && !ownIsOn(sheet, name);
}

/** The button "Put it on me" after a cast. It shows only for a spell of the list that helps. */
export function PutOnMe ({spellKey, name, sheet, idx, setState}) {
	const t = useT();
	if (!canPutOnMe(spellKey, name, sheet, idx)) return null;
	const row = spellEffect(spellKey, idx);
	const active = sheet.spellEffects.find(e => e.name === name);
	if (active) return <p role="status" data-testid="on-me">{t("effects.onMe", {name, change: activeText(t, active, sheet)})}</p>;
	return <PutOnMeRow spellKey={spellKey} effect={{...row, name, values: usualValues(row), options: helpfulOptions(row)}} sheet={sheet} setState={setState} />;
}

function PutOnMeRow ({spellKey, effect, sheet, setState}) {
	const t = useT();
	const {choice, weapon, isReady, fields, hint} = usePicks(effect, sheet);
	return <div className="row put-on-me">
		{fields}
		<button type="button" className="btn" disabled={!isReady}
			onClick={() => setState(s => putSpellEffect(s, spellKey, choice, weapon))}>{t("effects.putOnMe")}</button>
		<span className="small muted">{[readyText(t, effect, sheet), hint].filter(Boolean).join(" · ")}</span>
	</div>;
}

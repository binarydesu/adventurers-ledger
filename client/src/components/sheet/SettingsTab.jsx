// The settings of one character: own modifiers, defenses and resources, and the hit points of each level.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {CRITICAL_RULES} from "@shared/dice.js";
import {fmtMod} from "@shared/util.js";
import {newItemId} from "@shared/engine/equipment.js";
import {HpLevels} from "../HpLevels.jsx";
import {targetLabel} from "./effect-text.js";
import {targetsOf} from "./Effects.jsx";
import {DefensesPanel} from "./DefensesPanel.jsx";

function ModifiersPanel ({char, sheet, update}) {
	const t = useT();
	const mods = char.customModifiers || [];
	const [m, setM] = useState({target: "ac", value: 1, note: ""});
	const remove = id => update({...char, customModifiers: mods.filter(y => y.id !== id)});
	const add = e => {
		e.preventDefault();
		const value = Math.max(-99, Math.min(99, Math.trunc(Number(m.value) || 0)));
		update({...char, customModifiers: [...mods, {id: newItemId(), target: m.target, value, note: m.note.slice(0, 500) || null}]});
		setM({...m, note: ""});
	};
	return <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.modifiers")}</h3></div><div className="panel__body">
		<p className="small muted">{t("sheet.modifiersHint")}</p>
		<ul className="list-plain">{mods.map(x => <li key={x.id}>
			<span className="grow">{targetLabel(t, x.target)} {fmtMod(x.value)} {x.note ? <span className="muted">({x.note})</span> : null}</span>
			<button className="plain-btn" aria-label={`${t("common.remove")}: ${targetLabel(t, x.target)} ${fmtMod(x.value)}`}
				onClick={() => remove(x.id)}>{"✕"}</button>
		</li>)}</ul>
		<form className="row mt" onSubmit={add}>
			<select aria-label={t("sheet.modTarget")} value={m.target} onChange={e => setM({...m, target: e.target.value})}>
				{targetsOf(sheet).map(([label, list]) => <optgroup key={label} label={t(label)}>
					{list.map(x => <option key={x} value={x}>{targetLabel(t, x)}</option>)}
				</optgroup>)}
			</select>
			<input type="number" aria-label={t("sheet.modValue")} min={-99} max={99} value={m.value} onChange={e => setM({...m, value: e.target.value})} />
			<input type="text" aria-label={t("sheet.modReason")} placeholder={t("sheet.modReason")} maxLength={200} value={m.note}
				onChange={e => setM({...m, note: e.target.value})} />
			<button className="btn btn-sm">{t("common.add")}</button>
		</form>
	</div></div>;
}

function CustomResourcesPanel ({char, update}) {
	const t = useT();
	const res = char.customResources || [];
	const [r, setR] = useState({name: "", max: 1, recharge: "long"});
	const remove = id => update({...char, customResources: res.filter(y => y.id !== id)});
	const add = e => {
		e.preventDefault();
		if (!r.name.trim()) return;
		const max = Math.max(1, Math.min(999, Math.trunc(Number(r.max) || 1)));
		update({...char, customResources: [...res, {id: newItemId(), name: r.name.trim().slice(0, 80), max, recharge: r.recharge}]});
		setR({...r, name: ""});
	};
	return <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.customResources")}</h3></div><div className="panel__body">
		<ul className="list-plain">{res.map(x => <li key={x.id}>
			<span className="grow">{x.name} ({x.max}, {t(`sheet.recharge.${x.recharge}`)})</span>
			<button className="plain-btn" aria-label={`${t("common.remove")}: ${x.name}`} onClick={() => remove(x.id)}>{"✕"}</button>
		</li>)}</ul>
		<form className="row mt" onSubmit={add}>
			<input type="text" aria-label={t("sheet.resName")} placeholder={t("sheet.resName")} maxLength={80} value={r.name}
				onChange={e => setR({...r, name: e.target.value})} />
			<input type="number" aria-label={t("sheet.resMax")} min={1} max={999} value={r.max} onChange={e => setR({...r, max: e.target.value})} />
			<select aria-label={t("sheet.resRecharge")} value={r.recharge} onChange={e => setR({...r, recharge: e.target.value})}>
				{["short", "long", "short1", "none"].map(x => <option key={x} value={x}>{t(`sheet.recharge.${x}`)}</option>)}
			</select>
			<button className="btn btn-sm">{t("common.add")}</button>
		</form>
	</div></div>;
}

/** The rule for the damage of a critical hit. In a party, the DM chooses it, so the character only shows it. */
function CriticalRulePanel ({char, sheet, inParty, update}) {
	const t = useT();
	const nameOf = rule => (rule ? t(`variant.critical.${rule}`) : t("variant.none"));
	return <div className="panel" data-testid="critical-rule"><div className="panel__head"><h3 className="panel__title">{t("variant.critical")}</h3></div>
		<div className="panel__body">
			{inParty
				? <p>{t("sheet.criticalRule.party", {rule: nameOf(sheet.criticalRule)})}</p>
				: <select aria-label={t("variant.critical")} aria-describedby="critical-rule-hint" value={char.criticalRule || ""} onChange={e => {
					const {criticalRule: _, ...rest} = char;
					update(e.target.value ? {...rest, criticalRule: e.target.value} : rest);
				}}>{["", ...CRITICAL_RULES].map(rule => <option key={rule} value={rule}>{nameOf(rule)}</option>)}</select>}
			<p id="critical-rule-hint" className="small muted mt">{t("variant.critical.hint")}</p>
		</div>
	</div>;
}

export function SettingsTab ({char, sheet, inParty, update, idx}) {
	const t = useT();
	return <>
		<ModifiersPanel char={char} sheet={sheet} update={update} />
		<DefensesPanel char={char} update={update} idx={idx} />
		<CustomResourcesPanel char={char} update={update} />
		<CriticalRulePanel char={char} sheet={sheet} inParty={inParty} update={update} />
		<div className="panel">
			<div className="panel__head"><h3 className="panel__title">{t("sheet.hpLevels")}</h3></div>
			<div className="panel__body"><HpLevels char={char} sheet={sheet} update={update} /></div>
		</div>
	</>;
}

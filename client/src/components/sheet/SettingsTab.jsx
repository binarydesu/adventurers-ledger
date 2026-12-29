// The settings of one character: own modifiers, defenses and resources, and the hit points of each level.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {fmtMod} from "@shared/util.js";
import {cryptoRandInt} from "@shared/dice.js";
import {newItemId} from "@shared/engine/equipment.js";
import {averageHp} from "@shared/engine/hit-points.js";
import {DieIcon} from "../ui.jsx";
import {targetLabel, targetsOf} from "./Effects.jsx";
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

/** The hit points that each level gave. The first level always has the most. */
function HpLevelsPanel ({char, sheet, update}) {
	const t = useT();
	const setLevelHp = (i, hp) => update({...char, levels: char.levels.map((x, j) => (j === i ? {...x, hp} : x))});
	return <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.hpLevels")}</h3></div><div className="panel__body">
		<table className="table"><tbody>{sheet.hp.levels.map((l, i) => <tr key={i}>
			<td>{t("common.level")} {l.level}</td>
			<td>d{l.faces}</td>
			<td>{i === 0 ? l.value : <select value={char.levels[i]?.hp ?? ""} onChange={e => setLevelHp(i, e.target.value ? Number(e.target.value) : null)}>
				<option value="">{t("sheet.average")} ({averageHp(l.faces)})</option>
				{Array.from({length: l.faces}, (_, n) => <option key={n + 1} value={n + 1}>{n + 1}</option>)}
			</select>}</td>
			<td>{i > 0
				? <button className="btn btn-xs" onClick={() => setLevelHp(i, cryptoRandInt(l.faces))}><DieIcon /> {t("sheet.rollHp")}</button>
				: null}</td>
		</tr>)}</tbody></table>
	</div></div>;
}

export function SettingsTab ({char, sheet, update, idx}) {
	return <>
		<ModifiersPanel char={char} sheet={sheet} update={update} />
		<DefensesPanel char={char} update={update} idx={idx} />
		<CustomResourcesPanel char={char} update={update} />
		<HpLevelsPanel char={char} sheet={sheet} update={update} />
	</>;
}

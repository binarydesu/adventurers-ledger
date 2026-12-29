// The resistances and immunities that the player adds by hand. The list offers only values that are not there yet.
import {useMemo, useState} from "react";
import {useT} from "../../i18n/index.js";
import {displayName} from "@shared/util.js";
import {newItemId} from "@shared/engine/equipment.js";
import {DEFENSE_KINDS, defenseOptions} from "@shared/engine/own-defenses.js";
import {LIMITS} from "@shared/character.js";

export function DefensesPanel ({char, update, idx}) {
	const t = useT();
	const list = char.customDefenses || [];
	const [d, setD] = useState({kind: "resist", value: "", note: ""});
	const options = useMemo(() => defenseOptions(idx, d.kind), [idx, d.kind]).filter(v => !list.some(x => x.kind === d.kind && x.value === v));
	const value = options.includes(d.value) ? d.value : options[0];
	const nameOf = x => `${t(`sheet.defense.${x.kind}`)}: ${displayName(x.value)}`;
	const remove = id => update({...char, customDefenses: list.filter(y => y.id !== id)});
	const add = e => {
		e.preventDefault();
		if (!value) return;
		update({...char, customDefenses: [...list, {id: newItemId(), kind: d.kind, value, note: d.note.trim() || null}]});
		setD({...d, note: ""});
	};
	return <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.defenses")}</h3></div><div className="panel__body">
		<p className="small muted">{t("sheet.defensesHint")}</p>
		<ul className="list-plain">{list.map(x => <li key={x.id}>
			<span className="grow">{nameOf(x)} {x.note ? <span className="muted">({x.note})</span> : null}</span>
			<button className="plain-btn" aria-label={`${t("common.remove")}: ${nameOf(x)}`} onClick={() => remove(x.id)}>{"✕"}</button>
		</li>)}</ul>
		<form className="row mt" onSubmit={add}>
			<select aria-label={t("sheet.defenseKind")} value={d.kind} onChange={e => setD({...d, kind: e.target.value})}>
				{DEFENSE_KINDS.map(x => <option key={x} value={x}>{t(`sheet.defense.${x}`)}</option>)}
			</select>
			<select aria-label={t("sheet.defenseValue")} value={value || ""} onChange={e => setD({...d, value: e.target.value})}>
				{options.map(x => <option key={x} value={x}>{displayName(x)}</option>)}
			</select>
			<input type="text" aria-label={t("sheet.modReason")} placeholder={t("sheet.modReason")} maxLength={200} value={d.note}
				onChange={e => setD({...d, note: e.target.value})} />
			<button className="btn btn-sm" disabled={!value || list.length >= LIMITS.customDefenses}>{t("common.add")}</button>
		</form>
	</div></div>;
}

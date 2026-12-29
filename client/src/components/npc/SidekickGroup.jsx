// The group "Sidekick" of the NPC form: the levels, the spells and the parties where it travels.
import {useEffect, useId, useMemo, useState} from "react";
import {useT} from "../../i18n/index.js";
import {useApp} from "../../lib/app.jsx";
import {get} from "../../lib/api.js";
import {spellRow} from "../FilterList.jsx";
import {Group} from "./fields.jsx";
import {spellCount} from "./SpellPicker.jsx";
import {MAX_SIDEKICK_LEVEL, missingSpells, sidekickCasting} from "@shared/npc/sidekick-data.js";
import {recommendedSpells, sidekickClass} from "@shared/npc/sidekick.js";
import {entKey} from "@shared/util.js";

/** A button for the levels. The dialog starts with the values of the form, so they must be right first. */
export function LevelButton ({label, disabled, onClick}) {
	return <button type="button" className="btn btn-sm" aria-haspopup="dialog" disabled={disabled} onClick={onClick}>{label}</button>;
}

/** The parties of the DM with a check mark at the ones where the sidekick travels. `onChange` gets the new list. */
function SidekickParties ({party, value, onChange}) {
	const t = useT();
	const {toast} = useApp();
	const uid = useId();
	const [parties, setParties] = useState([party]);
	useEffect(() => {
		get("/api/parties").then(r => setParties(r.parties.filter(p => p.role === "dm")), e => toast(e.message, "error"));
	}, [toast]);
	return <div className="side-parties" role="group" aria-labelledby={`${uid}t`} aria-describedby={`${uid}h`}>
		<span className="npc-label" id={`${uid}t`}>{t("side.parties")}</span>
		<div className="side-parties__list">{parties.map(({id, name}) => {
			const on = value.some(p => p.id === id);
			const toggle = () => onChange(on ? value.filter(p => p.id !== id) : [...value, {id}]);
			return <label key={id}><input type="checkbox" checked={on} onChange={toggle} /> <span>{name}</span></label>;
		})}</div>
		<span className="small muted" id={`${uid}h`}>{t("side.partiesHint")}</span>
	</div>;
}

/** One known spell with the button that removes it. */
function KnownSpell ({spell, onRemove}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const entity = idx?.spells.get(entKey(spell.name, spell.source));
	const show = () => setPopover(spellRow(entity, entKey(spell.name, spell.source)).entity);
	const remove = t("npc.removeName", {name: spell.name});
	return <li className="side-spell">
		{entity ? <button type="button" className="rd__ref" onClick={show}>{spell.name}</button> : <span>{spell.name}</span>}
		<button type="button" className="plain-btn" aria-label={remove} title={remove} onClick={onRemove}>✕</button>
	</li>;
}

/** The spells of a sidekick: what its level allows, what is missing, and the list. `onChange` gets the new list. */
function SidekickSpells ({npc, onChange, onAdd}) {
	const t = useT();
	const {idx} = useApp();
	const {role} = sidekickCasting(npc);
	const list = npc.sidekick.spells;
	const missing = missingSpells(npc);
	const more = useMemo(() => (idx ? recommendedSpells(idx, npc) : []), [idx, npc]);
	const problems = ["cantrips", "spells"].filter(k => missing[k]).map(k => t(`side.${k}.${missing[k] > 0 ? "missing" : "extra"}`, {n: Math.abs(missing[k])}));
	const levels = [...new Set(list.map(s => s.level))].sort((a, b) => a - b);
	const roleText = role.name && t("side.roleOf", {name: role.name, ability: t(`ability.${role.ability}`)});
	return <div className="side-spells">
		<div className="npc-label-row">
			<span className="npc-label">{t("side.spells")}</span>
			<button type="button" className="btn btn-sm" disabled={!idx} onClick={onAdd}>+ {t("npc.spell.add")}</button>
		</div>
		<p className="small muted">
			{[roleText, spellCount(t, npc)].filter(Boolean).join(" ")}{" "}
			<span role="status">{problems.length ? <b>{problems.join(" ")}</b> : null}</span>
		</p>
		{more.length ? <p className="small side-spells__more">
			<span>{t("side.recommended", {names: more.map(s => s.name).join(", ")})}</span>{" "}
			<button type="button" className="btn btn-sm" onClick={() => onChange([...list, ...more])}>{t("side.recommended.add")}</button>
		</p> : null}
		{levels.map(level => <div key={level} className="side-spells__row">
			<span className="small muted">{level ? t("side.spellLevel", {n: level}) : t("side.row.cantrips")}</span>
			<ul className="list-plain">{list.filter(s => s.level === level).map(s => (
				<KnownSpell key={entKey(s.name, s.source)} spell={s} onRemove={() => onChange(list.filter(x => x !== s))} />
			))}</ul>
		</div>)}
	</div>;
}

/** What the line below the levels says: a wrong field, a level to take, the class that is gone, or the last level. */
function levelHint ({wrong, hasData, canStep, sidekick}) {
	if (wrong) return "side.wrong";
	if (!hasData || canStep) return "side.hint";
	return sidekick.levels.length < MAX_SIDEKICK_LEVEL ? "side.gone" : "side.max";
}

/**
 * `npc` is the NPC with a sidekick. `onLevel` opens the dialog for the next level ("next") or takes the last one back
 * ("back"). `onSpells` and `onParties` get the new lists.
 */
export function SidekickGroup ({npc, party, wrong, onLevel, onAddSpell, onSpells, onParties}) {
	const t = useT();
	const {idx} = useApp();
	const {sidekick} = npc;
	const casting = useMemo(() => sidekickCasting(npc), [npc]);
	const canStep = sidekick.levels.length < MAX_SIDEKICK_LEVEL && sidekickClass(idx, sidekick.class.key);
	const hint = levelHint({wrong, hasData: Boolean(idx), canStep, sidekick});
	return <Group title={t("side.title")}>
		<div className="row side-line">
			<b className="grow">{t("side.classLevel", {name: sidekick.class.name, n: sidekick.levels.length})}</b>
			{canStep ? <LevelButton label={t("side.next", {n: sidekick.levels.length + 1})} disabled={wrong} onClick={() => onLevel("next")} /> : null}
			<LevelButton label={t("side.back", {n: sidekick.levels.length})} disabled={wrong} onClick={() => onLevel("back")} />
		</div>
		<p className="small muted">{t(hint, {name: sidekick.class.name})}</p>
		{casting ? <SidekickSpells npc={npc} onAdd={onAddSpell} onChange={onSpells} /> : null}
		<SidekickParties party={party} value={sidekick.parties} onChange={onParties} />
	</Group>;
}

// The conditions of a figure: the chips to set them, the labels that show them, and the dialog of the initiative list.
import {useMemo} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {Modal} from "./ui.jsx";
import {LIMITS} from "@shared/character.js";
import {conditionsFor} from "@shared/engine/conditions.js";
import {displayName, entKey} from "@shared/util.js";

/** The name of a condition. The data can lack it, for example the homebrew of the DM in the browser of a player. */
const nameOf = (idx, key) => idx?.conditions.get(key)?.name || displayName(String(key).split("|")[0]);

/** One chip for each condition of `list`: [{key, name, entity}]. A condition that is on has a button for its rule. `onToggle(key, name, on)` gets what it was. */
export function ConditionChips ({list, value, onToggle}) {
	const t = useT();
	const {setPopover} = useApp();
	return <div className="chips">{list.map(({key, name, entity}) => {
		const on = value.includes(key);
		return <span key={key} className="row" style={{gap: 0}}>
			<button type="button" className={`chip${on ? " on" : ""}`} aria-pressed={on} disabled={!on && value.length >= LIMITS.conditions} onClick={() => onToggle(key, name, on)}>{name}</button>
			{on && entity ? <button type="button" className="plain-btn" aria-label={`${t("common.details")}: ${name}`} onClick={() => setPopover({kind: "condition", entity})}>{"ⓘ"}</button> : null}
		</span>;
	})}</div>;
}

/** The conditions of the rules for `ConditionChips`. */
export function useConditionList (ruleset) {
	const {idx} = useApp();
	return useMemo(() => (idx ? conditionsFor(idx, ruleset).map(c => ({key: entKey(c.name, c.source), name: c.name, entity: c})) : []), [idx, ruleset]);
}

/** The conditions of a figure as labels. A click opens the rule. `who` is the name of the figure. */
export function ConditionLabels ({value, exhaustion = 0, who}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	if (!value?.length && !exhaustion) return null;
	return <span className="cond-list" role="group" aria-label={t("init.conditionsOf", {name: who})}>
		{(value || []).map(key => {
			const entity = idx?.conditions.get(key);
			return entity ? <button key={key} type="button" className="cond-chip" title={t("common.details")} onClick={() => setPopover({kind: "condition", entity})}>{entity.name}</button> : <span key={key} className="cond-chip">{nameOf(idx, key)}</span>;
		})}
		{exhaustion ? <span className="cond-chip">{t("sheet.exhaustion")} {exhaustion}</span> : null}
	</span>;
}

/** Set the conditions of one figure of the initiative list. */
export function ConditionsDialog ({name, value, ruleset, hidden, onToggle, onClose}) {
	const t = useT();
	const {idx} = useApp();
	const list = useConditionList(ruleset);
	// What the figure has already can be taken away, also when the data lost it.
	const lost = value.filter(key => !list.some(c => c.key === key)).map(key => ({key, name: nameOf(idx, key), entity: idx?.conditions.get(key)}));
	return <Modal title={t("init.conditionsOf", {name})} onClose={onClose} footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.done")}</button>}>
		{list.length || lost.length ? <ConditionChips list={[...list, ...lost]} value={value} onToggle={onToggle} /> : <p className="muted">{t("init.noConditions")}</p>}
		<p className="small muted mt">{t(hidden ? "init.conditionsHidden" : "init.conditionsHint")}</p>
	</Modal>;
}

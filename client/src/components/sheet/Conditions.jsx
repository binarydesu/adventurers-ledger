// The conditions of a figure: the chips to set them, the labels that show them, and the dialog of the initiative list.
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";
import {LIMITS} from "@shared/character.js";
import {conditionChoices, conditionName} from "@shared/engine/conditions.js";

/**
 * One chip for each condition of the rules and of the homebrew that `policy` allows. A condition that is on has a button
 * for its rule. `without` is the name of one that the page has elsewhere. `onToggle(key, name, on)` gets what it was.
 */
export function ConditionChips ({ruleset, policy, value, without, onToggle}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const list = idx ? conditionChoices(idx, {ruleset, policy, value}).filter(c => c.name !== without) : [];
	if (!list.length) return <p className="muted">{t("init.noConditions")}</p>;
	return <div className="chips">{list.map(({key, name, entity}) => {
		const on = value.includes(key);
		return <span key={key} className="row" style={{gap: 0}}>
			<button type="button" className={`chip${on ? " on" : ""}`} aria-pressed={on} disabled={!on && value.length >= LIMITS.conditions}
				onClick={() => onToggle(key, name, on)}>{name}</button>
			{on && entity ? <button type="button" className="plain-btn" aria-label={`${t("common.details")}: ${name}`}
				onClick={() => setPopover({kind: "condition", entity})}>{"ⓘ"}</button> : null}
		</span>;
	})}</div>;
}

/** The conditions of a figure as labels. A click opens the rule. `who` is the name of the figure. */
export function ConditionLabels ({value, exhaustion = 0, who}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	if (!value?.length && !exhaustion) return null;
	return <span className="cond-list" role="group" aria-label={t("init.conditionsOf", {name: who})}>
		{(value || []).map(key => {
			const entity = idx?.conditions.get(key);
			return entity ? <button key={key} type="button" className="cond-chip" title={t("common.details")}
				onClick={() => setPopover({kind: "condition", entity})}>{entity.name}</button>
				: <span key={key} className="cond-chip">{conditionName(idx, key)}</span>;
		})}
		{exhaustion ? <span className="cond-chip">{t("sheet.exhaustion")} {exhaustion}</span> : null}
	</span>;
}

/** Set the conditions of one figure of the initiative list. `effects` is the part for its marks (MasteryMarks.jsx), or null. */
export function ConditionsDialog ({name, value, ruleset, policy, hidden, onToggle, effects = null, onClose}) {
	const t = useT();
	return <Modal title={t("init.conditionsOf", {name})} onClose={onClose}
		footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.done")}</button>}>
		<ConditionChips ruleset={ruleset} policy={policy} value={value} onToggle={onToggle} />
		{effects}
		<p className="small muted mt">{t(hidden ? "init.conditionsHidden" : "init.conditionsHint")}</p>
	</Modal>;
}

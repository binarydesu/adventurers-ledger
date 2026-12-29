// The line "On you" below the hit points: the effects, the conditions, the exhaustion and the concentration of a
// character. They change values on every tab, so the line is above the tabs. All of it is play state, so the DM can
// change it too.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {IntField, Modal} from "../ui.jsx";
import {ConcentrationMark} from "./ConcentrationMark.jsx";
import {ConditionChips} from "./Conditions.jsx";
import {EffectDialogs, activeEffects, effectText} from "./Effects.jsx";
import {setConcentration} from "@shared/engine/concentration.js";
import {conditionName} from "@shared/engine/conditions.js";
import {exhaustionLoss} from "@shared/engine/curated.js";

/** What the conditions change now: name -> text, such as "disadvantage on attack rolls, ability checks". */
function conditionTexts (sheet, t) {
	const byName = new Map(); // name -> Map of the rule -> its targets
	for (const m of sheet.rollMods) {
		if (m.source !== "condition") continue;
		const rules = byName.get(m.name) || new Map();
		const rule = m.fails ? "fails" : m.mode;
		const targets = m.targets.includes("attack") ? [t("conditionRule.attack")] : m.targets.map(x => (x.startsWith("save.") ? t("conditionRule.saveOf", {ability: t(`ability.${x.slice(5)}`)}) : t(`conditionRule.${x}`)));
		byName.set(m.name, rules.set(rule, [...(rules.get(rule) || []), ...targets]));
	}
	const out = new Map([...byName].map(([name, rules]) => [name, [...rules].map(([rule, targets]) => t(`conditionRule.${rule}`, {targets: targets.join(", ")}))]));
	if (sheet.speedZero) out.set(sheet.speedZero, [...(out.get(sheet.speedZero) || []), t("conditionRule.still")]);
	return new Map([...out].map(([name, texts]) => [name, texts.join(" · ")]));
}

/** One label. A click on the name opens what it is, and "✕" ends it. */
function Mark ({name, text, bad = false, mark = null, onOpen, openLabel, onEnd, endLabel}) {
	return <span className={`effect-chip${bad ? " effect-chip--bad" : ""}`}>
		<span>{onOpen ? <button type="button" className="plain-btn effect-chip__name" aria-label={openLabel} title={openLabel} onClick={onOpen}><b>{name}</b></button> : <b>{name}</b>}{text ? <> <span className="effect-chip__text">{text}</span></> : null}</span>
		{mark}
		{onEnd ? <button type="button" className="plain-btn effect-chip__end no-print" aria-label={endLabel} title={endLabel} onClick={onEnd}>{"✕"}</button> : null}
	</span>;
}

function ConditionPicker ({char, sheet, policy, setState, onClose}) {
	const t = useT();
	const st = char.state;
	return <Modal title={t("sheet.conditions")} onClose={onClose} footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.done")}</button>}>
		<ConditionChips ruleset={char.ruleset} policy={policy} without="Exhaustion" value={st.conditions} onToggle={k => setState(s => {
			s.conditions = s.conditions.includes(k) ? s.conditions.filter(x => x !== k) : [...s.conditions, k];
		})} />
		<label className="row mt">{t("sheet.exhaustion")} <IntField min={0} max={6} value={st.exhaustion} onCommit={n => setState(s => {
			s.exhaustion = n;
		})} /></label>
		{sheet.exhaustion ? <p className="small muted">{exhaustionText(char, sheet, t)}</p> : null}
	</Modal>;
}

const exhaustionText = (char, sheet, t) => t(`sheet.exhaustion.${char.ruleset === "2024" ? "2024" : "2014"}`, exhaustionLoss(char.ruleset, sheet.exhaustion));

/**
 * `char` has the play state of now. `update` is null in a read-only view, and `setState` is null for a viewer who cannot
 * change the play state. For this viewer, the line is there only when something is on the character.
 */
export function OnYou ({char, sheet, idx, policy, update, setState}) {
	const t = useT();
	const {setPopover} = useApp();
	const [dialog, setDialog] = useState(null); // "effect" or "condition"
	const st = char.state;
	const effects = activeEffects(sheet, setState);
	const texts = conditionTexts(sheet, t);
	const openConditions = setState ? () => setDialog("condition") : null;
	const spell = st.concentration ? idx.spells.get(st.concentration) : null;
	const spellName = spell?.name || st.concentration;
	const conditions = st.conditions || [];
	if (!setState && !effects.length && !conditions.length && !sheet.exhaustion && !st.concentration) return null;
	return <div className="on-you" role="group" aria-label={t("sheet.onYou")} data-testid="on-you">
		<span className="small muted" aria-hidden="true">{t("sheet.onYou")}:</span>
		{st.concentration ? <Mark name={t("sheet.concentrationOn", {spell: spellName})} onOpen={spell ? () => setPopover({kind: "spell", entity: spell}) : null} openLabel={`${t("common.details")}: ${spellName}`} onEnd={setState && (() => setState(s => setConcentration(s, null)))} endLabel={t("sheet.concentrationEnd")} /> : null}
		{effects.map(e => <Mark key={e.id} name={e.name} text={effectText(t, e.changes)} mark={e.own ? <ConcentrationMark /> : null} onEnd={setState && e.end} endLabel={t("effects.endOf", {name: e.name})} />)}
		{conditions.map(key => {
			const entity = idx.conditions.get(key);
			const name = conditionName(idx, key);
			return <Mark key={key} bad name={name} text={texts.get(name)} onOpen={entity ? () => setPopover({kind: "condition", entity}) : null} openLabel={`${t("common.details")}: ${name}`} onEnd={setState && (() => setState(s => {
				s.conditions = s.conditions.filter(x => x !== key);
			}))} endLabel={t("effects.endOf", {name})} />;
		})}
		{sheet.exhaustion ? <Mark bad name={`${t("sheet.exhaustion")} ${sheet.exhaustion}`} text={char.ruleset === "2024" ? t("sheet.exhaustion.short", exhaustionLoss(char.ruleset, sheet.exhaustion)) : texts.get(`Exhaustion ${sheet.exhaustion}`)} onOpen={openConditions} openLabel={t("sheet.exhaustionChange")} onEnd={setState && (() => setState(s => {
			s.exhaustion = 0;
		}))} endLabel={t("effects.endOf", {name: t("sheet.exhaustion")})} /> : null}
		{setState ? <span className="on-you__add no-print">
			<button type="button" className="btn btn-xs" aria-haspopup="dialog" onClick={() => setDialog("effect")}>{`+ ${t("effects.new")}`}</button>
			<button type="button" className="btn btn-xs" aria-haspopup="dialog" onClick={openConditions}>{`+ ${t("sheet.condition")}`}</button>
		</span> : null}
		{dialog === "effect" ? <EffectDialogs char={char} sheet={sheet} idx={idx} update={update} setState={setState} onClose={() => setDialog(null)} /> : null}
		{dialog === "condition" ? <ConditionPicker char={char} sheet={sheet} policy={policy} setState={setState} onClose={() => setDialog(null)} /> : null}
	</div>;
}

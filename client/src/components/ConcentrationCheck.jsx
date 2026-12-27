// The Constitution saving throws that are open after damage while the character concentrates. The box stands
// below the hit points. A hit ends nothing by itself: the player rolls (here or with real dice) and decides.
// A mistyped damage is corrected in the box, and the hit points follow (shared/engine/concentration.js).
import {useState} from "react";
import {useT} from "../i18n/index.js";
import {SavedNumber} from "./ui.jsx";
import {rollBonusText} from "./RollBonus.jsx";
import {abilityMod} from "@shared/util.js";
import {d20Expr} from "@shared/dice.js";
import {proficiencyRoll} from "@shared/engine/proficiency.js";
import {concentrationDc, pendingChecks, canAdjustHp, correctHit, mergeHits, closeCheck, setConcentration} from "@shared/engine/concentration.js";

const SAVE_TAGS = ["save", "save.con"];

/** The Constitution save bonus, or its roll with proficiency dice. In a Wild Shape form, the Constitution of the form counts. */
function saveBonus (sheet, form) {
	const {con} = sheet.saves;
	if (!form) return con.dice ?? con.total;
	const effects = sheet.effectBonus.save + sheet.effectBonus["save.con"];
	const fromForm = abilityMod(form.abil[2]) + (con.prof ? sheet.pb : 0) + effects;
	const printed = Number(form.saves.find(([k]) => k === "con")?.[1]) + effects;
	// The number of the form has no die. It counts when it is better than the own one.
	if (printed > fromForm) return printed;
	return con.prof && sheet.pbDie ? proficiencyRoll(sheet.pb, fromForm, [{bonus: sheet.pb, times: 1}]) : fromForm;
}

export function ConcentrationCheck ({char, sheet, features, form, setState, roll, modeOf, idx, canEdit}) {
	const t = useT();
	const [rolled, setRolled] = useState({}); // check id -> total of the roll
	const st = char.state;
	const checks = st ? pendingChecks(st) : [];
	if (!checks.length) return null;
	const spell = idx.spells.get(st.concentration)?.name || st.concentration;
	const warCaster = features.some(f => /^war caster$/i.test(f.name));
	const bonus = saveBonus(sheet, form);
	// At 0 hit points the character is unconscious. A form with its own pool still stands.
	const down = !st.wildShape?.pool && (st.hp.current ?? sheet.hp.max) <= 0;
	const end = () => setState(s => setConcentration(s, null));
	const keep = id => setState(s => closeCheck(s, id));
	const rollSave = async (e, check) => {
		let mode = modeOf(e);
		// War Caster gives advantage. A disadvantage cancels it.
		if (warCaster) mode = mode === "disadvantage" ? "normal" : "advantage";
		const entry = await roll({expression: d20Expr(bonus), label: t("conc.rollLabel", {dc: concentrationDc(check.damage, char.ruleset)}), kind: "save", tags: SAVE_TAGS, mode});
		if (entry) setRolled(r => ({...r, [check.id]: entry.result.total}));
	};

	return <div className="alert alert-warning conc-check no-print" data-testid="concentration-check" role="region" aria-label={t("conc.title", {spell})}>
		<b>{t("conc.title", {spell})}</b>
		<ul className="list-plain">{checks.map(check => {
			const dc = concentrationDc(check.damage, char.ruleset);
			const total = rolled[check.id];
			const passed = total >= dc;
			return <li key={check.id} className="conc-check__hit" data-testid="concentration-hit">
				<label className="row">{t("conc.damage")} <SavedNumber min={0} max={9999} value={check.damage} disabled={!canEdit} style={{width: 76}}
					onSave={n => setState(s => {
						correctHit(s, check.id, n, sheet.hp.max);
					})} /></label>
				<span>{t("conc.save")} <b>DC {dc}</b></span>
				{!canEdit ? null : total == null ? <span className="row">
					<button type="button" className="btn btn-sm btn-primary" onClick={e => rollSave(e, check)}>{t(warCaster ? "conc.rollAdvantage" : "conc.roll", {bonus: rollBonusText(bonus, sheet.rollMods, SAVE_TAGS)})}</button>
					<button type="button" className="btn btn-sm" onClick={() => keep(check.id)}>{t("conc.passed")}</button>
					<button type="button" className="btn btn-sm" onClick={end}>{t("conc.failed")}</button>
				</span> : <span className="row">
					<span role="status">{t(passed ? "conc.rolledPass" : "conc.rolledFail", {total})}</span>
					<button type="button" className={`btn btn-sm${passed ? " btn-primary" : ""}`} onClick={() => keep(check.id)}>{t(passed ? "conc.keep" : "conc.keepAnyway")}</button>
					<button type="button" className={`btn btn-sm${passed ? "" : " btn-primary"}`} onClick={end}>{t("sheet.concentrationEnd")}</button>
				</span>}
				{canAdjustHp(st, check.id) ? null : <span className="small muted conc-check__note">{t("conc.hpChanged")}</span>}
			</li>;
		})}</ul>
		{down ? <p className="row"><span>{t("conc.down")}</span>{canEdit ? <button type="button" className="btn btn-sm btn-primary" onClick={end}>{t("sheet.concentrationEnd")}</button> : null}</p> : null}
		<div className="row">
			{canEdit && checks.length > 1 ? <button type="button" className="btn btn-xs" onClick={() => setState(s => mergeHits(s))}>{t("conc.oneHit")}</button> : null}
			<span className="small muted">{t("conc.hint")}</span>
		</div>
	</div>;
}

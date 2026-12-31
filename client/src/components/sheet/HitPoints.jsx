// Hit points of the sheet: the box with damage, healing and temporary HP, and the death saves.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {applyHpOp, currentHp} from "../../lib/hp-input.js";
import {newState} from "@shared/character.js";
import {d20Expr} from "@shared/dice.js";
import {fmtMod} from "@shared/util.js";
import {d20Tags} from "@shared/engine/roll-mods.js";
import {applyDeathSave} from "@shared/engine/damage.js";
import {HpBar} from "../HpBar.jsx";
import {HpField} from "../HpField.jsx";
import {RollReasons} from "./RollReasons.jsx";
import {partsText} from "./reason-text.js";
import {takeDamage} from "./take-damage.js";
import {DieIcon, IntField, Pips} from "../ui.jsx";

export function HpBox ({char, sheet, setState}) {
	const t = useT();
	const {toast} = useApp();
	const [help, setHelp] = useState(false);
	const st = char.state || newState();
	const max = sheet.hp.max;
	const cur = currentHp(st, max);
	const temp = st.hp.temp || 0;
	const setTemp = n => setState(s => {
		s.hp.temp = Math.max(0, Math.min(999, n));
	});
	const apply = op => {
		if (op.kind === "damage") takeDamage({st, sheet, setState, t, toast}, op);
		else setState(s => applyHpOp(s, max, op));
	};
	const barLabel = `${cur} / ${max}${temp ? `, +${temp} ${t("sheet.tempHpShort")}` : ""}`;
	return <div className="stat hp-box">
		<div className="label">
			{t("sheet.hp")}{" "}
			<button type="button" className="plain-btn hp-help" aria-expanded={help} aria-label={t("sheet.hpHelp")} title={t("sheet.hpHelp")}
				onClick={() => setHelp(!help)}>ⓘ</button>
		</div>
		<div className="hp-fields">
			<span className="hp-field__row">
				{/* "-5" is damage: temporary HP first, then current HP. Temporary HP has its own field. */}
				<HpField value={cur} label={t("sheet.hpCurrent")} title={t("sheet.hpInputHelp")} defense={sheet} onApply={apply} />
				<span className="hp-max">/ {max}</span>
			</span>
			<label className="hp-temp-field">
				<span className="small muted">{t("sheet.tempHp")}</span>
				<IntField className="hp-temp" min={0} max={999} value={temp} aria-label={t("sheet.tempHp")} onCommit={setTemp} />
			</label>
		</div>
		<HpBar cur={cur} max={max} temp={temp} label={barLabel} />
		{help ? <div className="hp-legend small muted">{t("sheet.hpLegend")}</div> : null}
	</div>;
}

/** The successes and failures at 0 HP, with the roll for the next one. */
export function DeathSaves ({st, sheet, setState, canEdit, roll, modeOf}) {
	const t = useT();
	const {toast} = useApp();
	const {success, fail} = st.deathSaves;
	const {total: bonus, dice, parts, critical} = sheet.deathSave;
	const rollSave = async e => {
		const entry = await roll({expression: d20Expr(dice ?? bonus), label: t("sheet.deathSaves"), kind: "save", tags: d20Tags.deathSave, mode: modeOf(e)});
		if (!entry) return;
		const {natural, total} = entry.result;
		const save = {natural, total, critical: critical.from};
		toast(t(`sheet.deathSave.${applyDeathSave(structuredClone(st), save)}`), "info");
		setState(s => applyDeathSave(s, save));
	};
	const setSuccess = v => setState(s => {
		s.deathSaves.success = v;
	});
	const setFail = v => setState(s => {
		s.deathSaves.fail = v;
	});
	return <div className="stat death-saves">
		<div className="label">{t("sheet.deathSaves")}</div>
		<div>{t("sheet.successes")} <Pips max={3} used={success} label={t("sheet.successes")} onSet={setSuccess} /></div>
		<div>{t("sheet.failures")} <Pips max={3} used={fail} label={t("sheet.failures")} onSet={setFail} /></div>
		{canEdit && success < 3 && fail < 3
			? <button className="btn btn-xs" aria-label={t("sheet.deathSaveRoll")} title={t("sheet.deathSaveRoll")} onClick={rollSave}><DieIcon /></button>
			: <span className="small">{t(fail >= 3 ? "sheet.deathDead" : "sheet.deathStable")}</span>}
		{parts.length ? <div className="small muted">{`${fmtMod(dice ?? bonus)}: ${partsText(t, parts)}`}</div> : null}
		{critical.from < 20 ? <div className="small muted">{t("why.deathCritical", critical)}</div> : null}
		<RollReasons mods={sheet.rollMods} tags={d20Tags.deathSave} />
	</div>;
}

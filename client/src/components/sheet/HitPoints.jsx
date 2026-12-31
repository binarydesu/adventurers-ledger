// Hit points of the sheet: the box with damage, healing and temporary HP, and the death saves.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {applyHpOp, currentHp} from "../../lib/hp-input.js";
import {newState} from "@shared/character.js";
import {d20Expr} from "@shared/dice.js";
import {displayName, fmtMod} from "@shared/util.js";
import {d20Tags} from "@shared/engine/roll-mods.js";
import {newItemId} from "@shared/engine/equipment.js";
import {applyDeathSave, defenseNames, diesAtOnce, hitWhileDown, markDead, resistedDamage} from "@shared/engine/damage.js";
import {hpSnapshot, noteHit} from "@shared/engine/concentration.js";
import {HpBar} from "../HpBar.jsx";
import {HpField} from "../HpField.jsx";
import {RollReasons} from "./RollReasons.jsx";
import {partsText} from "./reason-text.js";
import {DieIcon, IntField, Pips} from "../ui.jsx";

/**
 * Puts an input of the HP field into the play state. `hit` is the damage after resistances and the like, or null when
 * the input is not damage.
 */
function changeHp (s, max, op, hit) {
	if (!hit) {
		applyHpOp(s, max, op);
		return;
	}
	const before = hpSnapshot(s);
	const isDead = diesAtOnce(s, hit.damage, max);
	const down = (s.hp.current ?? max) <= 0;
	// One click too many at 0 is no new hit, so it is no failed death save.
	if (down && op.step && !s.hp.temp) return;
	applyHpOp(s, max, {kind: "damage", n: hit.damage});
	if (down && hit.damage > 0) hitWhileDown(s);
	if (isDead) markDead(s);
	// Damage while concentrating asks for a saving throw. A typed new value is a correction, not damage.
	noteHit(s, {id: newItemId(), damage: hit.damage, before, step: op.step});
}

/**
 * The damage of an input after resistances and the like: {damage, reason}. A click without a number is a correction of the
 * value, so nothing changes it.
 */
export const hitOf = (op, defense) => (op.step && !op.type ? {damage: op.n, reason: null} : resistedDamage(op.n, op.type, defense));

/** What a defense did to the damage, with the names of what gives it, or null. */
export function hitText (t, op, {damage, reason}, defense) {
	if (!reason) return null;
	const names = defenseNames(reason, op.type, defense).join(", ");
	return `${t(`sheet.damage.${reason}`, {n: op.n, type: op.type ? displayName(op.type) : t("why.damage"), damage})}${names ? ` (${names})` : ""}`;
}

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
		const hit = op.kind === "damage" ? hitOf(op, sheet) : null;
		const text = hit && hitText(t, op, hit, sheet);
		if (text) toast(text, "info");
		if (hit && diesAtOnce(st, hit.damage, max)) toast(t("sheet.damage.dead", {max}), "error");
		setState(s => changeHp(s, max, op, hit));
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

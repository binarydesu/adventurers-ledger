// Hit points of the sheet: the box with damage, healing and temporary HP, and the death saves.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {applyHpOp, currentHp} from "../../lib/hp-input.js";
import {newState} from "@shared/character.js";
import {displayName} from "@shared/util.js";
import {newItemId} from "@shared/engine/equipment.js";
import {applyDeathSave, hitWhileDown, resistedDamage} from "@shared/engine/damage.js";
import {hpSnapshot, noteHit} from "@shared/engine/concentration.js";
import {HpBar} from "../HpBar.jsx";
import {HpField} from "../HpField.jsx";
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
	const down = (s.hp.current ?? max) <= 0;
	// One click too many at 0 is no new hit, so it is no failed death save.
	if (down && op.step && !s.hp.temp) return;
	applyHpOp(s, max, {kind: "damage", n: hit.damage});
	if (down && hit.damage > 0) hitWhileDown(s);
	// Damage while concentrating asks for a saving throw. A typed new value is a correction, not damage.
	noteHit(s, {id: newItemId(), damage: hit.damage, before, step: op.step});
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
		const hit = op.kind === "damage" ? resistedDamage(op.n, op.type, sheet) : null;
		if (hit?.reason) toast(t(`sheet.damage.${hit.reason}`, {n: op.n, type: displayName(op.type), damage: hit.damage}), "info");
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
export function DeathSaves ({st, setState, canEdit, roll, modeOf}) {
	const t = useT();
	const {toast} = useApp();
	const {success, fail} = st.deathSaves;
	const rollSave = async e => {
		const entry = await roll({expression: "1d20", label: t("sheet.deathSaves"), kind: "save", tags: ["save", "deathSave"], mode: modeOf(e)});
		if (!entry) return;
		const {natural, total} = entry.result;
		toast(t(`sheet.deathSave.${applyDeathSave(structuredClone(st), {natural, total})}`), "info");
		setState(s => applyDeathSave(s, {natural, total}));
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
	</div>;
}

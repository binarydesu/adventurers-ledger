import {useState} from "react";
import {useApp} from "../lib/app.jsx";
import {isAway, useTable} from "../lib/table.js";
import {useT} from "../i18n/index.js";
import {describeRoll} from "@shared/dice.js";

function RollEntry ({e}) {
	const t = useT();
	const r = e.result;
	const d20 = r.natural;
	const cls = d20 === 20 ? "roll roll--max" : d20 === 1 ? "roll roll--min" : "roll";
	return <div className={cls}>
		<div className="roll__label">{[e.characterName || e.username, e.label].filter(Boolean).join(" — ")}{e.secret ? " (secret)" : ""}{r.mode !== "normal" ? ` (${t(`dice.${r.mode}`)})` : ""}</div>
		<div className="row"><span className="roll__total">{r.total}</span><span className="roll__detail">{r.expression}: {describeRoll(r)}</span></div>
		{d20 === 20 ? <div className="small" style={{color: "var(--c-roll-max)"}}>{t("dice.nat20")}</div> : d20 === 1 ? <div className="small" style={{color: "var(--c-roll-min)"}}>{t("dice.nat1")}</div> : null}
	</div>;
}

export function DiceLog () {
	const t = useT();
	const {diceLog, diceOpen, setDiceOpen, roll, rollParty} = useApp();
	const [table] = useTable(diceOpen ? rollParty?.id : null);
	const [expr, setExpr] = useState("");
	if (!diceOpen) return null;
	return <div className="dice-panel" role="complementary" aria-label={t("nav.dice")}>
		<div className="dice-panel__head">
			<b className="grow">{t("dice.title")}</b>
			<button className="plain-btn" aria-label={t("common.close")} onClick={() => setDiceOpen(false)}>{"✕"}</button>
		</div>
		<form className="row" style={{padding: "6px 8px"}} onSubmit={e => {
			e.preventDefault();
			if (expr.trim()) roll({expression: expr.trim(), label: expr.trim()});
		}}>
			<input type="text" value={expr} onChange={e => setExpr(e.target.value)} placeholder={t("dice.expression")} className="grow" maxLength={80} aria-label={t("dice.expression")} />
			<button className="btn btn-sm btn-primary">{t("common.roll")}</button>
		</form>
		<div className="small muted" style={{padding: "0 8px 4px"}}>{!rollParty ? t("dice.local") : isAway(table) ? t("dice.tableClosed") : t("dice.toParty", {party: rollParty.name})}</div>
		<div className="dice-panel__body">{diceLog.length ? diceLog.map(e => <RollEntry key={e.id} e={e} />) : <p className="muted">{t("dice.empty")}</p>}</div>
	</div>;
}

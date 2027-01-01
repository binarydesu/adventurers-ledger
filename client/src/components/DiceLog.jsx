// The dice log: a panel of the app, or the dice roller of the 5etools site that the app is a page of.
import {useCallback, useEffect, useState} from "react";
import {findRoller} from "@backend";
import {useApp} from "../lib/app.jsx";
import {isAway, useTable} from "../lib/table.js";
import {useT} from "../i18n/index.js";
import {describeRoll} from "@shared/dice.js";
import {SiteDiceLog} from "./SiteDiceLog.jsx";

function RollEntry ({e}) {
	const t = useT();
	const {showRoll} = useApp();
	const r = e.result;
	const d20 = e.text ? null : r.natural; // on a roll table, a 20 is only a line
	const cls = d20 === 20 ? "roll roll--max" : d20 === 1 ? "roll roll--min" : "roll";
	return <div className={cls}>
		<div className="roll__label">
			{[e.characterName || e.username, e.label].filter(Boolean).join(" — ")}
			{e.secret ? ` (${t("dice.secretRoll")})` : ""}
			{r.mode !== "normal" ? ` (${t(`dice.${r.mode}`)})` : ""}
		</div>
		<div className="row"><span className="roll__total">{r.total}</span><span className="roll__detail">{r.expression}: {describeRoll(r)}</span>
			{e.secret && e.partyId ? <button type="button" className="btn btn-xs roll__show" aria-label={t("dice.showOne", {name: e.label || r.expression})}
				onClick={() => showRoll(e.id, e.partyId)}>{t("dice.show")}</button> : null}</div>
		{e.text ? <div className="roll__text">{e.text}</div> : null}
		{d20 === 20 ? <div className="small" style={{color: "var(--c-roll-max)"}}>{t("dice.nat20")}</div> : null}
		{d20 === 1 ? <div className="small" style={{color: "var(--c-roll-min)"}}>{t("dice.nat1")}</div> : null}
	</div>;
}

/** Who sees the next roll, and the switch of the DM beside it. */
function WhoSees () {
	const t = useT();
	const {rollParty, diceOpen, allSecret, setAllSecret} = useApp();
	const [table] = useTable(diceOpen ? rollParty?.id : null);
	const whoSees = () => {
		if (!rollParty) return t("dice.local");
		if (allSecret) return t("dice.allSecret");
		return isAway(table) ? t("dice.tableClosed") : t("dice.toParty", {party: rollParty.name});
	};
	return <>
		<span>{whoSees()}</span>
		{rollParty?.dm ? <label title={t("dice.secretHelp")}>
			<input type="checkbox" checked={allSecret} onChange={e => setAllSecret(e.target.checked)} />{" "}
			{t("dice.secret")}
		</label> : null}
	</>;
}

export function DiceLog () {
	const {diceOpen, setDiceOpen} = useApp();
	const [roller, setRoller] = useState(null);
	const noRoller = useCallback(() => setRoller(null), []);
	useEffect(() => {
		findRoller().then(setRoller);
	}, []);
	useEffect(() => {
		if (!diceOpen) return undefined;
		// An open dialog or menu takes the Escape key first. In the capture phase, it is still there.
		const onKey = e => {
			if (e.key === "Escape" && !document.querySelector(".modal, .more-menu__list")) setDiceOpen(false);
		};
		document.addEventListener("keydown", onKey, true);
		return () => document.removeEventListener("keydown", onKey, true);
	}, [diceOpen, setDiceOpen]);
	if (roller) return <SiteDiceLog roller={roller} onFail={noRoller} who={<WhoSees />} />;
	return diceOpen ? <DicePanel /> : null;
}

/** The panel of the app. */
function DicePanel () {
	const t = useT();
	const {diceLog, diceOpen, setDiceOpen, roll} = useApp();
	const [expr, setExpr] = useState("");
	// After a roll, the panel shows the newest roll only, so that it covers little of the page.
	const all = diceOpen === "all";
	const rolls = all ? diceLog : diceLog.slice(0, 1);
	return <div className={`dice-panel${all ? "" : " dice-panel--last"}`} role="complementary" aria-label={t("nav.dice")}>
		<div className="dice-panel__head">
			<b className="grow">{t("dice.title")}</b>
			{all ? null : <button type="button" className="btn btn-xs" onClick={() => setDiceOpen("all")}>{t("dice.showAll")}</button>}
			<button className="plain-btn" aria-label={t("common.close")} onClick={() => setDiceOpen(false)}>{"✕"}</button>
		</div>
		{all ? <form className="row" style={{padding: "6px 8px"}} onSubmit={e => {
			e.preventDefault();
			if (expr.trim()) roll({expression: expr.trim(), label: expr.trim()});
		}}>
			<input type="text" value={expr} onChange={e => setExpr(e.target.value)} placeholder={t("dice.expression")} className="grow" maxLength={80}
				aria-label={t("dice.expression")} />
			<button className="btn btn-sm btn-primary">{t("common.roll")}</button>
		</form> : null}
		<div className="small muted dice-panel__who" style={{padding: all ? "0 8px 4px" : "6px 8px 4px"}}>
			<WhoSees />
		</div>
		<div className="dice-panel__body">{rolls.length ? rolls.map(e => <RollEntry key={e.id} e={e} />) : <p className="muted">{t("dice.empty")}</p>}</div>
	</div>;
}

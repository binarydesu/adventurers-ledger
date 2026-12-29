// The bar above the initiative list of the DM: rounds and turns, the start and the end of the fight, and undo.
import {useT} from "../../i18n/index.js";
import {isRunning, sortInitiative, stepTurn, waitingOf} from "@shared/initiative.js";
import {DieIcon} from "../ui.jsx";

/** `onStart` starts the fight, or asks first while some combatants have no value. */
export function InitBar ({init, change, undo, lastStep, open, onStart, onRollOpen, onEnd, onEmpty}) {
	const t = useT();
	const list = init.combatants;
	const running = isRunning(init);
	const undoTitle = lastStep ? t("init.undoStep", {step: lastStep}) : null;
	let state;
	if (running) {
		state = <>
			<span className="init-bar__state">
				<b>{t("init.round", {n: init.round})}</b>
				{list[init.turn] ? <span>{t("init.turnOf", {name: list[init.turn].name})}</span> : null}
			</span>
			<button type="button" className="btn" disabled={init.round === 1 && init.turn === 0}
				onClick={() => change(now => stepTurn(now, -1), t("init.step.prev"))}>{"←"} {t("init.prev")}</button>
			<button type="button" className="btn btn-primary" disabled={!list.length}
				onClick={() => change(now => stepTurn(now, 1), t("init.next"))}>{t("init.next")} {"→"}</button>
		</>;
	} else {
		let entered = null;
		if (list.length) entered = <span>{open ? t("init.entered", {n: list.length - open, total: list.length}) : t("init.allEntered")}</span>;
		state = <>
			<span className="init-bar__state"><b>{t("init.before")}</b>{entered}</span>
			<button type="button" className="btn btn-primary" disabled={!list.length} onClick={onStart}>{t("init.start")}</button>
		</>;
	}
	let last = null;
	if (running) last = <button type="button" className="btn" title={t("init.endHint")} onClick={onEnd}>{t("init.clear")}</button>;
	else if (list.length || waitingOf(init).length) last = <button type="button" className="btn" onClick={onEmpty}>{t("init.empty.button")}</button>;
	return <div className="init-bar" data-running={running}>
		{state}
		{open ? <button type="button" className="btn" onClick={onRollOpen}><DieIcon /> {t("init.rollOpen", {n: open})}</button> : null}
		<span className="grow" />
		<button type="button" className="btn init-undo" disabled={!lastStep} aria-label={undoTitle ?? t("init.undo")}
			title={undoTitle ?? t("init.undoNone")} onClick={undo}>
			{"↶"} {t("init.undo")}{lastStep ? <span className="small muted">{lastStep}</span> : null}
		</button>
		{list.length > 1 ? <button type="button" className="btn" onClick={() => change(sortInitiative, t("init.sort"))}>{t("init.sort")}</button> : null}
		{last}
	</div>;
}

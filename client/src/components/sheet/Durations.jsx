// How long the things in the line "On you" still last: the text in their label, the dialog that changes it, and the note about
// what ended by itself. The rules are in @shared/engine/timers.js.
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";
import {MAX_ROUNDS} from "@shared/engine/durations.js";
import {capital} from "@shared/util.js";
import {DURATIONS, bringBack, forgetEnded, setTimer, timeLeft} from "@shared/engine/timers.js";

const NONE = "none";
const ROUNDS = Array.from({length: MAX_ROUNDS - 1}, (_, i) => i + 2);

const valueOf = left => (left ? String(left.rounds ?? left.duration) : NONE);
const durationOf = value => (value === NONE ? null : Number(value) || value);
const optionText = (t, value) => (Number(value) ? t("durations.rounds", {n: value}) : t(`durations.${value}`));

/** The time in the label of a thing, or null: "10 rounds", "until your next turn". */
export function timeText (t, state, key) {
	const left = timeLeft(state, key);
	return left ? optionText(t, valueOf(left)) : null;
}

/** `things` are {key, name}. `onNextTurn` is null while a fight of the party counts the turns. */
export function DurationsDialog ({things, state, setState, onNextTurn, onClose}) {
	const t = useT();
	const isCounting = Object.keys(state.timers || {}).length > 0;
	return <Modal title={t("durations.title")} onClose={onClose} footer={<>
		{onNextTurn ? <button type="button" className="btn" disabled={!isCounting} onClick={onNextTurn}>{t("sheet.actions.newTurn")}</button> : null}
		<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.done")}</button>
	</>}>
		<p className="small muted">{t(onNextTurn ? "durations.helpAlone" : "durations.helpFight")}</p>
		{things.length ? <ul className="list-plain durations">{things.map(({key, name}) => {
			const value = valueOf(timeLeft(state, key));
			const rounds = Number(value) > MAX_ROUNDS ? [...ROUNDS, Number(value)] : ROUNDS;
			return <li key={key}><label className="durations__row">
				<b className="grow">{name}</b>
				<select value={value} onChange={e => setState(s => setTimer(s, key, durationOf(e.target.value)))}>
					{[NONE, ...DURATIONS, ...rounds.map(String)].map(one => <option key={one} value={one}>{capital(optionText(t, one))}</option>)}
				</select>
			</label></li>;
		})}</ul> : <p className="muted">{t("durations.nothing")}</p>}
	</Modal>;
}

/** What ended by itself since the start of the own turn, with the way back. `nameOf(key, value)` gives the name of a thing. */
export function EndedNotes ({state, setState, nameOf}) {
	const t = useT();
	if (!state.ended?.length) return null;
	return <ul className="list-plain on-you__ended no-print" role="status" data-testid="ended">{state.ended.map(({key, value}) => {
		const name = nameOf(key, value);
		return <li key={key} className="small">
			<span>{t("durations.over", {name})}</span>
			{setState ? <>
				<button type="button" className="btn btn-xs" aria-label={t("durations.againOf", {name})}
					onClick={() => setState(s => bringBack(s, key))}>{t("durations.again")}</button>
				<button type="button" className="plain-btn effect-chip__end" aria-label={t("durations.closeOf", {name})} title={t("common.close")}
					onClick={() => setState(s => forgetEnded(s, key))}>{"✕"}</button>
			</> : null}
		</li>;
	})}</ul>;
}

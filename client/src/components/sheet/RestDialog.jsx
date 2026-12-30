// The dialog of a short or long rest: roll hit dice, see what the rest changes, then take it. The sheet changes
// only after the confirmation. The rules are in @shared/engine/rest.js.
import {useRef, useState} from "react";
import {useT} from "../../i18n/index.js";
import {Modal, DieIcon} from "../ui.jsx";
import {ModeField} from "./Modes.jsx";
import {spellLevelLabel, fmtMod} from "../../lib/format.js";
import {restState, restChanges, hitDieHeal, newDaysOf} from "@shared/engine/rest.js";
import {dayAmount, dayRolls, usesLeft} from "@shared/engine/counters.js";
import {setMode} from "@shared/engine/modes.js";

/** How long a rest takes in a party with a variant for the rests, or null. The standard length needs no text. */
export const restTime = (t, kind, rests) => (rests ? t(`rest.time.${rests}.${kind}`) : null);

function changeText (t, change, idx) {
	if (change.kind === "slots") return t("rest.change.slots", {level: spellLevelLabel(change.level), count: change.count});
	if (change.kind === "highSlot") return t("rest.change.highSlot", {level: spellLevelLabel(change.level)});
	if (change.kind === "concentration") return t("rest.change.concentration", {spell: idx.spells.get(change.spell)?.name || change.spell});
	return t(`rest.change.${change.kind}`, change);
}

export function RestDialog ({kind, rests, char, sheet, idx, policy, roll, onTake, onClose}) {
	const t = useT();
	const [dice, setDice] = useState([]); // the hit dice rolled in this dialog: {id, die, total}
	const [picks, setPicks] = useState({}); // the Modes that the player changed in this dialog: id -> value
	const [busy, setBusy] = useState(false);
	const modes = [...(sheet.modes || []), ...(sheet.states || [])].filter(m => m.rests.includes(kind));
	// A new day comes with most long rests. A standard short rest has none.
	const newDays = newDaysOf(kind, rests);
	const [newDay, setNewDay] = useState(Boolean(newDays?.usual));
	const days = newDay ? newDays.days : 0;
	const [fullNight, setFullNight] = useState(false); // Epic Heroism: 8 hours in the place of one
	const asksNight = rests === "heroic" && kind === "long" && sheet.spellcasting.slots.some(n => n > 0);
	const rules = {hitDice: dice, newDay: days, halfSlots: asksNight && !fullNight, idx, sourcePolicy: policy};
	const hasDaily = sheet.resources.some(r => r.recharge === "day");
	const state = char.state || {};
	const after = restState(char, sheet, kind, rules);
	const changes = restChanges(state, after, sheet);
	// These charges are rolled with the confirmation.
	const rolls = newDay ? dayRolls(state, sheet.resources) : [];
	// A roll of a party goes through the server. The character can change while it is on its way.
	const latest = useRef(char);
	latest.current = char;
	const free = (die, total) => Math.max(0, total - (state.hitDiceUsed?.[die] || 0) - dice.filter(d => d.die === die).length);
	const con = sheet.mod.con;

	const rollDie = async die => {
		setBusy(true);
		const entry = await roll({expression: `1${die}${con ? (con > 0 ? `+${con}` : con) : ""}`, label: t("sheet.rest.spendHitDie", {die}), kind: "other"});
		setBusy(false);
		if (entry) setDice(list => [...list, {id: entry.id, die, total: hitDieHeal(entry.result.total, char.ruleset)}]);
	};

	const finish = next => {
		for (const [id, value] of Object.entries(picks)) setMode(next, id, value);
		onTake(next);
	};

	const take = async () => {
		if (!rolls.length) return finish(after);
		setBusy(true);
		const regained = {};
		for (const r of rolls) {
			const entry = await roll({expression: dayAmount(r, days), label: t("rest.chargeRoll", {name: r.name}).slice(0, 80), kind: "other"});
			// The roll did not work, for example without a connection. The sheet stays as it is.
			if (!entry) return setBusy(false);
			regained[r.id] = Math.max(0, entry.result.total);
		}
		setBusy(false);
		return finish(restState(latest.current, sheet, kind, {...rules, regained}));
	};

	return <Modal title={t(`rest.title.${kind}`)} onClose={() => !busy && onClose()} footer={<>
		<button type="button" className="btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
		<button type="button" className="btn btn-primary" disabled={busy} onClick={take}>{t(`rest.confirm.${kind}`)}</button>
	</>}>
		<div className="rest-dialog">
			{rests
				? <p className="small muted" data-testid="rest-time">
					{t(`rest.takes.${kind}`, {variant: t(`variant.rests.${rests}`), time: restTime(t, kind, rests)})}
				</p>
				: null}
			{kind === "short" ? <>
				<h4 className="section-title">{t("sheet.hitDice")}</h4>
				<ul className="list-plain rest-dice">{Object.entries(sheet.hitDice).map(([die, total]) => <li key={die}>
					<span className="grow">{t("rest.hitDiceFree", {die, free: free(die, total), total})}</span>
					<button type="button" className="btn btn-sm" disabled={busy || !free(die, total)} onClick={() => rollDie(die)}>
						<DieIcon />{" "}
						{t("rest.rollDie", {die, mod: con ? fmtMod(con) : ""})}
					</button>
				</li>)}</ul>
				{dice.length ? <>
					<ul className="rest-rolled" aria-live="polite">{dice.map(d => <li key={d.id}>{t("rest.rolled", {die: d.die, total: d.total})}</li>)}</ul>
					<p className="small muted">{t("rest.pendingNote")}</p>
				</> : null}
			</> : null}
			{asksNight ? <label className="rest-newday"><input type="checkbox" checked={fullNight} disabled={busy} onChange={e => {
				setFullNight(e.target.checked);
				setNewDay(e.target.checked);
			}} /> <span>{t(sheet.spellcasting.points ? "rest.fullNightPoints" : "rest.fullNight")}</span></label> : null}
			{newDays && hasDaily ? <label className="rest-newday">
				<input type="checkbox" checked={newDay} disabled={busy} onChange={e => setNewDay(e.target.checked)} />{" "}
				<span>{newDays.days > 1 ? t("rest.newDays", {n: newDays.days}) : t("rest.newDay")}</span>
			</label> : null}
			<h4 className="section-title">{t("rest.changes")}</h4>
			{changes.length || rolls.length ? <ul className="rest-changes" data-testid="rest-changes">
				{changes.map((c, i) => <li key={i}>{changeText(t, c, idx)}</li>)}
				{rolls.map(r => <li key={r.id}>{t("rest.change.rolled", {
					name: r.name, amount: dayAmount(r, days), left: usesLeft(state, r), max: r.max
				})}</li>)}
			</ul> : <p className="muted" data-testid="rest-changes">{t("rest.nothing")}</p>}
			{modes.length ? <>
				<h4 className="section-title">{t("rest.modes")}</h4>
				{modes.map(m => <ModeField key={m.id} mode={m} value={Object.hasOwn(picks, m.id) ? picks[m.id] : m.value}
					onPick={value => setPicks({...picks, [m.id]: value})} />)}
			</> : null}
		</div>
	</Modal>;
}

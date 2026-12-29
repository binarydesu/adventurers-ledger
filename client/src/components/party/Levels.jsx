// Levels in a party. The game master chooses how the characters gain levels, releases levels and gives experience
// points (XP). The sheet shows the points of a character. The rules are in shared/leveling.js.
import {useEffect, useState} from "react";
import {post, put} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {LEVELING_MODES, MAX_XP, countedXp, levelIsReady, mayReach} from "@shared/leveling.js";
import {IntField, Modal} from "../ui.jsx";

export const isGated = leveling => Boolean(leveling) && leveling.mode !== "free";
/** Whether a member of the party can gain a level now. */
export const memberReady = (m, leveling) => isGated(leveling) && levelIsReady({leveling, granted: m.granted, level: m.level, xp: m.state?.xp});

/** Give points: the same number to each character, or one number for the group to share. */
function AwardXp ({party, start, onParty, onDone}) {
	const t = useT();
	const {toast} = useApp();
	const [amount, setAmount] = useState(start?.xp || 0);
	const [share, setShare] = useState(Boolean(start?.share));
	const [away, setAway] = useState(start?.absent || []);
	const [sending, setSending] = useState(false);
	const present = party.members.filter(m => !away.includes(m.characterId));
	const heads = present.length + (start?.guests || 0);
	const each = share ? Math.trunc(amount / Math.max(1, heads)) : amount;
	return <form className="award" onSubmit={async e => {
		e.preventDefault();
		setSending(true);
		try {
			const res = await post(`/api/parties/${party.id}/xp`, {awards: Object.fromEntries(present.map(m => [m.characterId, each]))});
			onParty(res.party);
			toast(t("levels.given", {xp: each.toLocaleString(), n: present.length}), "success");
			setAmount(0);
			onDone?.();
		} catch (err) {
			toast(err.message, "error");
		} finally {
			setSending(false);
		}
	}}>
		<div className="row wrap">
			<label className="row">{t("levels.xp")} <IntField value={amount} min={-MAX_XP} max={MAX_XP} onCommit={setAmount} className="award__xp" /></label>
			<span className="btn-group" role="group" aria-label={t("levels.xp")}>{[false, true].map(v => <button key={String(v)} type="button"
				className={`btn btn-sm${share === v ? " active" : ""}`} aria-pressed={share === v} onClick={() => setShare(v)}>
					{t(v ? "levels.shared" : "levels.each")}
				</button>)}</span>
		</div>
		<div className="chips mt" role="group" aria-label={t("levels.who")}>{party.members.map(m => {
			const on = !away.includes(m.characterId);
			return <button key={m.characterId} type="button" className={`chip${on ? " on" : ""}`} aria-pressed={on}
				onClick={() => setAway(on ? [...away, m.characterId] : away.filter(x => x !== m.characterId))}>{m.name}</button>;
		})}</div>
		<div className="row mt">
			<button className="btn btn-primary btn-sm" disabled={!each || !present.length || sending}>{t("levels.give")}</button>
			<span className="small muted">
				{each && present.length ? t("levels.eachGets", {xp: each.toLocaleString()}) : ""}
				{share && start?.guests ? ` ${t("levels.withGuests", {n: start.guests})}` : ""}
			</span>
		</div>
	</form>;
}

/** The points of a fight, from the encounter planner. */
export function AwardDialog ({party, start, onParty, onClose}) {
	const t = useT();
	return <Modal title={t("levels.award")} onClose={onClose} footer={<button type="button" className="btn" onClick={onClose}>{t("common.close")}</button>}>
		<AwardXp party={party} start={start} onParty={onParty} onDone={onClose} />
	</Modal>;
}

export function LevelsDialog ({party, onParty, onClose}) {
	const t = useT();
	const {toast, idx} = useApp();
	const [busy, setBusy] = useState(false);
	const rule = party.leveling || {mode: "free", averageHp: false, multiclass: true, steps: null};
	// The points of each level come from the game data. The party keeps the ones that it started with.
	const steps = rule.steps || idx?.levelXp?.[party.ruleset] || null;
	const send = async call => {
		setBusy(true);
		try {
			onParty((await call()).party);
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};
	const setRule = change => send(() => put(`/api/parties/${party.id}`, {leveling: {...rule, steps, ...change}}));
	const release = levels => send(() => post(`/api/parties/${party.id}/levels`, {levels}));
	const gated = isGated(party.leveling);
	const openLevel = m => mayReach({leveling: party.leveling, granted: m.granted, level: m.level, xp: m.state?.xp});
	const waiting = party.members.filter(m => openLevel(m) <= m.level && m.level < 20);
	return <Modal wide title={t("levels.title")} onClose={onClose}
		footer={<button type="button" className="btn" onClick={onClose}>{t("common.close")}</button>}>
		<fieldset className="levels-modes" disabled={busy}>
			<legend>{t("levels.how")}</legend>
			{LEVELING_MODES.map(mode => <label key={mode} className={`levels-mode${rule.mode === mode ? " on" : ""}`}>
				<input type="radio" name="leveling" checked={rule.mode === mode} disabled={mode === "xp" && !steps} onChange={() => setRule({mode})} />
				<span>
					<b>{t(`levels.mode.${mode}`)}</b>
					<span className="small muted">{t(mode === "xp" && !steps ? "levels.noSteps" : `levels.mode.${mode}.help`)}</span>
				</span>
			</label>)}
		</fieldset>
		<div className="row wrap levels-more">
			<label className="row small">
				<input type="checkbox" disabled={busy} checked={rule.averageHp} onChange={e => setRule({averageHp: e.target.checked})} />{" "}
				{t("levels.averageHp")}
			</label>
			<label className="row small">
				<input type="checkbox" disabled={busy} checked={rule.multiclass} onChange={e => setRule({multiclass: e.target.checked})} />{" "}
				{t("levels.multiclass")}
			</label>
		</div>
		{gated && party.members.length ? <>
			<div className="row wrap levels-head">
				<h3 className="section-title grow">{t("levels.release")}</h3>
				<button type="button" className="btn btn-sm btn-primary" disabled={busy || !waiting.length}
					onClick={() => release(Object.fromEntries(waiting.map(m => [m.characterId, m.level + 1])))}>{t("levels.releaseAll")}</button>
			</div>
			<ul className="levels-list">{party.members.map(m => {
				const max = openLevel(m);
				const xp = rule.mode === "xp" ? countedXp(m.state?.xp, m.level, steps) : null;
				return <li key={m.characterId}>
					<span className="levels-list__who">
						<b>{m.name}</b>{" "}
						<span className="small muted">{t("enc.level", {n: m.level})}{xp !== null ? ` · ${xpText(t, xp, m.level, steps)}` : ""}</span>
					</span>
					{max > m.level ? <span className="pill pill--ok">{t("levels.open", {n: max})}</span> : null}
					<select aria-label={t("levels.upTo", {name: m.name})} title={t("levels.upTo", {name: m.name})} disabled={busy || m.level >= 20} value={max}
						onChange={e => release({[m.characterId]: Number(e.target.value)})}>
						{Array.from({length: 21 - Math.max(1, m.level)}, (_, i) => i + Math.max(1, m.level)).map(n => <option key={n} value={n}
							disabled={n < mayReach({
								leveling: party.leveling, granted: 0, level: m.level, xp: m.state?.xp
							})}>{n === m.level ? t("levels.none") : t("levels.to", {n})}</option>)}
					</select>
				</li>;
			})}</ul>
		</> : null}
		{rule.mode === "xp" && party.members.length ? <>
			<h3 className="section-title">{t("levels.award")}</h3>
			<AwardXp party={party} onParty={onParty} />
		</> : null}
	</Modal>;
}

/** "460 of 500 XP" */
export function xpText (t, xp, level, steps) {
	const next = level < 20 ? steps?.[level] : null;
	return next ? t("levels.xpOf", {xp: xp.toLocaleString(), next: next.toLocaleString()}) : t("enc.xp", {xp: xp.toLocaleString()});
}

/** The experience points on the sheet: a bar to the next level and, where the player may change them, a field. */
export function XpLine ({leveling, onSet, onStop}) {
	const t = useT();
	const {steps, level} = leveling;
	const xp = countedXp(leveling.xp, level, steps);
	const [text, setText] = useState(null);
	useEffect(() => setText(null), [xp]);
	const from = steps?.[level - 1] || 0;
	const next = level < 20 ? steps?.[level] : null;
	const apply = () => {
		const m = /^([+\-−])?\s*(\d{1,8})$/.exec((text || "").trim());
		setText(null);
		if (m) onSet(Math.max(0, Math.min(MAX_XP, m[1] ? xp + (m[1] === "+" ? 1 : -1) * Number(m[2]) : Number(m[2]))));
	};
	return <div className="xp-line" data-testid="xp-line">
		{onSet ? <input type="text" inputMode="tel" autoComplete="off" className="xp-line__field" aria-label={t("levels.xpField")} title={t("levels.xpHelp")}
			value={text ?? String(xp)}
			onFocus={e => e.currentTarget.select()} onChange={e => setText(e.target.value)} onBlur={() => text !== null && apply()} onKeyDown={e => {
				if (e.key === "Enter") e.currentTarget.blur();
				if (e.key === "Escape") setText(null);
			}} /> : <b>{xp.toLocaleString()}</b>}
		<span className="small muted">{next ? t("levels.xpNext", {next: next.toLocaleString(), n: level + 1}) : t("levels.xp")}</span>
		{next ? <span className="hp-bar xp-line__bar" aria-hidden="true">
			<span style={{width: `${Math.max(0, Math.min(100, ((xp - from) / (next - from)) * 100))}%`}} />
		</span> : null}
		{onStop
			? <button type="button" className="plain-btn small" aria-label={t("levels.xpStop")} title={t("levels.xpStop")} onClick={onStop}>✕</button>
			: null}
	</div>;
}

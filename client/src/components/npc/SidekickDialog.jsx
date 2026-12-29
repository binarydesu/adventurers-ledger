// The dialog for the levels of a sidekick (shared/npc/sidekick.js): the class and the first levels, the next level, or the
// last level back. It shows the old and the new values and gives the changed NPC to `onApply`. It stores nothing itself.
import {useId, useMemo, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";
import {Entries} from "../Entries.jsx";
import {NpcChanges} from "./NpcChanges.jsx";
import {averageHp} from "@shared/engine/hit-points.js";
import {MAX_SIDEKICK_LEVEL, missingSpells} from "@shared/npc/sidekick-data.js";
import {averageLevel, changedValues, isTooStrong, sidekickClass, sidekickClasses, takeBack, takeSteps} from "@shared/npc/sidekick.js";
import {textsWithNumbers} from "@shared/npc/npc-numbers.js";
import {ABILITIES, abilityMod, displayName, fmtMod} from "@shared/util.js";

/** The rows for the list of old and new values. */
function changeRows (t, before, after) {
	const attack = a => [t("npc.attack.sum", {n: fmtMod(a.toHit)}), ...a.damage.map(d => [d.dice, d.type].filter(Boolean).join(" "))].join(", ");
	const label = ({id, name}) => {
		const [kind, k] = id.split(".");
		if (id.startsWith("attack:")) return name;
		if (id.startsWith("dc:")) return t("side.row.dc", {name});
		if (ABILITIES.includes(id)) return t(`ability.${id}`);
		if (kind === "save") return t("npc.saveOf", {ability: t(`ability.${k}`)});
		if (kind === "skill") return displayName(k);
		return t({
			hp: "comp.hp", ac: "comp.ac", pb: "npc.pb", initiative: "comp.initiative", passive: "npc.passive", dc: "side.row.spellDc",
			toHit: "side.row.spellHit", cantrips: "side.row.cantrips", spells: "side.row.spells", slots: "side.row.slots"
		}[id]);
	};
	const text = (id, v) => {
		if (v == null) return "–";
		if (id === "hp") return `${v[0] ?? "–"}${v[1] ? ` (${v[1]})` : ""}`;
		if (id === "ac") return v.map(a => a.ac ?? a.special ?? a).join(", ");
		if (["pb", "initiative", "toHit"].includes(id)) return fmtMod(v);
		if (id === "slots") return v.map((n, i) => t("side.slots", {n, level: i + 1})).join(", ") || "–";
		return id.startsWith("attack:") ? attack(v) : String(v).replace(/^-/, "−");
	};
	return changedValues(before, after).map(r => ({
		id: r.id, label: label(r), from: text(r.id, r.from), to: text(r.id, r.to),
		note: r.own ? t("side.row.own") : ["cantrips", "spells"].includes(r.id) && r.to > r.from && missingSpells(after)[r.id] > 0
			? t("side.row.choose")
			: undefined
	}));
}

/** The free texts whose numbers can need a change: only when a value that they can come from changes. */
const textsToCheck = (before, after) => (before.pb !== after.pb || ABILITIES.some(a => abilityMod(before[a]) !== abilityMod(after[a]))
	? textsWithNumbers(after)
	: []);

/** Which score each unclear attack uses. */
function AttackScores ({attacks, answers, onChange}) {
	const t = useT();
	const uid = useId();
	if (!attacks.length) return null;
	return <div className="side-choices">
		{attacks.map(x => <div key={x.key} className="field">
			<label htmlFor={`${uid}${x.key}`}>{t("side.attackScore", {name: x.name})}</label>
			<select id={`${uid}${x.key}`} value={answers[x.key] || ""} onChange={e => onChange({...answers, [x.key]: e.target.value})}>
				<option value="">{t("side.choose")}</option>
				{x.from.map(a => <option key={a} value={a}>{t(`ability.${a}`)}</option>)}
				<option value="none">{t("side.noScore")}</option>
			</select>
		</div>)}
	</div>;
}

/** One level: its features, the roll for the hit points and the choices. `spells` are the ones that a new role brings. */
function Level ({step, spells, answers, onChange, hpError}) {
	const t = useT();
	const uid = useId();
	const nameOf = (d, x) => {
		if (["saves", "scores", "ability"].includes(d.kind)) return t(`ability.${x}`);
		return d.kind === "option" || d.kind === "role" ? x : displayName(x);
	};
	const choice = d => {
		const picks = Array.from({length: d.count}, (_, i) => answers[d.id]?.[i] || "");
		const label = d.kind === "option" || d.kind === "role" ? step.features[d.feature].name : t(`side.${d.kind}`);
		const chosen = d.options?.find(o => o.name === picks[0]);
		const role = d.roles?.find(r => r.name === picks[0]);
		return <div key={d.id} className="field" {...(d.count > 1 ? {role: "group", "aria-labelledby": `${uid}${d.id}`} : {})}>
			<span className="npc-label" id={`${uid}${d.id}`}>{label}</span>
			<div className="side-selects">{picks.map((pick, i) => <select key={i} aria-label={d.count > 1 ? `${label} ${i + 1}` : label} value={pick}
				onChange={e => onChange({...answers, [d.id]: picks.map((x, j) => (j === i ? e.target.value : x))})}>
				<option value="">{t("side.choose")}</option>
				{d.from.filter(x => picks.filter((p, j) => j !== i && p === x).length < (d.room
					? d.room[x]
					: 1)).map(x => <option key={x} value={x}>{nameOf(d, x)}</option>)}
			</select>)}</div>
			{d.kind === "scores" && d.count > 1 ? <span className="hint">{t("side.scoresHint")}</span> : null}
			{d.kind === "ability" ? <span className="hint">{t("side.abilityHint")}</span> : null}
			{role ? <span className="hint">
				{t("side.role", {text: role.text})}
				{spells?.length ? ` ${t("side.role.spells", {names: spells.map(s => s.name).join(", ")})}` : ""}
			</span> : null}
			{chosen ? <div className="small side-option"><Entries entries={chosen.entries} /></div> : null}
		</div>;
	};
	return <fieldset className="npc-group">
		<legend>{t("side.level", {n: step.level})}</legend>
		{step.features.length ? <div className="side-features">{step.features.map((f, i) => <details key={i}>
			<summary>{f.name}</summary>
			<div className="small"><Entries entries={f.entries} /></div>
		</details>)}</div> : null}
		<div className="side-choices">
			<div className="field">
				<label htmlFor={`${uid}hp`}>{t("side.hp", {die: `d${step.faces}`})}</label>
				<input id={`${uid}hp`} type="text" inputMode="numeric" autoComplete="off" maxLength={2} value={answers.hp || ""}
					placeholder={t("side.average", {n: averageHp(step.faces)})} aria-invalid={hpError}
					aria-describedby={hpError ? `${uid}hp-error` : undefined} onChange={e => onChange({...answers, hp: e.target.value})} />
				{hpError ? <p className="field-error small" id={`${uid}hp-error`}>{t("side.hpWrong", {max: step.faces})}</p> : null}
			</div>
			{step.decisions.map(choice)}
		</div>
	</fieldset>;
}

/** The roll of the hit die: null for the average, and NaN for a text that is no roll. */
const rollOf = text => (!text?.trim() ? null : /^\d+$/.test(text.trim()) ? Number(text) : NaN);

/**
 * With `back`, the dialog takes the last level back. `party` is the one of the open page.
 */
export function SidekickDialog ({npc, party, back = false, busy = false, onApply, onClose}) {
	const t = useT();
	const {idx} = useApp();
	const uid = useId();
	const classes = useMemo(() => sidekickClasses(idx), [idx]);
	const old = npc.sidekick?.levels.length || 0;
	const average = averageLevel(party?.members);
	const [key, setKey] = useState(npc.sidekick?.class.key || classes[0]?.key || "");
	const [to, setTo] = useState(old ? old + 1 : Math.min(average || 1, MAX_SIDEKICK_LEVEL));
	const [levels, setLevels] = useState({}); // the answers by the level
	const [attacks, setAttacks] = useState({}); // the scores of the unclear attacks
	const cls = useMemo(() => sidekickClass(idx, key), [idx, key]);
	const name = npc.name || t("npc.one");
	const partyId = party?.id;
	const {result, failed} = useMemo(() => {
		try {
			if (back) return {result: takeBack(npc, {attacks})};
			const answers = Object.fromEntries(Object.entries(levels).map(([n, x]) => [n, {...x, hp: rollOf(x.hp) || null}]));
			return {result: takeSteps(npc, {idx, cls, to, answers: {levels: answers, attacks}, parties: partyId ? [{id: partyId}] : []})};
		} catch (e) {
			return {failed: e.message}; // the NPC would have too many or too long texts
		}
	}, [npc, back, idx, cls, to, levels, attacks, partyId]);
	const steps = result?.steps || [];
	const wrongHp = step => {
		const roll = rollOf(levels[step.level]?.hp);
		return roll !== null && !(roll >= 1 && roll <= step.faces);
	};
	const wrong = steps.some(wrongHp);
	const rows = useMemo(() => (result ? changeRows(t, npc, result.npc) : []), [result, npc, t]);
	const title = back ? t("side.back.title", {name, n: old}) : old ? t("side.next.title", {name}) : t("side.make.title", {name});
	const missing = result?.missing || 0;
	// The spells of the class have the name of their feature. A copy of a monster can have such a trait already.
	const twice = !back
		&& npc.trait.find(x => steps.some(s => s.decisions.some(d => (d.kind === "role" || d.kind === "ability")
			&& x.name.toLowerCase().startsWith(s.features[d.feature].name.toLowerCase()))));
	return <Modal title={title} onClose={onClose} variant="side" footer={<>
		<span className="small muted npc-state" role="status">{missing ? t(missing === 1 ? "side.missing.one" : "side.missing", {n: missing}) : ""}</span>
		<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
		<button type="button" className="btn btn-primary" disabled={!result || wrong || busy} onClick={() => onApply(result.npc)}>{back
			? t("side.back", {n: old})
			: t("side.apply", {n: to})}</button>
	</>}>
		<div className="side-levels">
			{failed ? <div className="alert alert-danger" role="alert">{failed}</div> : null}
			{back ? <p>{old > 1 ? t("side.back.text", {n: old}) : t("side.back.last")}</p> : <>
				{!old && isTooStrong(npc) ? <div className="alert alert-warning">{t("side.strong", {cr: npc.cr})}</div> : null}
				<div className="side-choices">
					{old ? null : <div className="field">
						<label htmlFor={`${uid}class`}>{t("side.class")}</label>
						<select id={`${uid}class`} value={key} onChange={e => {
							setKey(e.target.value);
							setLevels({});
							setAttacks({});
						}}>{classes.map(c => <option key={c.key} value={c.key}>{c.name} ({c.source})</option>)}</select>
					</div>}
					<div className="field">
						<label htmlFor={`${uid}to`}>{t(old ? "side.toLevel" : "side.startLevel")}</label>
						<select id={`${uid}to`} value={to} onChange={e => setTo(Number(e.target.value))}>
						{Array.from({length: MAX_SIDEKICK_LEVEL - old}, (_, i) => old + 1 + i).map(n => <option key={n} value={n}>{n}</option>)}
						</select>
						{average ? <span className="hint">{t("side.partyLevel", {n: average})}</span> : null}
					</div>
				</div>
				{twice ? <p className="small">{t("side.twice", {trait: twice.name})}</p> : null}
				{steps[0]?.notes.length ? <div className="small side-notes"><Entries entries={steps[0].notes} /></div> : null}
			</>}
			{steps.map(step => <Level key={step.level} step={step} spells={result.npc.sidekick?.spells.slice(npc.sidekick?.spells.length || 0)}
				answers={levels[step.level] || {}} hpError={wrongHp(step)} onChange={x => setLevels(now => ({...now, [step.level]: x}))} />)}
			<AttackScores attacks={back ? result?.attacks || [] : steps.flatMap(s => s.attacks)} answers={attacks} onChange={setAttacks} />
		</div>
		<section className="side-changes" aria-label={t("side.changes")}>
			<h4 className="npc-changes__title">{t("side.changes")}</h4>
			<NpcChanges rows={rows} texts={result ? textsToCheck(npc, result.npc) : []} />
		</section>
	</Modal>;
}

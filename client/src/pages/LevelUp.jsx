// Focused level-up dialog: class (incl. multiclass), hit points, new features and decisions.
import {useEffect, useMemo, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {sourceText} from "../lib/source-text.js";
import {navigate} from "../lib/router.js";
import {useCharacter} from "../lib/character.js";
import {Spinner, DieIcon} from "../components/ui.jsx";
import {spellLevelLabel} from "../lib/format.js";
import {Entries} from "../components/Entries.jsx";
import {ChoiceList} from "../components/Choices.jsx";
import {availableOptions} from "@shared/engine/randomize.js";
import {answer, openByAge} from "@shared/engine/decisions.js";
import {levelChanges, levelSwaps, swapped} from "@shared/engine/level-changes.js";
import {evaluate} from "@shared/engine/evaluate.js";
import {averageHp} from "@shared/engine/hit-points.js";
import {classKey} from "@shared/engine/data-index.js";
import {multiclassRequirement, meetsRequirement, requirementText} from "@shared/engine/multiclass.js";
import {hasPlan, planOf, takePlan, tidyPlan} from "@shared/engine/plan.js";
import {displayName, fmtMod} from "@shared/util.js";
import {XpLine} from "../components/Levels.jsx";
import {cryptoRandInt} from "@shared/dice.js";

/** A decision belongs to a set of decisions if it is in it, or follows from one that is in it. */
function isShown (shown, id) {
	if (!shown) return false;
	if (shown.has(id)) return true;
	for (const s of shown) if (id.startsWith(`${s}:`) || id.startsWith(`feat:${s}:`)) return true;
	return false;
}

/** One line of "What changes". A counter without a limit has no number. */
export function changeText (t, c) {
	const number = n => (n === null ? t("sheet.unlimited") : n);
	const name = c.labelKey ? t(c.labelKey, c.params) : c.name;
	return t(`levelup.change.${c.kind}`, {name, level: c.level ? spellLevelLabel(c.level) : "", from: number(c.from), to: number(c.to)});
}

/** The names of planned entries that the character could not take. */
function lostText (t, result, {id, value}) {
	const d = [...result.choices, ...result.pools].find(x => x.id === id);
	const names = (Array.isArray(value) ? value : [value]).filter(v => typeof v === "string").map(v => {
		const parts = v.split("|");
		return displayName(id.startsWith("subclass:") ? parts[2] || parts[0] : parts[0]);
	});
	return `${d ? t(d.labelKey, d.params) : ""}${names.length ? `: ${names.join(", ")}` : ""}`;
}

/** One choice that the new level lets the player replace: the old entry and the new one. */
function SwapRow ({swap, value, onChange}) {
	const t = useT();
	const {idx} = useApp();
	const name = t(swap.labelKey, swap.params);
	const levels = [...new Set(swap.options.map(o => o.level ?? null))];
	const option = o => <option key={o.value} value={o.value}>{o.label}{o.source ? ` (${sourceText(idx, o.source)})` : ""}</option>;
	return <div className="level-swap" data-testid="level-swap">
		<span className="level-swap__label">{name}</span>
		<select value={value?.from || ""} aria-label={t("levelup.swapFrom", {name})} onChange={e => onChange(e.target.value ? {from: e.target.value, to: value?.to || ""} : null)}>
			<option value="">{t("levelup.swapKeep")}</option>
			{swap.value.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
		</select>
		{value?.from ? <>
			<span className="small">{t("levelup.swapWith")}</span>
			<select value={value.to} aria-label={t("levelup.swapTo", {name})} onChange={e => onChange({...value, to: e.target.value})}>
				<option value="">{t("levelup.swapPick")}</option>
				{levels.length > 1 ? levels.map(l => <optgroup key={l} label={spellLevelLabel(l || 0)}>{swap.options.filter(o => (o.level ?? null) === l).map(option)}</optgroup>) : swap.options.map(option)}
			</select>
		</> : null}
	</div>;
}

export function LevelUpPage ({id}) {
	const t = useT();
	const {idx} = useApp();
	const C = useCharacter(id);
	const [cls, setCls] = useState(null);
	const [hpMode, setHpMode] = useState("avg");
	const [rolled, setRolled] = useState(null);
	/** Another class has another hit die, so a roll does not stay. */
	const pickClass = key => {
		setCls(key);
		setHpMode("avg");
		setRolled(null);
	};
	const [done, setDone] = useState(false);
	const [usePlan, setUsePlan] = useState(true);
	const [lost, setLost] = useState([]); // planned entries that are not available any more
	const [swaps, setSwaps] = useState({}); // {decision id: {from, to}} for the choices that the player replaces
	// Decisions stay visible after they are made, so they can be compared and read. Those of the new level and
	// those that were open before stand apart: {fresh: Set, older: Set}.
	const [shown, setShown] = useState(null);
	// A refresh after "Level up" shows the same decisions again (kept for this browser tab).
	const storeKey = `ledger:levelup:${id}`;
	const levelCount = C.char?.levels?.length;
	useEffect(() => {
		if (done || levelCount == null) return;
		try {
			const saved = JSON.parse(sessionStorage.getItem(storeKey) || "null");
			if (saved && saved.level === levelCount && Array.isArray(saved.fresh) && Array.isArray(saved.older)) {
				setShown({fresh: new Set(saved.fresh), older: new Set(saved.older)});
				if (Array.isArray(saved.lost)) setLost(saved.lost);
				setDone(true);
			}
		} catch { /* storage not available */ }
	}, [storeKey, levelCount, done]);
	const finish = () => {
		try {
			sessionStorage.removeItem(storeKey);
		} catch { /* storage not available */ }
		navigate(`/c/${id}/sheet`);
	};
	const opts = useMemo(() => (C.char && idx ? availableOptions(idx, C.char.ruleset, C.policy) : null), [C.char?.ruleset, C.policy, idx]);
	if (C.error) return <div className="alert alert-danger">{C.error}</div>;
	if (!C.char || !C.result || !opts || !C.partyKnown) return <Spinner label={t("common.loading")} />;
	if (C.readOnly) return <div className="alert alert-warning">{t("sheet.readOnly")}</div>;
	const {char, result} = C;
	const levels = char.levels || [];
	const nextLevel = levels.length + 1;
	if (done) {
		const fresh = shown?.fresh || new Set();
		const older = shown?.older || new Set();
		// A decision that follows from another one stands where that one stands.
		const isFresh = decision => fresh.has(decision) || (!older.has(decision) && isShown(fresh, decision));
		const isOlder = decision => !isFresh(decision) && isShown(older, decision);
		const list = belongs => <ChoiceList result={result} char={char} onChange={C.update} filter={c => belongs(c.id)} poolFilter={p => belongs(p.id)} sourcePolicy={C.policy} />;
		return <div>
			<h2 className="section-title">{t("levelup.title", {n: levels.length})}</h2>
			<div data-testid="levelup-new">
				{lost.length ? <div className="alert alert-warning" role="status" data-testid="plan-lost"><b>{t("plan.lost")}</b><ul>{lost.map(l => <li key={l.id}>{lostText(t, result, l)}</li>)}</ul></div> : null}
				<p className="small muted">{fresh.size ? t("levelup.choicesHint") : t("levelup.noChoices")}</p>
				{fresh.size ? list(isFresh) : null}
			</div>
			{older.size ? <details className="levelup-older mt" data-testid="levelup-older">
				<summary>{t("levelup.older", {n: older.size})}</summary>
				<p className="small muted">{t("levelup.olderHint")}</p>
				{list(isOlder)}
			</details> : null}
			<div className="row mt"><button className="btn btn-primary" onClick={finish}>{t("common.done")}</button></div>
		</div>;
	}
	if (levels.length >= 20) return <div className="alert alert-info">{t("levelup.max")}</div>;
	if (!levels.length) {
		navigate(`/c/${id}/build/class`);
		return null;
	}
	const {rule} = C.leveling;
	if (nextLevel > C.leveling.max) return <div>
		<h2 className="section-title">{t("levelup.title", {n: nextLevel})}</h2>
		<div className="panel" data-testid="level-locked"><div className="panel__body">
			<p><b>{t(`levels.locked.${rule.mode}`, {n: nextLevel})}</b></p>
			{rule.mode === "xp" ? <XpLine leveling={C.leveling} /> : null}
			<p className="small muted">{t("levels.lockedHint")}</p>
			<div className="row">
				<a className="btn btn-primary" href={`#/c/${id}/plan`}>{t("plan.button")}</a>
				<a className="btn" href={`#/c/${id}/sheet`}>{t("common.back")}</a>
			</div>
		</div></div>
	</div>;
	const current = [...new Set(levels.map(l => l.class))];
	// The planned class is chosen from the start, when the character can still take it.
	const plannedKey = hasPlan(char) ? planOf(char).levels[levels.length].class : null;
	const canPlan = plannedKey && (current.includes(plannedKey) || (rule?.multiclass !== false && opts.classes.some(c => classKey(c) === plannedKey)));
	const chosenKey = cls || (canPlan ? plannedKey : current[current.length - 1]);
	const chosen = idx.classes.get(chosenKey);
	const faces = chosen?.hd?.faces || 8;
	const avg = averageHp(faces);
	const scores = result.sheet.scores;
	const newClasses = rule?.multiclass === false ? [] : opts.classes.filter(c => !current.includes(classKey(c))).sort((a, b) => a.name.localeCompare(b.name));
	const isNew = !current.includes(chosenKey);
	// A new class has to meet its own prerequisite, and so has every class that the character already has.
	const needed = (isNew ? [chosen, ...current.map(k => idx.classes.get(k))] : []).map(c => ({name: c?.name, requirement: multiclassRequirement(c)}));
	const unmet = needed.filter(n => !meetsRequirement(n.requirement, scores));

	// Preview the character after the level-up to show what is gained.
	const preview = (() => {
		const next = {...char, levels: [...levels, {class: chosenKey, hp: hpMode === "roll" && rolled ? rolled : null}]};
		const res = evaluate(next, idx, {sourcePolicy: C.policy});
		const gained = res.features.filter(f => f.origin?.charLevel === nextLevel && !f.hiddenInList);
		const newChoices = res.choices.filter(c => c.missing && (c.level === nextLevel || String(c.id).startsWith(`L${nextLevel}:`) || c.origin?.charLevel === nextLevel || c.id.startsWith("subclass:")));
		return {next, res, gained, newChoices};
	})();
	const changes = levelChanges(result, preview.res);
	const offered = levelSwaps(result, preview.res, chosenKey);
	// Only a replacement that is complete counts. One that is begun holds the button back.
	const chosenSwaps = offered.filter(s => swaps[s.id]?.from);
	const halfDone = chosenSwaps.some(s => !swaps[s.id].to);

	return <div>
		<h2 className="section-title">{t("levelup.title", {n: nextLevel})}</h2>
		{plannedKey ? <div className="alert alert-info" data-testid="plan-note">
			{canPlan ? <label className="row"><input type="checkbox" checked={usePlan && chosenKey === plannedKey} disabled={chosenKey !== plannedKey} onChange={e => setUsePlan(e.target.checked)} /> <span>{t("plan.take")} ({idx.classes.get(plannedKey)?.name})</span></label>
				: <span>{t("plan.classLost", {name: displayName(plannedKey.split("|")[0])})}</span>}
		</div> : null}
		<div className="panel"><div className="panel__body">
			<h3>{t("levelup.class")}</h3>
			<div className="chips mb">{current.map(k => <button key={k} className={`chip${chosenKey === k ? " on" : ""}`} onClick={() => chosenKey !== k && pickClass(k)}>{idx.classes.get(k)?.name} {(result.sheet.classes.find(c => c.key === k)?.level || 0) + 1}</button>)}</div>
			{newClasses.length ? <label className="row small">{t("levelup.newClass")}:
				<select value={isNew ? chosenKey : ""} onChange={e => pickClass(e.target.value || null)}>
					<option value="">{"—"}</option>
					{newClasses.map(c => {
						const text = requirementText(multiclassRequirement(c));
						return <option key={classKey(c)} value={classKey(c)}>{c.name} ({sourceText(idx, c.source)}){text ? ` — ${text}` : ""}</option>;
					})}
				</select>
			</label> : null}
			{unmet.map(n => <div key={n.name} className="alert alert-warning mt" data-testid="multiclass-warning">{t("warn.multiclassPrereq", {cls: n.name})} ({requirementText(n.requirement)})</div>)}
			<h3 className="mt">{t("levelup.hp")}</h3>
			<div className="row">
				<button className={`btn btn-sm${hpMode === "avg" ? " active" : ""}`} onClick={() => setHpMode("avg")}>{t("levelup.avg", {n: avg})}</button>
				{rule?.averageHp ? <span className="small muted">{t("levels.averageHp")}</span> : <button className={`btn btn-sm${hpMode === "roll" ? " active" : ""}`} onClick={() => {
					setHpMode("roll");
					setRolled(cryptoRandInt(faces));
				}}><DieIcon /> {t("levelup.roll", {die: `d${faces}`})}</button>}
				{hpMode === "roll" && rolled ? <span>{t("levelup.rolled", {n: rolled})}</span> : null}
				<span className="muted small">{t("levelup.plusCon", {mod: fmtMod(result.sheet.mod.con)})}</span>
			</div>
		</div></div>
		<div className="panel"><div className="panel__head"><h3 className="panel__title">{t("levelup.gains")}</h3></div>
			<div className="panel__body">
			{changes.length ? <div className="mb" data-testid="level-changes"><b>{t("levelup.changes")}</b><ul className="level-changes">{changes.map((c, i) => <li key={i}>{changeText(t, c)}</li>)}</ul></div> : null}
			{preview.gained.length ? preview.gained.map((f, i) => <details key={i} className="feature" open={i < 2}>
				<summary><span className="name">{f.name}</span></summary><div className="body"><Entries entries={f.entries} ctx={{label: f.name}} /></div>
			</details>) : <p className="muted">{"—"}</p>}
			{preview.newChoices.length ? <p className="small mt">{preview.newChoices.length} {t("builder.decisions").toLowerCase()}: {preview.newChoices.map(c => t(c.labelKey, c.params)).join(", ")}</p> : null}
			</div>
		</div>
		{offered.length ? <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("levelup.swap")}</h3></div><div className="panel__body">
			<p className="small muted">{t("levelup.swapHint")}</p>
			{offered.map(s => <SwapRow key={s.id} swap={s} value={swaps[s.id]} onChange={v => setSwaps({...swaps, [s.id]: v})} />)}
		</div></div> : null}
		<div className="row">
			<button className="btn" onClick={() => navigate(`/c/${id}/sheet`)}>{t("common.cancel")}</button>
			<button className="btn btn-primary" disabled={halfDone} onClick={() => {
				let next = {char: preview.next, result: preview.res};
				for (const s of chosenSwaps) next = answer(next.char, idx, s.id, swapped(next.result, s, swaps[s.id].from, swaps[s.id].to), {sourcePolicy: C.policy});
				const ages = openByAge(result, next.result);
				const planned = plannedKey && usePlan && chosenKey === plannedKey ? takePlan(next.char, idx, result, {sourcePolicy: C.policy}) : {char: tidyPlan(next.char), lost: []};
				C.update(planned.char);
				setLost(planned.lost);
				setShown({fresh: new Set(ages.fresh), older: new Set(ages.older)});
				setDone(true);
				try {
					sessionStorage.setItem(storeKey, JSON.stringify({level: nextLevel, ...ages, lost: planned.lost}));
				} catch { /* storage not available */ }
			}}>{t("levelup.confirm")}</button>
		</div>
	</div>;
}

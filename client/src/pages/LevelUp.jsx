// Focused level-up dialog: class (incl. multiclass), hit points, new features and decisions.
import {useEffect, useMemo, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {navigate} from "../lib/router.js";
import {useCharacter} from "../lib/character.js";
import {Spinner, DieIcon} from "../components/ui.jsx";
import {Entries} from "../components/Entries.jsx";
import {ChoiceList} from "../components/Choices.jsx";
import {availableOptions} from "@shared/engine/randomize.js";
import {openByAge} from "@shared/engine/decisions.js";
import {evaluate} from "@shared/engine/evaluate.js";
import {classKey} from "@shared/engine/data-index.js";
import {multiclassRequirement, meetsRequirement, requirementText} from "@shared/engine/multiclass.js";
import {cryptoRandInt} from "@shared/dice.js";

/** A decision belongs to a set of decisions if it is in it, or follows from one that is in it. */
function isShown (shown, id) {
	if (!shown) return false;
	if (shown.has(id)) return true;
	for (const s of shown) if (id.startsWith(`${s}:`) || id.startsWith(`feat:${s}:`)) return true;
	return false;
}

export function LevelUpPage ({id}) {
	const t = useT();
	const {idx} = useApp();
	const C = useCharacter(id);
	const [cls, setCls] = useState(null);
	const [hpMode, setHpMode] = useState("avg");
	const [rolled, setRolled] = useState(null);
	const [done, setDone] = useState(false);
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
	if (!C.char || !C.result || !opts) return <Spinner label={t("common.loading")} />;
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
	const current = [...new Set(levels.map(l => l.class))];
	const chosenKey = cls || current[current.length - 1];
	const chosen = idx.classes.get(chosenKey);
	const faces = chosen?.hd?.faces || 8;
	const avg = Math.floor(faces / 2) + 1;
	const scores = result.sheet.scores;
	const newClasses = opts.classes.filter(c => !current.includes(classKey(c))).sort((a, b) => a.name.localeCompare(b.name));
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

	return <div>
		<h2 className="section-title">{t("levelup.title", {n: nextLevel})}</h2>
		<div className="panel"><div className="panel__body">
			<h3>{t("levelup.class")}</h3>
			<div className="chips mb">{current.map(k => <button key={k} className={`chip${chosenKey === k ? " on" : ""}`} onClick={() => setCls(k)}>{idx.classes.get(k)?.name} {(result.sheet.classes.find(c => c.key === k)?.level || 0) + 1}</button>)}</div>
			<label className="row small">{t("levelup.newClass")}:
				<select value={isNew ? chosenKey : ""} onChange={e => setCls(e.target.value || null)}>
					<option value="">{"—"}</option>
					{newClasses.map(c => {
						const text = requirementText(multiclassRequirement(c));
						return <option key={classKey(c)} value={classKey(c)}>{c.name} ({c.source}){text ? ` — ${text}` : ""}</option>;
					})}
				</select>
			</label>
			{unmet.map(n => <div key={n.name} className="alert alert-warning mt" data-testid="multiclass-warning">{t("warn.multiclassPrereq", {cls: n.name})} ({requirementText(n.requirement)})</div>)}
			<h3 className="mt">{t("levelup.hp")}</h3>
			<div className="row">
				<button className={`btn btn-sm${hpMode === "avg" ? " active" : ""}`} onClick={() => setHpMode("avg")}>{t("levelup.avg", {n: avg})}</button>
				<button className={`btn btn-sm${hpMode === "roll" ? " active" : ""}`} onClick={() => {
					setHpMode("roll");
					setRolled(cryptoRandInt(faces));
				}}><DieIcon /> {t("levelup.roll", {die: `d${faces}`})}</button>
				{hpMode === "roll" && rolled ? <span>{t("levelup.rolled", {n: rolled})}</span> : null}
				<span className="muted small">+ CON {result.sheet.mod.con >= 0 ? "+" : ""}{result.sheet.mod.con}</span>
			</div>
		</div></div>
		<div className="panel"><div className="panel__head"><h3 className="panel__title">{t("levelup.gains")}</h3><span className="small muted">HP {result.sheet.hp.max} {"→"} {preview.res.sheet.hp.max}</span></div>
			<div className="panel__body">{preview.gained.length ? preview.gained.map((f, i) => <details key={i} className="feature" open={i < 2}>
				<summary><span className="name">{f.name}</span></summary><div className="body"><Entries entries={f.entries} ctx={{label: f.name}} /></div>
			</details>) : <p className="muted">{"—"}</p>}
			{preview.newChoices.length ? <p className="small mt">{preview.newChoices.length} {t("builder.decisions").toLowerCase()}: {preview.newChoices.map(c => t(c.labelKey, c.params)).join(", ")}</p> : null}
			</div>
		</div>
		<div className="row">
			<button className="btn" onClick={() => navigate(`/c/${id}/sheet`)}>{t("common.cancel")}</button>
			<button className="btn btn-primary" onClick={() => {
				C.update(preview.next);
				const ages = openByAge(result, preview.res);
				setShown({fresh: new Set(ages.fresh), older: new Set(ages.older)});
				setDone(true);
				try {
					sessionStorage.setItem(storeKey, JSON.stringify({level: nextLevel, ...ages}));
				} catch { /* storage not available */ }
			}}>{t("levelup.confirm")}</button>
		</div>
	</div>;
}

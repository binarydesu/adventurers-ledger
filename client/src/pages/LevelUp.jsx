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
import {evaluate} from "@shared/engine/evaluate.js";
import {classKey} from "@shared/engine/data-index.js";
import {cryptoRandInt} from "@shared/dice.js";

function reqText (req) {
	if (!req) return "";
	if (Array.isArray(req.or)) return req.or.map(alt => Object.entries(alt).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(" & ")).join(" or ");
	return Object.entries(req).filter(([k]) => k.length === 3).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(" & ");
}

/** A decision belongs to the level-up if it was open when the level was added, or depends on such a decision. */
function isShown (shown, id) {
	if (!shown) return false;
	if (shown.has(id)) return true;
	for (const s of shown) if (id.startsWith(`${s}:`) || id.startsWith(`feat:${s}:`)) return true;
	return false;
}

function meetsReq (req, scores) {
	if (!req) return true;
	if (Array.isArray(req.or)) return req.or.some(alt => Object.entries(alt).every(([ab, v]) => (scores[ab] ?? 0) >= v));
	return Object.entries(req).filter(([k]) => k.length === 3).every(([ab, v]) => (scores[ab] ?? 0) >= v);
}

export function LevelUpPage ({id}) {
	const t = useT();
	const {idx} = useApp();
	const C = useCharacter(id);
	const [cls, setCls] = useState(null);
	const [hpMode, setHpMode] = useState("avg");
	const [rolled, setRolled] = useState(null);
	const [done, setDone] = useState(false);
	// Decisions of the new level stay visible after they are made, so they can be compared and read.
	const [shown, setShown] = useState(null);
	// A refresh after "Level up" shows the same decisions again (kept for this browser tab).
	const storeKey = `ledger:levelup:${id}`;
	const levelCount = C.char?.levels?.length;
	useEffect(() => {
		if (done || levelCount == null) return;
		try {
			const saved = JSON.parse(sessionStorage.getItem(storeKey) || "null");
			if (saved && saved.level === levelCount && Array.isArray(saved.shown)) {
				setShown(new Set(saved.shown));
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
		return <div>
			<h2 className="section-title">{t("levelup.title", {n: levels.length})}</h2>
			<p className="small muted">{shown?.size ? t("levelup.choicesHint") : t("levelup.noChoices")}</p>
			<ChoiceList result={result} char={char} onChange={C.update} filter={c => isShown(shown, c.id)} poolFilter={p => isShown(shown, p.id)} sourcePolicy={C.policy} />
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
	const mcReqs = isNew ? [chosen?.multiclassing?.requirements, ...current.map(k => idx.classes.get(k)?.multiclassing?.requirements)] : [];
	const mcOk = mcReqs.every(r => meetsReq(r, scores));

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
					{newClasses.map(c => <option key={classKey(c)} value={classKey(c)}>{c.name} ({c.source}){c.multiclassing?.requirements ? ` — ${reqText(c.multiclassing.requirements)}` : ""}</option>)}
				</select>
			</label>
			{isNew && !mcOk ? <div className="alert alert-warning mt">{t("warn.multiclassPrereq", {cls: chosen?.name})} ({mcReqs.filter(Boolean).map(reqText).join("; ")})</div> : null}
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
				const open = [...preview.res.choices.filter(c => c.missing), ...preview.res.pools.filter(p => p.value.length < Math.min(p.limit, p.options.length))].map(c => c.id);
				setShown(new Set(open));
				setDone(true);
				try {
					sessionStorage.setItem(storeKey, JSON.stringify({level: nextLevel, shown: open}));
				} catch { /* storage not available */ }
			}}>{t("levelup.confirm")}</button>
		</div>
	</div>;
}

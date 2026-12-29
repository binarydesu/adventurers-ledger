// The plan for the levels to come. The player chooses the class and the decisions of each later level. The character
// does not change: at the level-up, the player takes over what the plan has. The rules are in shared/engine/plan.js.
import {useMemo, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {sourceText} from "../lib/source-text.js";
import {navigate} from "../lib/router.js";
import {useCharacter} from "../lib/character.js";
import {PageWait} from "../components/ui.jsx";
import {Entries} from "../components/Entries.jsx";
import {ChoiceList} from "../components/builder/Choices.jsx";
import {SaveConflicts} from "../components/SaveConflicts.jsx";
import {changeText} from "../components/builder/level-up.js";
import {availableOptions} from "@shared/engine/randomize.js";
import {levelChanges} from "@shared/engine/level-changes.js";
import {classKey} from "@shared/engine/data-index.js";
import {multiclassRequirement, meetsRequirement, requirementText} from "@shared/engine/multiclass.js";
import {atLevel, broughtBy, planAnswers, planClass, plannedLevel} from "@shared/engine/plan.js";

export function PlanPage ({id}) {
	const t = useT();
	const {idx, toast} = useApp();
	const C = useCharacter(id);
	const [chosen, setChosen] = useState(null);
	const {char, result} = C;
	const ruleset = char?.ruleset;
	const opts = useMemo(() => (ruleset && idx ? availableOptions(idx, ruleset, C.policy) : null), [ruleset, C.policy, idx]);
	const has = char?.levels?.length || 0;
	const top = char ? plannedLevel(char) : 0;
	const level = Math.max(has + 1, Math.min(top, chosen ?? has + 1));
	const planned = top > has;
	const shown = useMemo(() => {
		if (!planned || !result || !idx) return null;
		const at = n => (n === has ? {char, result} : atLevel(char, idx, n, result, {sourcePolicy: C.policy}));
		return {old: at(level - 1), now: at(level)};
	}, [char, result, idx, level, planned, has, C.policy]);
	if (C.error || !char || !result || !opts) return <PageWait error={C.error} retry={C.reload} />;
	if (C.readOnly) return <div className="alert alert-warning">{t("sheet.readOnly")}</div>;
	if (!has) {
		navigate(`/c/${id}/build/class`);
		return null;
	}
	const multiclass = C.leveling.rule?.multiclass !== false;
	const classAt = n => (char.levels[n - 1] || char.plan?.levels[n - 1])?.class;
	const nameOf = key => idx.classes.get(key)?.name || t("plan.classGone");
	const add = () => {
		C.update(planClass(char, top + 1, classAt(top)));
		setChosen(top + 1);
	};
	let saved = null;
	if (C.unsaved) saved = <span className="small text-danger" role="status">{t("common.notSaved")}</span>;
	else if (C.saving) saved = <span className="small muted">{t("common.saving")}</span>;
	const head = <>
		<div className="row wrap"><h2 className="section-title grow">{t("plan.title", {name: char.name || t("common.unnamed")})}</h2>
			{saved}
			<a className="btn btn-sm" href={`#/c/${id}/sheet`}>{t("builder.toSheet")}</a>
		</div>
		<SaveConflicts C={C} />
		<p className="small muted">{t("plan.intro")}</p>
	</>;
	if (has >= 20) return <div>{head}<div className="alert alert-info">{t("levelup.max")}</div></div>;
	if (!planned || !shown) return <div>{head}<button type="button" className="btn btn-primary" onClick={add}>{t("plan.start", {n: has + 1})}</button></div>;

	const {old, now} = shown;
	const cls = classAt(level);
	const before = [...new Set(old.char.levels.map(l => l.class))];
	const others = multiclass ? opts.classes.filter(c => !before.includes(classKey(c))).sort((a, b) => a.name.localeCompare(b.name)) : [];
	const classesNeeded = before.includes(cls) ? [] : [cls, ...before].map(k => idx.classes.get(k)).filter(Boolean);
	const needed = classesNeeded.map(c => ({name: c.name, requirement: multiclassRequirement(c)}));
	const unmet = needed.filter(n => !meetsRequirement(n.requirement, old.result.sheet.scores));
	const ids = broughtBy(old.result, now.result);
	const changes = levelChanges(old.result, now.result);
	const gained = now.result.features.filter(f => f.origin?.charLevel === level && !f.hiddenInList);
	const change = next => {
		// The plan only adds to the character, so an entry of the character itself cannot leave here.
		const kept = now.result.pools.some(p => now.own(p.id).some(v => (now.char.pools?.[p.id] || []).includes(v) && !(next.pools?.[p.id] || []).includes(v)));
		if (kept) toast(t("plan.ownStays"), "info");
		C.update(planAnswers(char, now, next));
	};
	return <div>
		{head}
		<div className="plan-levels" role="group" aria-label={t("plan.levels")}>
			{Array.from({length: top - has}, (_, i) => has + 1 + i).map(n => <button key={n} type="button"
				className={`btn plan-level${n === level ? " btn-primary" : ""}`} aria-pressed={n === level} onClick={() => setChosen(n)}>
				<b>{t("enc.level", {n})}</b><span className="small">{nameOf(classAt(n))}</span>
			</button>)}
			{top < 20 ? <button type="button" className="btn plan-level plan-level--add" onClick={add}>+ {t("enc.level", {n: top + 1})}</button> : null}
		</div>
		<section className="panel" aria-label={t("enc.level", {n: level})}><div className="panel__head">
			<h3 className="panel__title">{t("enc.level", {n: level})}</h3><span className="grow" />
			<button type="button" className="btn btn-xs" onClick={() => C.update(planClass(char, level, null))}>
				{t(level === top ? "plan.remove" : "plan.removeAll", {n: level})}
			</button></div>
			<div className="panel__body">
				<label className="row wrap mb">{t("levelup.class")}
					<select value={cls} onChange={e => C.update(planClass(char, level, e.target.value))}>
						{idx.classes.has(cls) ? null : <option value={cls}>{t("plan.classGone")}</option>}
						{before.map(k => <option key={k} value={k}>{nameOf(k)}</option>)}
						{others.length ? <optgroup label={t("levelup.newClass")}>{others.map(c => {
							const text = requirementText(multiclassRequirement(c));
							return <option key={classKey(c)} value={classKey(c)}>{c.name} ({sourceText(idx, c.source)}){text ? ` — ${text}` : ""}</option>;
						})}</optgroup> : null}
					</select>
				</label>
				{unmet.map(n => <div key={n.name} className="alert alert-warning">
					{t("warn.multiclassPrereq", {cls: n.name})} ({requirementText(n.requirement)})
				</div>)}
				{changes.length ? <div className="mb">
					<b>{t("levelup.changes")}</b><ul className="level-changes">{changes.map((c, i) => <li key={i}>{changeText(t, c)}</li>)}</ul>
				</div> : null}
				{gained.map((f, i) => <details key={i} className="feature">
					<summary><span className="name">{f.name}</span></summary>
					<div className="body"><Entries entries={f.entries} ctx={{label: f.name}} /></div>
				</details>)}
			</div>
		</section>
		<h3 className="section-title">{t("builder.decisions")}</h3>
		<ChoiceList key={level} result={now.result} char={now.char} onChange={change} filter={c => ids.has(c.id)} poolFilter={p => ids.has(p.id)}
			sourcePolicy={C.policy} emptyText={t("plan.noDecisions")} />
	</div>;
}

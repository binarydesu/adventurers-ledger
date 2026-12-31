// The classes of the character in the builder: the level of each one, one more class, and the hit points of each level.
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {sourceText} from "../../lib/source-text.js";
import {addClass, removeClass, setClassLevel} from "@shared/engine/class-list.js";
import {classKey} from "@shared/engine/data-index.js";
import {meetsRequirement, multiclassRequirement, requirementText} from "@shared/engine/multiclass.js";
import {coreFirst} from "@shared/engine/core-books.js";
import {SourceBadge} from "../ui.jsx";
import {HpLevels} from "../HpLevels.jsx";

/** One class: `most` is the highest level that it can have. The start class has no `onRemove`. */
function ClassRow ({entry, most, onLevel, onRemove}) {
	const t = useT();
	const {name, source, level, subclass} = entry;
	return <li className="class-row">
		<span className="class-row__name">
			<b>{name}</b> <SourceBadge source={source} />{" "}
			{onRemove ? null : <span className="pill">{t("builder.startClass")}</span>}
			{subclass ? <span className="small muted"> {subclass.name}</span> : null}
		</span>
		<label className="row"><span className="class-row__label">{t("common.level")}</span>
			{/* A list, not a number field: while "12" is typed, a number field would first set level 1. */}
			<select value={level} aria-label={t("builder.classLevel", {name})} onChange={e => onLevel(Number(e.target.value))}>
				{Array.from({length: most}, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
			</select></label>
		<span className="class-row__remove">{onRemove
			? <button type="button" className="btn btn-sm" aria-label={t("builder.removeClass", {name})} title={t("builder.removeClass", {name})}
				onClick={onRemove}>{"✕"}</button>
			: null}</span>
	</li>;
}

/** The list of the classes that the character does not have. A pick adds the class with one level. */
function AddClass ({classes, onAdd}) {
	const t = useT();
	const {idx} = useApp();
	const textOf = c => {
		const needs = requirementText(multiclassRequirement(c));
		return `${c.name} (${sourceText(idx, c.source)})${needs ? ` — ${needs}` : ""}`;
	};
	return <select className="class-add" value="" aria-label={t("builder.addClassName")} onChange={e => e.target.value && onAdd(e.target.value)}>
		<option value="">{t("builder.addClass")}</option>
		{classes.map(c => <option key={classKey(c)} value={classKey(c)}>{textOf(c)}</option>)}
	</select>;
}

/** A missing requirement of a second class is only a note, because the group decides. */
function UnmetRequirements ({entries, scores}) {
	const t = useT();
	const {idx} = useApp();
	const needs = entries.map(({key, name}) => ({key, name, requirement: multiclassRequirement(idx.classes.get(key))}));
	const unmet = needs.filter(n => !meetsRequirement(n.requirement, scores));
	return unmet.map(n => <div key={n.key} className="alert alert-warning mt" data-testid="multiclass-warning">
		{t("warn.multiclassPrereq", {cls: n.name})} ({requirementText(n.requirement)})
	</div>);
}

export function ClassLevels ({ctx}) {
	const t = useT();
	const {idx} = useApp();
	const {char, update, result, leveling, opts} = ctx;
	const {sheet} = result;
	const policy = {sourcePolicy: ctx.policy};
	const total = char.levels.length;
	const top = Math.max(leveling.max, total);
	const has = new Set(char.levels.map(l => l.class));
	const others = opts.classes.filter(c => !has.has(classKey(c))).sort(coreFirst(char.ruleset));
	const canAdd = total < top && leveling.rule?.multiclass !== false && others.length > 0;
	const averageOnly = Boolean(leveling.rule?.averageHp);
	const isMulticlass = sheet.classes.length > 1;
	const isRolled = char.levels.some((l, i) => i > 0 && l.hp != null);
	return <div className="panel builder__levels"><div className="panel__body">
		<div className="row">
			<h3 className="grow">{t("builder.classes")}</h3>
			<span className="pill">{t("builder.levelTotal", {n: total, max: top})}</span>
		</div>
		<ul className="class-rows">{sheet.classes.map(c => <ClassRow key={c.key} entry={{...c, source: idx.classes.get(c.key)?.source}}
			most={top - total + c.level} onLevel={n => update(setClassLevel(char, idx, c.key, n, policy).char)}
			onRemove={c.key === char.levels[0].class ? null : () => update(removeClass(char, idx, c.key, policy).char)} />)}</ul>
		<div className="row wrap">
			{canAdd ? <AddClass classes={others} onAdd={key => update(addClass(char, idx, key, policy).char)} /> : null}
			<a className="btn" href={`#/c/${ctx.id}/plan`}>{t("plan.button")}</a>
		</div>
		{isMulticlass ? <UnmetRequirements entries={sheet.classes} scores={sheet.scores} /> : null}
		{leveling.max < 20 ? <p className="small muted">{t("levels.builderHint", {n: leveling.max})}</p> : null}
		{total > 1
			? <details className="mt">
				<summary><b>{t("sheet.hpLevels")}</b> <span className="muted">{t(isRolled ? "builder.hpRolled" : "builder.hpAverage")}</span></summary>
				{averageOnly ? <p className="small muted">{t("levels.averageHp")}</p> : null}
				<HpLevels char={char} sheet={sheet} update={update} averageOnly={averageOnly} />
			</details>
			: <p className="small muted">{t("builder.startLevelHint")}</p>}
	</div></div>;
}

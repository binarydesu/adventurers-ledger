// The builder step "Class": the class, the start level and the decisions of the class.
import {useMemo} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {navigate} from "../../lib/router.js";
import {originFilterDefs, originValues} from "../../lib/origin-filters.js";
import {stepOf} from "../../lib/builder-steps.js";
import {pick, setLevel} from "@shared/engine/decisions.js";
import {classAbilityPriority, placeScores} from "@shared/engine/randomize.js";
import {moreAbilities} from "@shared/engine/more-abilities.js";
import {getClassFeature, classKey} from "@shared/engine/data-index.js";
import {ListDetail} from "../ListDetail.jsx";
import {EntityView} from "../EntityView.jsx";
import {Entries} from "../Entries.jsx";
import {ChoiceList} from "./Choices.jsx";
import {PickStep} from "./PickStep.jsx";

/** The rows of the list of classes. A reskinned class (for example the World of Warcraft "Druid") says which class it is based on. */
function classItems (classes, t) {
	const metaOf = c => {
		const reskin = c.reskinOf?.length ? t("builder.reskinOf", {name: String(c.reskinOf[0]).split("|")[0]}) : null;
		return [`d${c.hd?.faces}`, reskin].filter(Boolean).join(" · ");
	};
	const items = classes.map(c => ({key: classKey(c), name: c.name, source: c.source, values: originValues("class", c), meta: metaOf(c)}));
	return items.sort((a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source));
}

/** The text of a class, with a table of its features and the features of level 1. */
function ClassDetail ({classKey: key}) {
	const t = useT();
	const {idx} = useApp();
	const cls = idx.classes.get(key);
	const byLevel = {};
	for (const ref of cls.classFeatures || []) {
		const uid = typeof ref === "string" ? ref : ref.classFeature;
		const f = getClassFeature(idx, uid);
		if (f) (byLevel[f.level] ||= []).push(f);
	}
	return <EntityView kind="class" entity={cls} extra={<>
		<table className="rd__table">
			<thead><tr><th>{t("common.level")}</th><th>{t("builder.classFeatures")}</th></tr></thead>
			<tbody>{Object.entries(byLevel).map(([lvl, fs]) => <tr key={lvl}><td>{lvl}</td><td>{fs.map(f => f.name).join(", ")}</td></tr>)}</tbody>
		</table>
		{(byLevel[1] || []).map(f => <div key={f.name}><h4 className="rd__h rd__h--1">{f.name}</h4><Entries entries={f.entries} ctx={{label: f.name}} /></div>)}
	</>} />;
}

/** The levels that the character has: the start level, or the classes of each level with the button that removes one. */
function LevelsPanel ({ctx, multiclass}) {
	const t = useT();
	const {idx} = useApp();
	const {char, update, result, leveling} = ctx;
	const levels = char.levels || [];
	const startAt = n => update(setLevel(char, idx, n, {sourcePolicy: ctx.policy}).char);
	const classes = result.sheet.classes.map(c => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass.name})` : ""}`).join(" / ");
	return <div className="panel"><div className="panel__body">
		<div className="row builder__levels">
			{multiclass ? <b>{t("builder.levels")}:</b> : <label className="row"><b>{t("builder.startLevel")}</b>
				{/* A list, not a number field: while "12" is typed, a number field would first set level 1. */}
				<select value={levels.length} aria-label={t("builder.startLevelName")} onChange={e => startAt(Number(e.target.value))}>
					{Array.from({length: Math.max(leveling.max, levels.length)}, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
				</select></label>}
			<span>{classes}</span>
			<span className="grow" />
			<button className="btn btn-sm" onClick={() => navigate(`/c/${ctx.id}/levelup`)}>{t("builder.addLevel")}</button>
			<a className="btn btn-sm" href={`#/c/${ctx.id}/plan`}>{t("plan.button")}</a>
			{multiclass
				? <button className="btn btn-sm" onClick={() => update({...char, levels: levels.slice(0, -1)})}>{t("builder.removeLevel")}</button>
				: null}
		</div>
		{leveling.max < 20 ? <p className="small muted">{t("levels.builderHint", {n: leveling.max})}</p> : null}
		{multiclass ? null : <p className="small muted">{t(levels.length > 1 ? "builder.startLevelHp" : "builder.startLevelHint")}</p>}
	</div></div>;
}

export function ClassStep ({ctx}) {
	const t = useT();
	const {idx} = useApp();
	const {char, update, result, opts} = ctx;
	const levels = char.levels || [];
	// A reskinned class (for example the World of Warcraft "Druid") says which class it is based on.
	const items = useMemo(() => classItems(opts.classes, t), [opts, t]);
	const filters = useMemo(() => originFilterDefs("class", items, t), [items, t]);
	const firstKey = levels[0]?.class || null;
	const choose = key => {
		if (key === firstKey && levels.every(l => l.class === firstKey)) return;
		const next = pick(char, idx, "class", key, {sourcePolicy: ctx.policy}).char;
		if (!levels.length) {
			const ab = next.abilities || {};
			const prio = classAbilityPriority(idx.classes.get(key));
			const more = moreAbilities(ctx.policy.variants);
			if ((ab.method || "standard") === "standard") next.abilities = placeScores({...ab, method: "standard"}, prio, more);
			else if (ab.method === "roll" && ab.rolled?.length === 6) next.abilities = placeScores(ab, prio, more);
		}
		update(next);
	};
	const renderDetail = item => <ClassDetail classKey={item.key} />;
	const entityOf = key => ({kind: "class", entity: idx.classes.get(key)});
	const multiclass = new Set(levels.map(l => l.class)).size > 1;
	return <>
		{levels.length ? <LevelsPanel ctx={ctx} multiclass={multiclass} /> : null}
		{!multiclass ? <PickStep chosenItem={items.find(i => i.key === firstKey) || null} detail={renderDetail} list={after => {
			const onChoose = key => {
				choose(key);
				after();
			};
			return <ListDetail listLabel={t("builder.step.class")} items={items} filters={filters} entityOf={entityOf} chosenKey={firstKey}
				onMark={ctx.onMark} onKeep={after} onChoose={onChoose} renderDetail={renderDetail} />;
		}} /> : null}
		<h3 className="section-title">{t("builder.decisions")}</h3>
		<ChoiceList result={result} char={char} onChange={update} filter={c => stepOf(c) === "class"} sourcePolicy={ctx.policy} />
	</>;
}

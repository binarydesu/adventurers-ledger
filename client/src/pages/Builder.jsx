// Guided character builder: steps in 2024-PHB order, freely navigable, with a live preview.
import {useEffect, useMemo, useRef, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {navigate} from "../lib/router.js";
import {useCharacter} from "../lib/character.js";
import {newCharacterId} from "../lib/new-character.js";
import {sourceText} from "../lib/source-text.js";
import {SourcesDialog, sourcesText} from "../components/SourcePicker.jsx";
import {BlockedParts} from "../components/BlockedParts.jsx";
import {SaveConflicts} from "../components/SaveConflicts.jsx";
import {Confirm, Icon, Spinner, DiceButton, SourceBadge, DieIcon, IntField} from "../components/ui.jsx";
import {warningText} from "../components/Findings.jsx";
import {ListDetail} from "../components/ListDetail.jsx";
import {originFilterDefs, originValues} from "../lib/origin-filters.js";
import {EntityImage, EntityView} from "../components/EntityView.jsx";
import {Entries} from "../components/Entries.jsx";
import {ChoiceList, PoolCard} from "../components/Choices.jsx";
import {fill, pick, open, setLevel} from "@shared/engine/decisions.js";
import {availableOptions, assignArray, STANDARD_ARRAY, classAbilityPriority, placeScores} from "@shared/engine/randomize.js";
import {MAX_SCORE, MORE_SCORE, abilitiesOf, baseScore, moreAbilities, openAbilities, pointBudget, pointsSpent, rolledScores, scoresFit, standardArray, withScores} from "@shared/engine/more-abilities.js";
import {equipmentLines, equipmentMissing, grantChoices, replaceStartingEquipment, toolPicks, itemRefName, humanizeEquipmentType} from "@shared/engine/equipment.js";
import {PortraitPicker} from "../components/Portrait.jsx";
import {ShopPanel} from "../components/Shop.jsx";
import {getClassFeature, classKey} from "@shared/engine/data-index.js";
import {getAnyItem} from "@shared/engine/data-index.js";
import {randomStartingEquipment} from "@shared/engine/random-character.js";
import {randomName, generateBackstory} from "@shared/engine/generators.js";
import {ABILITIES, entKey, fmtMod, abilityMod, POINT_COST} from "@shared/util.js";
import {cryptoRandInt, parseDice, rollDice} from "@shared/dice.js";

export const STEPS = ["class", "background", "species", "abilities", "equipment", "spells", "details", "review"];

/** Which builder step a choice or pool belongs to. */
export function stepOf (c) {
	if ((c.origin?.type === "optionalfeature" || c.origin?.type === "feat" ? c.origin.from : c.origin)?.type === "extra") return "spells";
	if (c.id === "species:traits") return "species";
	if (c.withSpell || c.kind === "spell" || c.kind === "optionalfeature" || c.kind === "mastery" || c.kind === "expertise") return "spells";
	if (c.id === "abilities") return "abilities";
	if (c.id === "species") return "species";
	if (c.id === "background") return "background";
	const o = c.origin || {};
	const root = o.type === "feat" ? o.from || {} : o;
	if (root.type === "species") return "species";
	if (root.type === "background") return "background";
	if (root.type === "optionalfeature") return "spells";
	return "class";
}

function useStepCounts (result, char, idx) {
	return useMemo(() => {
		const counts = Object.fromEntries(STEPS.map(s => [s, 0]));
		if (!result) return counts;
		for (const c of result.choices) if (c.missing) counts[stepOf(c)]++;
		for (const p of result.pools) if (p.missing) counts[stepOf(p)]++;
		if (equipmentMissing(char, idx)) counts.equipment++;
		return counts;
	}, [result, char, idx]);
}

function Preview ({result, char}) {
	const t = useT();
	const {idx} = useApp();
	const s = result.sheet;
	const pending = result.pending + (equipmentMissing(char, idx) ? 1 : 0);
	return <div className="preview">
		<div className="stats">
			<div className="stats__name"><span>{char.name || "—"}</span></div>
			<div className="stats__sub">{[s.species?.name, s.classes.map(c => `${c.name} ${c.level}`).join(" / "), s.background?.name].filter(Boolean).join(" · ")}</div>
			<dl className="stats__meta">
				<dt>{t("sheet.ac")}</dt><dd>{s.ac.value}</dd>
				<dt>{t("sheet.hp")}</dt><dd>{s.hp.max}</dd>
				<dt>{t("sheet.speed")}</dt><dd>{s.speed.walk} ft.</dd>
				<dt>{t("sheet.initiative")}</dt><dd>{fmtMod(s.initiativeDice ?? s.initiative)}</dd>
				<dt>{t("sheet.pb")}</dt><dd>{s.pbDie || fmtMod(s.pb)}</dd>
			</dl>
			<div className="ability-grid" style={{gridTemplateColumns: "repeat(3, 1fr)"}}>{abilitiesOf(s).map(ab => <div key={ab} className="ability-box">
				<div className="abbr">{t(`abilityShort.${ab}`)}</div><div className="score" style={{fontSize: 17}}>{s.scores[ab]}</div><div className="mod">{fmtMod(s.mod[ab])}</div>
			</div>)}</div>
			<p className="small mt">{t("sheet.skills")}: {Object.entries(s.skills).filter(([, v]) => v.prof).map(([k, v]) => `${k}${v.prof === 2 ? "*" : ""}`).join(", ") || "—"}</p>
			{pending ? <p className="small"><span className="pill pill--warn">{t("builder.open", {n: pending})}</span></p> : <p className="small"><span className="pill pill--ok">{t("roster.ready")}</span></p>}
		</div>
	</div>;
}

// ---------------------------------------------------------------------------------------------
// Steps

/**
 * After a pick, a step shows the chosen entry in one line, with its decisions right below it.
 * "Change" opens the list again; "Show details" shows the full text.
 */
function ChosenSummary ({name, source, meta, onChange, detail, picture}) {
	const t = useT();
	const [open, setOpen] = useState(false);
	return <div className="panel chosen-summary">
		{picture}
		<div className="panel__body row wrap">
			<span className="chosen-summary__check" aria-hidden="true">{"✓"}</span>
			<b className="chosen-summary__name">{name}</b>
			<SourceBadge source={source} />
			{meta ? <span className="small muted">{meta}</span> : null}
			<span className="grow" />
			<button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t("builder.hideDetails") : t("builder.showDetails")}</button>
			<button type="button" className="btn btn-sm" onClick={onChange}>{t("builder.change")}</button>
		</div>
		{open ? <div className="panel__body chosen-summary__detail">{detail}</div> : null}
	</div>;
}

/** The list while the player browses, otherwise the summary of the chosen entry. list(done) renders the list; call done() after a pick. */
function PickStep ({chosenItem, list, detail, picture = null}) {
	const t = useT();
	const [browsing, setBrowsing] = useState(!chosenItem);
	useEffect(() => {
		if (!chosenItem) setBrowsing(true);
	}, [chosenItem]);
	if (chosenItem && !browsing) return <ChosenSummary name={chosenItem.name} source={chosenItem.source} meta={chosenItem.meta} onChange={() => setBrowsing(true)} detail={detail(chosenItem)} picture={picture} />;
	return <>
		{chosenItem ? <div className="row mb"><button type="button" className="btn btn-sm" onClick={() => setBrowsing(false)}>{t("builder.keep", {name: chosenItem.name})}</button></div> : null}
		{list(() => setBrowsing(false))}
	</>;
}

function ClassStep ({ctx}) {
	const t = useT();
	const {idx} = useApp();
	const {char, update, result, opts} = ctx;
	const levels = char.levels || [];
	// A reskinned class (for example the World of Warcraft "Druid") says which class it is based on.
	const items = useMemo(() => opts.classes.map(c => ({key: classKey(c), name: c.name, source: c.source, values: originValues("class", c),
		meta: [`d${c.hd?.faces}`, c.reskinOf?.length ? t("builder.reskinOf", {name: String(c.reskinOf[0]).split("|")[0]}) : null].filter(Boolean).join(" · ")}))
		.sort((a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source)), [opts, t]);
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
	const renderDetail = item => {
		const cls = idx.classes.get(item.key);
		const byLevel = {};
		for (const ref of cls.classFeatures || []) {
			const uid = typeof ref === "string" ? ref : ref.classFeature;
			const f = getClassFeature(idx, uid);
			if (f) (byLevel[f.level] ||= []).push(f);
		}
		return <EntityView kind="class" entity={cls} extra={<>
			<table className="rd__table"><thead><tr><th>{t("common.level")}</th><th>{t("builder.classFeatures")}</th></tr></thead>
				<tbody>{Object.entries(byLevel).map(([lvl, fs]) => <tr key={lvl}><td>{lvl}</td><td>{fs.map(f => f.name).join(", ")}</td></tr>)}</tbody></table>
			{(byLevel[1] || []).map(f => <div key={f.name}><h4 className="rd__h rd__h--1">{f.name}</h4><Entries entries={f.entries} ctx={{label: f.name}} /></div>)}
		</>} />;
	};
	const multiclass = new Set(levels.map(l => l.class)).size > 1;
	return <>
		{levels.length ? <div className="panel"><div className="panel__body">
			<div className="row builder__levels">
				{multiclass ? <b>{t("builder.levels")}:</b> : <label className="row"><b>{t("builder.startLevel")}</b>
					{/* A list, not a number field: while "12" is typed, a number field would first set level 1. */}
					<select value={levels.length} aria-label={t("builder.startLevelName")} onChange={e => update(setLevel(char, idx, Number(e.target.value), {sourcePolicy: ctx.policy}).char)}>
						{Array.from({length: Math.max(ctx.leveling.max, levels.length)}, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
					</select></label>}
				<span>{result.sheet.classes.map(c => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass.name})` : ""}`).join(" / ")}</span>
				<span className="grow" />
				<button className="btn btn-sm" onClick={() => navigate(`/c/${ctx.id}/levelup`)}>{t("builder.addLevel")}</button>
				<a className="btn btn-sm" href={`#/c/${ctx.id}/plan`}>{t("plan.button")}</a>
				{multiclass ? <button className="btn btn-sm" onClick={() => update({...char, levels: levels.slice(0, -1)})}>{t("builder.removeLevel")}</button> : null}
			</div>
			{ctx.leveling.max < 20 ? <p className="small muted">{t("levels.builderHint", {n: ctx.leveling.max})}</p> : null}
			{multiclass ? null : <p className="small muted">{t(levels.length > 1 ? "builder.startLevelHp" : "builder.startLevelHint")}</p>}
		</div></div> : null}
		{!multiclass ? <PickStep chosenItem={items.find(i => i.key === firstKey) || null} detail={renderDetail}
			list={after => <ListDetail listLabel={t("builder.step.class")} items={items} filters={filters} entityOf={key => ({kind: "class", entity: idx.classes.get(key)})} chosenKey={firstKey} onMark={ctx.onMark} onKeep={after} onChoose={key => {
				choose(key);
				after();
			}} renderDetail={renderDetail} />} /> : null}
		<h3 className="section-title">{t("builder.decisions")}</h3>
		<ChoiceList result={result} char={char} onChange={update} filter={c => stepOf(c) === "class"} sourcePolicy={ctx.policy} />
	</>;
}

function BaseAbilitiesInline ({result}) {
	const t = useT();
	return <div className="small muted mb">{abilitiesOf(result.sheet).map(ab => `${t(`abilityShort.${ab}`)} ${result.sheet.scores[ab]}`).join(" · ")}</div>;
}

function BackgroundStep ({ctx}) {
	const t = useT();
	const {idx} = useApp();
	const {char, update, result, opts} = ctx;
	// The custom background (build your own) comes first, so it is easy to find.
	const items = useMemo(() => opts.backgrounds.map(b => ({key: entKey(b.name, b.source), name: b.name, source: b.source, values: originValues("background", b), custom: Boolean(b._custom), meta: b._custom ? t("bg.customMeta") : null}))
		.sort((a, b) => (b.custom - a.custom) || a.name.localeCompare(b.name)), [opts, t]);
	const filters = useMemo(() => originFilterDefs("background", items, t), [items, t]);
	return <>
		{items.some(i => i.custom) ? <p className="small muted">{t("bg.customHint")}</p> : null}
		<PickStep chosenItem={items.find(i => i.key === char.background?.key) || null} detail={item => <EntityView kind="background" entity={idx.backgrounds.get(item.key)} />}
			list={after => <ListDetail listLabel={t("builder.step.background")} items={items} filters={filters} entityOf={key => ({kind: "background", entity: idx.backgrounds.get(key)})} chosenKey={char.background?.key || null} onMark={ctx.onMark} onKeep={after} onChoose={key => {
				update(pick(char, idx, "background", key, {sourcePolicy: ctx.policy}).char);
				after();
			}} renderDetail={item => <EntityView kind="background" entity={idx.backgrounds.get(item.key)} />} />} />
		{idx.backgrounds.get(char.background?.key)?._custom ? <div className="field mt" style={{maxWidth: 420}}>
			<label htmlFor="bg-name">{t("bg.customName")}</label>
			<input id="bg-name" type="text" maxLength={80} value={char.background?.customName || ""} placeholder="Smuggler, Monster Hunter, …"
				onChange={e => update({...char, background: {...char.background, customName: e.target.value}})} />
		</div> : null}
		<h3 className="section-title">{t("builder.decisions")}</h3>
		<BaseAbilitiesInline result={result} />
		<ChoiceList result={result} char={char} onChange={update} filter={c => stepOf(c) === "background"} sourcePolicy={ctx.policy} />
	</>;
}

function SpeciesStep ({ctx}) {
	const t = useT();
	const {idx} = useApp();
	const {char, update, result, opts} = ctx;
	const items = useMemo(() => opts.species.map(r => ({key: entKey(r.name, r.source), name: r.name, source: r.source, values: originValues("species", r), meta: r._hasSubraces ? "…" : null, older: opts.olderSpecies.has(r)})).sort((a, b) => a.name.localeCompare(b.name)), [opts]);
	const filters = useMemo(() => originFilterDefs("species", items, t), [items, t]);
	// The picture follows the chosen variant.
	const variant = result.choices.find(c => c.id === "species:version" || c.id === "species:subrace")?.value;
	const shown = idx.races.get(variant) || idx.subraces.get(variant) || idx.races.get(char.species?.key);
	return <>
		<PickStep chosenItem={items.find(i => i.key === char.species?.key) || null} picture={shown ? <EntityImage key={`${shown.name}|${shown.source}`} kind="race" entity={shown} size="card" /> : null} detail={item => <EntityView kind="race" entity={idx.races.get(item.key)} />}
			list={after => <ListDetail listLabel={t("builder.step.species")} items={items} filters={filters} entityOf={key => ({kind: "race", entity: idx.races.get(key)})} chosenKey={char.species?.key || null} onMark={ctx.onMark} onKeep={after} onChoose={key => {
				update(pick(char, idx, "species", key, {sourcePolicy: ctx.policy}).char);
				after();
			}} renderDetail={item => <EntityView kind="race" entity={idx.races.get(item.key)} />} />} />
		<h3 className="section-title">{t("builder.decisions")}</h3>
		<ChoiceList result={result} char={char} onChange={update} filter={c => stepOf(c) === "species"} poolFilter={p => stepOf(p) === "species"} sourcePolicy={ctx.policy} />
	</>;
}



/** A legal 27-point buy that favors the class's main abilities: 15, 15, 15, 8, 8, 8. */
function pointBuyFor (priority) {
	const out = Object.fromEntries(ABILITIES.map(a => [a, 8]));
	priority.slice(0, 3).forEach(a => {
		out[a] = 15;
	});
	return out;
}

function AbilitiesStep ({ctx}) {
	const t = useT();
	const {idx} = useApp();
	const {char, update, result} = ctx;
	const method = char.abilities?.method || "standard";
	const cls = idx.classes.get(char.levels?.[0]?.class);
	// Honor and Sanity, when the party plays with them. They stand beside the six scores in every method.
	const more = moreAbilities(ctx.policy.variants);
	const all = [...ABILITIES, ...more];
	const openMore = openAbilities(char.abilities, more);
	const scoreOf = ab => baseScore(char.abilities, ab);
	const setAbilities = abilities => update({...char, abilities});
	const setScores = scores => setAbilities(withScores(char.abilities, scores));
	const setMethod = m => {
		const next = {...char.abilities, method: m};
		if (m === "standard") setAbilities(placeScores(next, classAbilityPriority(cls), more));
		else if (m === "pointbuy") setAbilities(withScores(next, Object.fromEntries(all.map(a => [a, 8]))));
		// Back to dice: the scores are the rolled ones again, so the lists match.
		else if (m === "roll" && char.abilities?.rolled?.length === 6) setAbilities(placeScores(next, classAbilityPriority(cls), more));
		else setAbilities(next);
	};
	const values = method === "roll" ? rolledScores(char.abilities, more) : standardArray(more);
	const left = pointBudget(more) - pointsSpent(char.abilities, more);
	// The formula text is local while the user types; only valid formulas are stored.
	const [formula, setFormula] = useState(char.abilities?.rollFormula || "4d6kh3");
	const formulaError = (() => {
		try {
			const terms = parseDice(formula);
			if (!terms.some(x => x.type === "dice")) return t("abilities.formulaNoDice");
			return null;
		} catch (e) {
			return e?.message || t("abilities.formulaInvalid");
		}
	})();
	const [clamped, setClamped] = useState(false);
	const inRange = v => Math.max(1, Math.min(30, v));
	const noteRange = raw => setClamped(raw.some(v => v !== inRange(v)) ? "clamped" : raw.some(v => v < 3 || v > 18) ? "unusual" : false);
	// Roll six scores, and one for each additional ability, with the formula and place them by the class's priorities.
	const rollAll = () => {
		if (formulaError) return;
		const raw = all.map(() => rollDice(formula).total);
		noteRange(raw);
		const rolled = raw.map(inRange);
		const moreRolled = {...char.abilities?.moreRolled, ...Object.fromEntries(more.map((ab, i) => [ab, rolled[6 + i]]))};
		setAbilities(placeScores({...char.abilities, method: "roll", rollFormula: formula, rolled: rolled.slice(0, 6), ...(Object.keys(moreRolled).length ? {moreRolled} : {})}, classAbilityPriority(cls), more));
	};
	// A character from before the variant rolls only for the additional ability. The six scores stay.
	const rollOne = ab => {
		if (formulaError) return;
		const raw = rollDice(formula).total;
		noteRange([raw]);
		setAbilities({...withScores(char.abilities, {[ab]: inRange(raw)}), moreRolled: {...char.abilities.moreRolled, [ab]: inRange(raw)}});
	};
	const recommend = () => {
		const prio = classAbilityPriority(cls);
		if (method === "roll" && char.abilities?.rolled?.length !== 6) return rollAll();
		const extra = Object.fromEntries(more.map(ab => [ab, MORE_SCORE]));
		if (method === "pointbuy") return setScores({...pointBuyFor(prio), ...extra});
		if (method === "manual") return setScores({...assignArray(STANDARD_ARRAY, prio), ...extra});
		return setAbilities(placeScores({...char.abilities, method}, prio, more));
	};
	const swap = (ab, v) => {
		const other = all.find(x => x !== ab && scoreOf(x) === v);
		setScores({[ab]: v, ...(other ? {[other]: scoreOf(ab)} : {})});
	};
	const onlyMoreOpen = openMore.length > 0 && scoresFit(char.abilities, more.filter(ab => !openMore.includes(ab)));
	return <>
		<div className="row mb" data-open={result.choices.find(c => c.id === "abilities")?.missing && !onlyMoreOpen ? "true" : "false"}>
			<b>{t("abilities.method")}:</b>
			<div className="btn-group">{["standard", "pointbuy", "roll", "manual"].map(m => <button key={m} className={`btn btn-sm${method === m ? " active" : ""}`} onClick={() => setMethod(m)}>{t(`abilities.method.${m}`)}</button>)}</div>
			{cls ? <button className="btn btn-sm" onClick={recommend}>{t("abilities.suggest", {cls: cls.name})}</button> : null}
		</div>
		{method === "pointbuy" ? <p className={left < 0 ? "alert alert-danger" : "small"}>{t("abilities.pointsLeft", {n: left})}</p> : null}
		{method === "roll" ? <div className="row mb roll-scores">
			<label htmlFor="ab-formula">{t("abilities.formula")}</label>
			<input id="ab-formula" type="text" value={formula} maxLength={30} spellCheck={false} autoCapitalize="none" aria-invalid={Boolean(formulaError)} aria-describedby="formula-help"
				onChange={e => setFormula(e.target.value.replace(/[^0-9dklhDKLH+\- ]/g, ""))} />
			<button className="btn btn-primary" disabled={Boolean(formulaError)} onClick={rollAll}><DieIcon /> {more.length ? t("abilities.rollAllMore", {n: all.length}) : t("abilities.rollAll")}</button>
			<span className="muted">{values.length ? values.join(", ") : t("abilities.rollFirst")}</span>
			<span id="formula-help" className={`small${formulaError ? " text-danger" : " muted"}`} style={{flexBasis: "100%"}}>{formulaError ? `${t("abilities.formulaInvalid")} ${formulaError}` : t("abilities.formulaHint")}</span>
			{clamped ? <span className="small text-warning" role="status" style={{flexBasis: "100%"}}>{t(clamped === "clamped" ? "abilities.clamped" : "abilities.unusual")}</span> : null}
		</div> : null}
		{onlyMoreOpen ? <p className="alert alert-warning" role="status">{t("abilities.moreOpen", {names: openMore.map(ab => t(`ability.${ab}`)).join(", "), n: MORE_SCORE})}</p> : null}
		<div className="ability-grid">{all.map(ab => {
			const total = result.sheet.scores[ab];
			const score = scoreOf(ab);
			const bonus = total - score;
			const open = onlyMoreOpen && openMore.includes(ab);
			// The score of a character can come from another variant of the rules. Then no value of the list fits.
			const list = [...new Set(values.length && !open ? [...values, score] : values)].sort((a, b) => b - a);
			return <div key={ab} className={`ability-box${open ? " ability-box--open" : ""}`} data-open={open ? "true" : undefined}>
				<div className="abbr">{t(`ability.${ab}`)}</div>
				{open && method === "roll" ? <button type="button" className="btn btn-sm" disabled={Boolean(formulaError)} aria-label={t("abilities.rollOne", {ability: t(`ability.${ab}`)})} onClick={() => rollOne(ab)}><DieIcon /> {t("abilities.roll")}</button> : method === "standard" || method === "roll" ? <select value={score} onChange={e => swap(ab, Number(e.target.value))} aria-label={t(`ability.${ab}`)}>
					{list.map(v => <option key={v} value={v}>{v}</option>)}
				</select> : method === "pointbuy" ? <div className="row" style={{justifyContent: "center"}}>
					<button className="btn btn-xs" disabled={score <= 8} onClick={() => setScores({[ab]: score - 1})}>{"−"}</button>
					<b>{score}</b>
					<button className="btn btn-xs" disabled={score >= 15 || (POINT_COST[score + 1] ?? 99) - (POINT_COST[score] ?? 0) > left} onClick={() => setScores({[ab]: score + 1})}>+</button>
				</div> : <IntField min={1} max={more.includes(ab) ? MAX_SCORE : 30} value={score} onCommit={n => setScores({[ab]: n})} aria-label={t(`ability.${ab}`)} />}
				{open && method !== "roll" ? <button type="button" className="btn btn-xs" aria-label={t("abilities.keepOf", {n: score, ability: t(`ability.${ab}`)})} onClick={() => setScores({[ab]: score})}>{t("abilities.keep", {n: score})}</button> : null}
				<div className="small muted">{t("abilities.bonus")}: {bonus >= 0 ? `+${bonus}` : bonus}</div>
				<div className="score">{total}</div>
				<div className="mod">{fmtMod(abilityMod(total))}</div>
			</div>;
		})}</div>
		<h3 className="section-title">{t("builder.decisions")}</h3>
		<ChoiceList result={result} char={char} onChange={update} filter={c => c.type === "ability" || c.type === "asi" || c.id.endsWith(":ability:alt")} sourcePolicy={ctx.policy} />
	</>;
}

/** `own` has the tools that the player chose before (see `toolPicks`). */
/** The options that show, as {grant, key}, where the player must name an item and did not. */
function emptyPicks (idx, source, sel, own) {
	return equipmentLines(source).flatMap(line => {
		const oi = line.options.length === 1 ? 0 : (sel.lines[line.id] ?? 0);
		return (line.options[oi]?.grants || []).map((grant, gi) => ({grant, key: `${line.id}:${oi}:${gi}`}));
	}).filter(({grant, key}) => grant.equipmentTypes && !(sel.picks[key] ?? own[key]?.item) && grantChoices(idx, sel.ruleset, grant).length);
}

function EquipmentLines ({source, sel, setSel, label, own, step, empty}) {
	const t = useT();
	const {idx} = useApp();
	const lines = equipmentLines(source);
	if (!lines.length) return null;
	return <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("builder.equipmentFrom", {name: label})}</h3></div>
		<div className="panel__body">{lines.map(line => {
			const oi = line.options.length === 1 ? 0 : (sel.lines[line.id] ?? 0);
			return <div key={line.id} className="mb">
				{line.options.length > 1 ? <div className="chips mb">{line.options.map((o, i) => <button key={i} type="button" className={`chip${oi === i ? " on" : ""}`} onClick={() => setSel({...sel, lines: {...sel.lines, [line.id]: i}})}>{t("builder.option", {label: o.label || i + 1})}</button>)}</div> : null}
				{line.options.map((o, i) => (oi === i ? <ul key={i} className="rd__list">{o.grants.map((g, gi) => {
					if (g.gold) return <li key={gi}>{t("builder.goldOnly", {gp: g.gold / 100})}</li>;
					if (g.special) return <li key={gi}>{g.special}</li>;
					const k = `${line.id}:${i}:${gi}`;
					const count = g.qty > 1 ? `${g.qty}× ` : "";
					if (own[k]?.fixed) return <li key={gi}>{count}{itemRefName(idx, own[k].item)} <span className="small muted">({t("builder.ownTool", {step: t(`builder.step.${step}`)})})</span></li>;
					const choices = grantChoices(idx, sel.ruleset, g);
					// Two books can have an item of the same name. Then the list says the book.
					const names = choices.map(c => getAnyItem(idx, c)?.name || c);
					const labels = names.map((name, n) => (names.indexOf(name) === names.lastIndexOf(name) ? name : `${name} (${sourceText(idx, getAnyItem(idx, choices[n]).source)})`));
					if (g.equipmentTypes) {
						const type = g.equipmentTypes.map(x => t(`equip.type.${x}`, {fallback: humanizeEquipmentType(x)})).join(t("builder.orItem"));
						const isOpen = empty.some(e => e.key === k);
						return <li key={gi} data-open={isOpen ? "true" : undefined}>{count}<select aria-label={type} value={sel.picks[k] ?? own[k]?.item ?? ""} onChange={e => setSel({...sel, picks: {...sel.picks, [k]: e.target.value}})}>
							<option value="">{t("builder.pickItem")} ({type}){choices.length ? "" : ` – ${t("builder.noItemOfType")}`}</option>
							{choices.map((c, n) => <option key={c} value={c}>{labels[n]}</option>)}
						</select>{isOpen ? <> <span className="tag tag-open">{t("choice.openTag")}</span></> : null}</li>;
					}
					if (choices.length) {
						// An item group such as "Druidic Focus": pick the item (the first one by default).
						return <li key={gi}>{count}{itemRefName(idx, g.ref)}:{" "}
							<select aria-label={itemRefName(idx, g.ref)} value={sel.picks[k] || own[k]?.item || choices[0]} onChange={e => setSel({...sel, picks: {...sel.picks, [k]: e.target.value}})}>
								{choices.map((c, n) => <option key={c} value={c}>{labels[n]}</option>)}
							</select></li>;
					}
					return <li key={gi}>{count}{itemRefName(idx, g.ref)}</li>;
				})}</ul> : null))}
			</div>;
		})}</div>
	</div>;
}

function EquipmentStep ({ctx}) {
	const t = useT();
	const {idx, toast} = useApp();
	const {char, update, result} = ctx;
	const cls = idx.classes.get(char.levels?.[0]?.class);
	const chosenBg = idx.backgrounds.get(char.background?.key);
	// 2014 custom background: "the equipment package from any background".
	const [pkgFrom, setPkgFrom] = useState("");
	const packages = useMemo(() => (chosenBg?._custom && !chosenBg.startingEquipment
		? [...idx.backgrounds.values()].filter(b => b.startingEquipment && !b._custom && ctx.opts.backgrounds.includes(b)).sort((a, b) => a.name.localeCompare(b.name))
		: []), [chosenBg, idx, ctx.opts]);
	const bg = packages.length ? idx.backgrounds.get(pkgFrom) : chosenBg;
	const [selCls, setSelCls] = useState({lines: {}, picks: {}, ruleset: char.ruleset});
	const [selBg, setSelBg] = useState({lines: {}, picks: {}, ruleset: char.ruleset});
	const ownCls = toolPicks(idx, char.ruleset, cls?.startingEquipment, result.choices, "class");
	const ownBg = toolPicks(idx, char.ruleset, bg?.startingEquipment, result.choices, "background");
	const missing = equipmentMissing(char, idx);
	const emptyCls = missing ? emptyPicks(idx, cls?.startingEquipment, selCls, ownCls) : [];
	const emptyBg = missing ? emptyPicks(idx, bg?.startingEquipment, selBg, ownBg) : [];
	const add = () => {
		// Lines with several options use option A unless the player picked another one.
		// The tools of the character stand in the fields already, so they count without a click.
		const itemsOf = (own, all) => Object.fromEntries(Object.entries(own).filter(([, p]) => all || p.fixed).map(([k, p]) => [k, p.item]));
		const withDefaults = (src, sel, own) => ({picks: {...itemsOf(own, true), ...sel.picks, ...itemsOf(own, false)}, lines: Object.fromEntries(equipmentLines(src).map(l => [l.id, sel.lines[l.id] ?? 0]))});
		const parts = [[cls, selCls, ownCls], [bg, selBg, ownBg]].filter(([source]) => source?.startingEquipment).map(([source, sel, own]) => [source.startingEquipment, withDefaults(source.startingEquipment, sel, own)]);
		const out = replaceStartingEquipment(char, idx, parts);
		if (out.error) return toast(t("builder.equipmentSpent"), "error");
		update(out.char);
		toast(t("builder.equipmentApplied"), "success");
	};
	// Until the equipment is there, the bar of the page has the button for it.
	const latest = useRef(null);
	latest.current = add;
	const {onMark} = ctx;
	const isOpen = emptyCls.length + emptyBg.length > 0;
	useEffect(() => {
		if (!missing) return undefined;
		onMark({equipment: true, open: isOpen, select: () => latest.current()});
		return () => onMark(null);
	}, [onMark, missing, isOpen]);
	return <>
		<p className="small muted">{t("builder.inventoryHint")}</p>
		{packages.length ? <div className="field" style={{maxWidth: 420}}>
			<label htmlFor="eq-pkg">{t("choice.backgroundEquipment")}</label>
			<select id="eq-pkg" value={pkgFrom} onChange={e => setPkgFrom(e.target.value)}>
				<option value="">{"—"}</option>
				{packages.map(b => <option key={entKey(b.name, b.source)} value={entKey(b.name, b.source)}>{b.name} ({sourceText(idx, b.source)})</option>)}
			</select>
		</div> : null}
		{cls?.startingEquipment ? <EquipmentLines source={cls.startingEquipment} sel={selCls} setSel={setSelCls} label={cls.name} own={ownCls} step="class" empty={emptyCls} /> : null}
		{bg?.startingEquipment ? <EquipmentLines source={bg.startingEquipment} sel={selBg} setSel={setSelBg} label={bg.name} own={ownBg} step="background" empty={emptyBg} /> : null}
		{missing ? <p className="small"><span className="tag tag-open">{t("choice.openTag")}</span> {t("builder.equipmentNotAdded")}</p> : null}
		<div className="row" data-open={missing ? "true" : "false"}>
			{missing ? null : <button type="button" className="btn" onClick={add}>{t(char.startingGear ? "builder.equipmentReplace" : "builder.applyEquipment")}</button>}
			<span className="muted small" data-testid="equipment-count">{(char.inventory || []).length} items</span>
		</div>
		{ctx.canShop ? <div className="mt"><ShopPanel char={char} update={update} policy={ctx.policy} /></div> : null}
	</>;
}

function SpellsStep ({ctx}) {
	const t = useT();
	const {char, update, result} = ctx;
	const own = p => !p.optional && stepOf(p) === "spells";
	const isExtra = c => (c.origin?.from || c.origin)?.type === "extra";
	const hasAny = result.pools.some(own) || result.choices.some(c => stepOf(c) === "spells" && !isExtra(c));
	const extras = result.pools.filter(p => p.optional);
	const sc = result.sheet.spellcasting;
	return <>
		{sc.classes.map(b => <p key={b.classKey} className="small"><b>{b.className}</b>: {t("sheet.spellDc")} {b.dc}, {t("sheet.spellAttack")} {fmtMod(b.attackDice ?? b.attack)}{b.maxLevel ? `, max level ${b.maxLevel}` : ""}</p>)}
		{hasAny ? <ChoiceList result={result} char={char} onChange={update} filter={c => stepOf(c) === "spells" && !isExtra(c)} poolFilter={own} sourcePolicy={ctx.policy} />
			: <p className="muted">{t("builder.spellsNone")}</p>}
		<section className="extras" data-testid="extras">
			<h3 className="section-title">{t("builder.extras")}</h3>
			<p className="small muted">{t("builder.extras.hint")}</p>
			<div className="choices">{extras.map(p => <PoolCard key={p.id} pool={p} char={char} onChange={update} sourcePolicy={ctx.policy} />)}</div>
			{result.choices.some(isExtra) ? <div className="mt"><ChoiceList result={result} char={char} onChange={update} filter={isExtra} sourcePolicy={ctx.policy} /></div> : null}
		</section>
	</>;
}

// A step must be a component with a fixed identity. An arrow function made inside the render of the
// builder would be a new component type on every change, and React would then rebuild the step and
// the text field would lose the focus after each key.
function DetailsStep ({ctx}) {
	return <DetailsEditor id={ctx.id} char={ctx.char} update={ctx.update} result={ctx.result} />;
}

export function DetailsEditor ({id, char, update, result}) {
	const t = useT();
	const {idx, session, toast} = useApp();
	const d = char.details || {};
	const setD = (k, v) => update({...char, details: {...d, [k]: v}});
	const textFields = ["alignment", "age", "height", "weight", "eyes", "skin", "hair", "faith"];
	const longFields = ["personality", "ideals", "bonds", "flaws", "appearance", "backstory", "allies", "notes"];
	return <>
		<div className="row mb">
			<div className="field grow"><label htmlFor="d-name">{t("details.name")}</label>
				<div className="row"><input id="d-name" type="text" className="grow" maxLength={80} value={char.name || ""} onChange={e => update({...char, name: e.target.value})} />
					<DiceButton title={t("details.randomName")} onClick={() => {
						const n = randomName(idx, {species: result.sheet.species?.name});
						if (n) update({...char, name: n.slice(0, 80)});
					}} /></div>
			</div>
			<div className="field"><label>{t("details.portrait")}</label>
				<PortraitPicker id={id} char={char} classes={(result?.sheet?.classes || []).map(c => c.name).join(" / ")} species={result?.sheet?.species?.name} size={72} onChange={fields => update({...char, ...fields})} />
			</div>
		</div>
		<div className="row mb">{textFields.map(k => <div key={k} className="field"><label htmlFor={`d-${k}`}>{t(`details.${k}`)}</label><input id={`d-${k}`} type="text" maxLength={500} value={d[k] || ""} onChange={e => setD(k, e.target.value)} style={{width: 130}} /></div>)}</div>
		<div className="row mb">
			<button className="btn btn-sm" onClick={() => {
				const bg = idx.backgrounds.get(char.background?.key);
				const gen = generateBackstory(idx, {className: result.sheet.classes[0]?.name, backgroundName: result.sheet.background?.name, speciesName: result.sheet.species?.name, name: char.name, bg});
				const next = {...d};
				for (const [k, v] of Object.entries(gen.details)) if (!next[k] || k === "backstory") next[k] = String(v).slice(0, k === "backstory" ? 20000 : 500);
				update({...char, details: next});
			}}><DieIcon /> {t("details.backstoryGen")}</button>
			{session?.fivetoolsUrl ? <a className="small" href={`${session.fivetoolsUrl.replace(/\/?$/, "/")}lifegen.html`} target="_blank" rel="noopener noreferrer">{t("details.lifegenLink")}</a> : null}
		</div>
		{longFields.map(k => <div key={k} className="field"><label htmlFor={`d-${k}`}>{t(`details.${k}`)}</label><textarea id={`d-${k}`} maxLength={k === "backstory" || k === "notes" || k === "appearance" || k === "allies" ? 20000 : 500} value={d[k] || ""} onChange={e => setD(k, e.target.value)} rows={k === "backstory" ? 8 : 2} /></div>)}
	</>;
}

function ReviewStep ({ctx}) {
	const t = useT();
	const {idx} = useApp();
	const {char, update, result} = ctx;
	const missing = open(result);
	const noGear = equipmentMissing(char, idx);
	const fillAll = () => {
		const next = fill(char, idx, {sourcePolicy: ctx.policy}).char;
		update(equipmentMissing(next, idx) ? randomStartingEquipment(next, idx) : next);
	};
	return <>
		<h3 className="section-title">{t("builder.readyTitle")}</h3>
		{!missing.length && !noGear ? <div className="alert alert-success">{t("builder.ready")}</div> : <>
			<p>{t("builder.notReady", {n: missing.length + (noGear ? 1 : 0)})}</p>
			<ul className="checklist">
				{missing.map(c => <li key={c.id}><a href={`#/c/${ctx.id}/build/${stepOf(c)}`}>{t(`builder.step.${stepOf(c)}`)}</a>: {t(c.labelKey, c.params)}</li>)}
				{noGear ? <li><a href={`#/c/${ctx.id}/build/equipment`}>{t("builder.step.equipment")}</a>: {t("builder.gearOpen")}</li> : null}
			</ul>
			<button className="btn" onClick={fillAll}><DieIcon /> {t("builder.randomRest")}</button>
		</>}
		{result.warnings.length ? <><h3 className="section-title">{t("builder.warnings")}</h3><ul>{result.warnings.map((w, i) => <li key={i} className="small">{warningText(t, w)}</li>)}</ul></> : null}
	</>;
}

// ---------------------------------------------------------------------------------------------

/** Scroll to the first open decision of the current step and make it flash. */
function jumpToOpen () {
	const el = document.querySelector(".builder__main .choice.missing, .builder__main [data-open='true']");
	if (!el) return false;
	// The start of a tall part shows, for example of a list. A low one goes to the middle.
	el.scrollIntoView({behavior: "smooth", block: el.offsetHeight > window.innerHeight / 2 ? "start" : "center"});
	el.classList.remove("flash");
	void el.offsetWidth; // restart the animation
	el.classList.add("flash");
	el.querySelector("button:not([disabled]), select, input")?.focus({preventScroll: true});
	return true;
}

export function BuilderPage ({id, step: rawStep}) {
	const t = useT();
	const {idx, toast} = useApp();
	const C = useCharacter(id);
	const counts = useStepCounts(C.result, C.char, idx);
	// An unknown step in the address shows the first step.
	const step = STEPS.includes(rawStep) ? rawStep : "class";
	// "Next" with open decisions first shows them; a second click goes on.
	const [nudged, setNudged] = useState(null);
	useEffect(() => setNudged(null), [step]);
	const [sources, setSources] = useState(false);
	const [discarding, setDiscarding] = useState(false);
	const acted = useRef(false);
	// What the bar offers in the place of "Next": to select the entry that the list shows, see ListDetail, or to add
	// the equipment: {equipment, open, select}.
	const [marked, setMarked] = useState(null);
	const opts = useMemo(() => (C.char && idx ? availableOptions(idx, C.char.ruleset, C.policy) : null), [C.char?.ruleset, C.policy, idx]);
	if (C.error) return <div className="alert alert-danger">{C.error}</div>;
	if (!C.char || !C.result || !opts) return <Spinner label={t("common.loading")} />;
	if (C.readOnly) return <div className="alert alert-warning">{t("sheet.readOnly")}</div>;
	const ctx = {id, char: C.char, update: C.update, result: C.result, opts, policy: C.policy, canShop: C.canShop, leveling: C.leveling, onMark: setMarked};
	const Step = {class: ClassStep, background: BackgroundStep, species: SpeciesStep, abilities: AbilitiesStep, equipment: EquipmentStep, spells: SpellsStep, details: DetailsStep, review: ReviewStep}[step] || ClassStep;
	const ix = STEPS.indexOf(step);
	return <div className="builder">
		<nav className="steps" aria-label="Steps">{STEPS.map((s, i) => <a key={s} href={`#/c/${id}/build/${s}`} className={s === step ? "active" : ""}>
			<span>{i + 1}. {t(`builder.step.${s}`)}</span>
			{s === "review" ? null : counts[s] ? <span className="badge-open">{counts[s]}</span> : <span className="badge-done">{"✓"}</span>}
		</a>)}</nav>
		<div className="builder__main">
			<div className="row mb">
				<h2 className="section-title grow" style={{margin: 0}}>{t(`builder.step.${step}`)}</h2>
				{C.unsaved ? <span className="small text-danger" role="status">{t("common.notSaved")}</span> : C.saving ? <span className="small muted">{t("common.saving")}</span> : null}
				{C.party ? <span className="pill">{t("sheet.party", {name: C.party.name})}</span> : null}
				<button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => setSources(true)}>{sourcesText(t, C.policy)}</button>
				<SourceBadge source={C.char.ruleset} />
				{newCharacterId.is(id) ? <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => setDiscarding(true)}><Icon name="trash" size={16} /> {t("builder.discard")}</button> : null}
			</div>
			{discarding ? <Confirm action={t("builder.discard")} message={t("builder.discardConfirm", {name: C.char.name})} onNo={() => setDiscarding(false)} onYes={async () => {
				setDiscarding(false);
				try {
					await C.discard();
					newCharacterId.done(id);
					navigate("/");
				} catch (e) {
					toast(e.message, "error");
				}
			}} /> : null}
			{sources ? <SourcesDialog char={C.char} party={C.party} update={C.update} onClose={() => setSources(false)} /> : null}
			<SaveConflicts C={C} />
			<BlockedParts char={C.char} party={C.party} />
			{/* Narrow screens have no side column: the summary folds open here instead. */}
			<details className="preview-fold">
				<summary>{t("builder.summary")}: {[C.result.sheet.species?.name, C.result.sheet.classes.map(c => `${c.name} ${c.level}`).join(" / "), C.result.sheet.background?.name].filter(Boolean).join(" · ") || "—"}</summary>
				<Preview result={C.result} char={C.char} />
			</details>
			<Step ctx={ctx} />
			<div className="action-bar" role="navigation" aria-label={t("builder.stepNav")}>
				<button className="btn" disabled={ix <= 0} onClick={() => navigate(`/c/${id}/build/${STEPS[ix - 1]}`)}>{"←"} {t("common.back")}</button>
				<span className="action-bar__status" aria-live="polite">
					{marked ? null : counts[step] && step !== "review"
						? <button type="button" className="btn btn-sm btn-open" title={t("builder.openJumpHelp")} onClick={jumpToOpen}>{t("builder.openJump", {n: counts[step]})}</button>
						: <span>{t("builder.stepOf", {n: ix + 1, total: STEPS.length})}</span>}
					{/* A click in the list only shows an entry. So the way to select it is always in view, also below a long text. */}
					{marked ? <span className="action-bar__hint" data-testid="not-selected"><span>{marked.equipment ? t(marked.open && nudged === step ? "builder.equipmentPick" : "builder.equipmentNone") : t("builder.notSelected", {name: marked.name})}</span>
						{marked.compare ? <button type="button" className="btn" aria-haspopup="dialog" onClick={marked.compare}>{t("compare.button")}</button> : null}
						{marked.keep ? <button type="button" className="btn action-bar__keep" onClick={marked.keep.click}>{t("builder.keep", {name: marked.keep.name})}</button> : null}</span>
						: nudged === step && counts[step] ? <span className="action-bar__hint">{t("builder.stillOpen")}</span> : null}
				</span>
				{/* After a change on an earlier step, "Finish" skips the other steps. Open decisions lead to the review step, which lists them. */}
				{step !== "review" ? <button className="btn" title={t("builder.finishHelp")} onClick={() => navigate(open(C.result).length || counts.equipment ? `/c/${id}/build/review` : `/c/${id}/sheet`)}>{t("builder.finish")}</button> : null}
				{ix < STEPS.length - 1
					// While the list shows an entry that is not selected, "Select" has the place of "Next". Before the
					// equipment is there, its button has this place.
					? <button type="button" className="btn btn-primary action-bar__next" onClick={e => {
						// The second click of a double click on such a button does nothing more.
						if (e.detail > 1 && acted.current) return;
						acted.current = Boolean(marked);
						// An item that the player did not name would be left out, so the first click shows its field.
						if (marked?.open && nudged !== step && jumpToOpen()) {
							setNudged(step);
							return;
						}
						if (marked) {
							marked.select();
							setNudged(null);
							return;
						}
						if (nudged !== step && counts[step] && step !== "review" && jumpToOpen()) {
							setNudged(step);
							return;
						}
						navigate(`/c/${id}/build/${STEPS[ix + 1]}`);
					}}>{marked ? marked.equipment ? t("builder.applyEquipment") : t("builder.selectNow", {name: marked.name}) : <>{t("common.next")} {"→"}</>}</button>
					: <button className="btn btn-primary" onClick={() => navigate(`/c/${id}/sheet`)}>{t("builder.toSheet")}</button>}
			</div>
		</div>
		<Preview result={C.result} char={C.char} />
	</div>;
}

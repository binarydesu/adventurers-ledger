// The builder step "Abilities": the method, the scores and the decisions that change them.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {assignArray, STANDARD_ARRAY, classAbilityPriority, placeScores, pointBuyFor} from "@shared/engine/randomize.js";
import {MAX_SCORE, MORE_SCORE, baseScore, moreAbilities, openAbilities, pointBudget, pointsSpent, rolledScores, scoresFit,
	standardArray, withScores} from "@shared/engine/more-abilities.js";
import {ABILITIES, fmtMod, abilityMod, POINT_COST} from "@shared/util.js";
import {parseDice, rollDice} from "@shared/dice.js";
import {DieIcon, IntField} from "../ui.jsx";
import {ChoiceList} from "./Choices.jsx";

/** What is wrong with a dice formula for the scores, or null. */
function formulaProblem (formula, t) {
	try {
		const terms = parseDice(formula);
		if (!terms.some(x => x.type === "dice")) return t("abilities.formulaNoDice");
		return null;
	} catch (e) {
		return e?.message || t("abilities.formulaInvalid");
	}
}

/** The dice formula and the button that rolls all scores. */
function RollScores ({formula, onFormula, error, onRoll, count, hasMore, values, clamped}) {
	const t = useT();
	return <div className="row mb roll-scores">
		<label htmlFor="ab-formula">{t("abilities.formula")}</label>
		<input id="ab-formula" type="text" value={formula} maxLength={30} spellCheck={false} autoCapitalize="none" aria-invalid={Boolean(error)}
			aria-describedby="formula-help" onChange={e => onFormula(e.target.value.replace(/[^0-9dklhDKLH+\- ]/g, ""))} />
		<button className="btn btn-primary" disabled={Boolean(error)} onClick={onRoll}>
			<DieIcon /> {hasMore ? t("abilities.rollAllMore", {n: count}) : t("abilities.rollAll")}
		</button>
		<span className="muted">{values.length ? values.join(", ") : t("abilities.rollFirst")}</span>
		<span id="formula-help" className={`small${error ? " text-danger" : " muted"}`} style={{flexBasis: "100%"}}>
			{error ? `${t("abilities.formulaInvalid")} ${error}` : t("abilities.formulaHint")}
		</span>
		{clamped
			? <span className="small text-warning" role="status" style={{flexBasis: "100%"}}>
				{t(clamped === "clamped" ? "abilities.clamped" : "abilities.unusual")}
			</span>
			: null}
	</div>;
}

/** The field that sets one score. It depends on the method. `left` is the number of points of point buy. */
function ScoreControl ({ab, score, open, method, list, left, max, formulaError, onRoll, onSet, onSwap}) {
	const t = useT();
	const name = t(`ability.${ab}`);
	if (open && method === "roll") {
		return <button type="button" className="btn btn-sm" disabled={Boolean(formulaError)} aria-label={t("abilities.rollOne", {ability: name})}
			onClick={onRoll}><DieIcon /> {t("abilities.roll")}</button>;
	}
	if (method === "standard" || method === "roll") {
		return <select value={score} onChange={e => onSwap(Number(e.target.value))} aria-label={name}>
			{list.map(v => <option key={v} value={v}>{v}</option>)}
		</select>;
	}
	if (method === "pointbuy") {
		const nextCost = (POINT_COST[score + 1] ?? 99) - (POINT_COST[score] ?? 0);
		return <div className="row" style={{justifyContent: "center"}}>
			<button className="btn btn-xs" disabled={score <= 8} onClick={() => onSet(score - 1)}>{"−"}</button>
			<b>{score}</b>
			<button className="btn btn-xs" disabled={score >= 15 || nextCost > left} onClick={() => onSet(score + 1)}>+</button>
		</div>;
	}
	return <IntField min={1} max={max} value={score} onCommit={onSet} aria-label={name} />;
}

/** One ability: the field, the bonus and the total. `open`: the player still has to set this score. */
function AbilityBox ({total, ...control}) {
	const t = useT();
	const {ab, score, open, method, onSet} = control;
	const bonus = total - score;
	return <div className={`ability-box${open ? " ability-box--open" : ""}`} data-open={open ? "true" : undefined}>
		<div className="abbr">{t(`ability.${ab}`)}</div>
		<ScoreControl {...control} />
		{open && method !== "roll"
			? <button type="button" className="btn btn-xs" aria-label={t("abilities.keepOf", {n: score, ability: t(`ability.${ab}`)})}
				onClick={() => onSet(score)}>{t("abilities.keep", {n: score})}</button>
			: null}
		<div className="small muted">{t("abilities.bonus")}: {bonus >= 0 ? `+${bonus}` : bonus}</div>
		<div className="score">{total}</div>
		<div className="mod">{fmtMod(abilityMod(total))}</div>
	</div>;
}

export function AbilitiesStep ({ctx}) {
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
	const formulaError = formulaProblem(formula, t);
	const [clamped, setClamped] = useState(false);
	const inRange = v => Math.max(1, Math.min(30, v));
	const noteRange = raw => {
		if (raw.some(v => v !== inRange(v))) return setClamped("clamped");
		setClamped(raw.some(v => v < 3 || v > 18) ? "unusual" : false);
	};
	// Roll six scores, and one for each additional ability, with the formula and place them by the class's priorities.
	const rollAll = () => {
		if (formulaError) return;
		const raw = all.map(() => rollDice(formula).total);
		noteRange(raw);
		const rolled = raw.map(inRange);
		const moreRolled = {...char.abilities?.moreRolled, ...Object.fromEntries(more.map((ab, i) => [ab, rolled[6 + i]]))};
		const abilities = {
			...char.abilities, method: "roll", rollFormula: formula, rolled: rolled.slice(0, 6),
			...(Object.keys(moreRolled).length ? {moreRolled} : {}),
		};
		setAbilities(placeScores(abilities, classAbilityPriority(cls), more));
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
	const methodOpen = result.choices.find(c => c.id === "abilities")?.missing && !onlyMoreOpen;
	const boxOf = ab => {
		const score = scoreOf(ab);
		const open = onlyMoreOpen && openMore.includes(ab);
		// The score of a character can come from another variant of the rules. Then no value of the list fits.
		const list = [...new Set(values.length && !open ? [...values, score] : values)].sort((a, b) => b - a);
		return <AbilityBox key={ab} ab={ab} score={score} total={result.sheet.scores[ab]} open={open} method={method} list={list} left={left}
			max={more.includes(ab) ? MAX_SCORE : 30} formulaError={formulaError} onRoll={() => rollOne(ab)} onSet={n => setScores({[ab]: n})}
			onSwap={v => swap(ab, v)} />;
	};
	return <>
		<div className="row mb" data-open={methodOpen ? "true" : "false"}>
			<b>{t("abilities.method")}:</b>
			<div className="btn-group">
				{["standard", "pointbuy", "roll", "manual"].map(m => <button key={m} className={`btn btn-sm${method === m ? " active" : ""}`}
					onClick={() => setMethod(m)}>{t(`abilities.method.${m}`)}</button>)}
			</div>
			{cls ? <button className="btn btn-sm" onClick={recommend}>{t("abilities.suggest", {cls: cls.name})}</button> : null}
		</div>
		{method === "pointbuy" ? <p className={left < 0 ? "alert alert-danger" : "small"}>{t("abilities.pointsLeft", {n: left})}</p> : null}
		{method === "roll"
			? <RollScores formula={formula} onFormula={setFormula} error={formulaError} onRoll={rollAll} count={all.length} hasMore={more.length > 0}
				values={values} clamped={clamped} />
			: null}
		{onlyMoreOpen
			? <p className="alert alert-warning" role="status">
				{t("abilities.moreOpen", {names: openMore.map(ab => t(`ability.${ab}`)).join(", "), n: MORE_SCORE})}
			</p>
			: null}
		<div className="ability-grid">{all.map(boxOf)}</div>
		<h3 className="section-title">{t("builder.decisions")}</h3>
		<ChoiceList result={result} char={char} onChange={update} filter={c => c.type === "ability" || c.type === "asi" || c.id.endsWith(":ability:alt")}
			sourcePolicy={ctx.policy} />
	</>;
}

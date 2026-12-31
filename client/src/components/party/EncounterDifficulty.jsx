// How hard a fight of the planner is: the word, the scale of experience points and the hints.
import {ruleFor} from "@shared/engine/rule-differences.js";

const TONE = {trivial: "ok", low: "ok", easy: "ok", moderate: "warn", medium: "warn", high: "bad", hard: "bad", deadly: "bad", over: "bad"};
const short = n => String(Math.round(n * 100) / 100);

/** The difficulty in one word. Without the tables of the books, the benchmark decides. */
export function Rating ({result, t}) {
	if (!result.count) return null;
	const benchmark = () => (result.benchmark.deadly ? "benchDeadly" : "benchFine");
	const key = result.rating || (result.benchmark ? benchmark() : null);
	if (!key) return null;
	const tone = TONE[result.rating] || (result.benchmark.deadly ? "bad" : "ok");
	return <span className={`pill pill--${tone}`}>{t(`enc.rating.${key}`)}</span>;
}

/** The experience points on a scale with the difficulties of the group. */
function Scale ({result, ruleset, t}) {
	const {budgets, adjusted} = result;
	const top = Math.max(budgets.at(-1).xp * 1.25, adjusted * 1.05);
	const isEnd = ruleFor(ruleset, "budgetIs") === "end";
	const marks = isEnd ? [0, ...budgets.map(b => b.xp)] : budgets.map(b => b.xp);
	const share = xp => `${Math.min(100, (xp / top) * 100)}%`;
	return <div className="enc-scale">
		<div className="enc-scale__track" aria-hidden="true">
			{marks.map((from, i) => <span key={from} className={`enc-scale__zone enc-scale__zone--${i + 1}`}
				style={{left: share(from), right: `calc(100% - ${share(marks[i + 1] ?? top)})`}} />)}
			{adjusted ? <span className="enc-scale__at" style={{left: share(adjusted)}} /> : null}
		</div>
		<div className="small muted row wrap">{budgets.map(b => <span key={b.id} className={result.rating === b.id ? "enc-scale__now" : ""}>
			{t(isEnd ? "enc.upTo" : "enc.from", {name: t(`enc.rating.${b.id}`), xp: b.xp.toLocaleString()})}
		</span>)}
		{isEnd ? <span className={result.rating === "over" ? "enc-scale__now" : ""}>
			{t("enc.above", {name: t("enc.rating.over"), xp: budgets.at(-1).xp.toLocaleString()})}
		</span> : null}</div>
	</div>;
}

/** The experience points of the fight: all, for each character, and the adjusted ones of the 2014 rules. */
function Sum ({result, t}) {
	const adjusted = result.factor !== 1 ? ` · ${t("enc.adjusted", {factor: result.factor, xp: result.adjusted.toLocaleString()})}` : "";
	return <><b>{t("enc.xp", {xp: result.xp.toLocaleString()})}</b> · {t("enc.xpEach", {xp: result.each.toLocaleString()})}{adjusted}</>;
}

/** The ratings that sound harmless next to a benchmark that warns. */
const MILD = new Set(["trivial", "low", "easy", "moderate", "medium"]);

/** What the benchmark of the challenge ratings says about the fight. If the rating of the rules is milder, one sentence has both. */
function benchmarkText ({benchmark: b, rating}, t) {
	const single = () => (b.deadly ? "enc.bench.single" : "enc.bench.fine");
	const key = b.total > b.limit ? "enc.bench.over" : single();
	const text = t(key, {total: short(b.total), limit: short(b.limit), top: short(b.top), single: short(b.single)});
	return b.deadly && MILD.has(rating) ? t("enc.bench.but", {rating: t(`enc.rating.${rating}`), text}) : text;
}

export function Difficulty ({result, later, ruleset, t}) {
	const b = result.benchmark;
	if (!b) return <p className="small muted">{t("enc.noFighters")}</p>;
	return <>
		{result.budgets ? <Scale result={result} ruleset={ruleset} t={t} /> : null}
		{result.count ? <>
			<p className="enc-sum">{result.budgets ? <Sum result={result} t={t} /> : null}</p>
			<ul className="enc-hints small">
				{later ? <li>{t("enc.later", {n: later})}</li> : null}
				<li className={b.deadly ? "enc-hints__hot" : ""}>{benchmarkText(result, t)}</li>
				{result.hints.map(h => <li key={h}>{t(`enc.hint.${h}`)}</li>)}
				{result.unknown ? <li>{t("enc.hint.unknown", {n: result.unknown})}</li> : null}
			</ul>
		</> : null}
	</>;
}

// Focused level-up dialog: class (incl. multiclass), hit points, new features and decisions.
import {useMemo, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {navigate} from "../lib/router.js";
import {useCharacter} from "../lib/character.js";
import {PageWait} from "../components/ui.jsx";
import {availableOptions} from "@shared/engine/randomize.js";
import {levelChanges, levelSwaps} from "@shared/engine/level-changes.js";
import {displayName} from "@shared/util.js";
import {XpLine} from "../components/party/Levels.jsx";
import {applyLevel, classChoice, previewLevel, rolledHp, withLevelHp} from "../components/builder/level-up.js";
import {useLevelUpResult} from "../components/builder/level-up-result.js";
import {LevelUpDone} from "../components/builder/LevelUpDone.jsx";
import {LevelUpClass} from "../components/builder/LevelUpClass.jsx";
import {LevelUpGains} from "../components/builder/LevelUpGains.jsx";
import {LevelUpSwaps} from "../components/builder/LevelUpSwap.jsx";

/** The party has not opened this level yet. */
function LockedLevel ({id, level, leveling}) {
	const t = useT();
	const {rule} = leveling;
	return <div>
		<h2 className="section-title">{t("levelup.title", {n: level})}</h2>
		<div className="panel" data-testid="level-locked"><div className="panel__body">
			<p><b>{t(`levels.locked.${rule.mode}`, {n: level})}</b></p>
			{rule.mode === "xp" ? <XpLine leveling={leveling} /> : null}
			<p className="small muted">{t("levels.lockedHint")}</p>
			<div className="row">
				<a className="btn btn-primary" href={`#/c/${id}/plan`}>{t("plan.button")}</a>
				<a className="btn" href={`#/c/${id}/sheet`}>{t("common.back")}</a>
			</div>
		</div></div>
	</div>;
}

/** Whether the level-up takes the plan of the character. Another class than the planned one has no plan. */
function PlanNote ({choice, use, onUse}) {
	const t = useT();
	const {idx} = useApp();
	const {plannedKey, chosenKey, canPlan} = choice;
	return <div className="alert alert-info" data-testid="plan-note">
		{canPlan
			? <label className="row">
				<input type="checkbox" checked={use && chosenKey === plannedKey} disabled={chosenKey !== plannedKey}
					onChange={e => onUse(e.target.checked)} />{" "}
				<span>{t("plan.take")} ({idx.classes.get(plannedKey)?.name})</span>
			</label>
			: <span>{t("plan.classLost", {name: displayName(plannedKey.split("|")[0])})}</span>}
	</div>;
}

export function LevelUpPage ({id}) {
	const t = useT();
	const {idx} = useApp();
	const C = useCharacter(id);
	const [cls, setCls] = useState(null);
	const [hpMode, setHpMode] = useState("avg");
	const [rolled, setRolled] = useState(""); // the text of the field: a roll of the app or of the player
	/** Another class has another hit die, so a roll does not stay. */
	const pickClass = key => {
		setCls(key);
		setHpMode("avg");
		setRolled("");
	};
	const [usePlan, setUsePlan] = useState(true);
	const [swaps, setSwaps] = useState({}); // {decision id: {from, to}} for the choices that the player replaces
	const outcome = useLevelUpResult(id, C.char?.levels?.length);
	const finish = () => {
		outcome.forget();
		navigate(`/c/${id}/sheet`);
	};
	const ruleset = C.char?.ruleset;
	const opts = useMemo(() => (ruleset && idx ? availableOptions(idx, ruleset, C.policy) : null), [ruleset, C.policy, idx]);
	if (C.error || !C.char || !C.result || !opts || !C.partyKnown) return <PageWait error={C.error} retry={C.reload} />;
	if (C.readOnly) return <div className="alert alert-warning">{t("sheet.readOnly")}</div>;
	const {char, result} = C;
	const levels = char.levels || [];
	const nextLevel = levels.length + 1;
	if (outcome.done) {
		const update = next => C.update(withLevelHp({char: next, idx, result, policy: C.policy}));
		return <LevelUpDone char={char} result={result} shown={outcome.shown} lost={outcome.lost} update={update} policy={C.policy} onDone={finish} />;
	}
	if (levels.length >= 20) return <div className="alert alert-info">{t("levelup.max")}</div>;
	if (!levels.length) {
		navigate(`/c/${id}/build/class`);
		return null;
	}
	const {rule} = C.leveling;
	if (nextLevel > C.leveling.max) return <LockedLevel id={id} level={nextLevel} leveling={C.leveling} />;
	const choice = classChoice({char, idx, classes: opts.classes, rule, picked: cls, scores: result.sheet.scores});
	const {chosenKey, plannedKey} = choice;
	const faces = choice.chosen?.hd?.faces || 8;
	const hp = hpMode === "roll" ? rolledHp(rolled, faces) : null;
	const preview = previewLevel({char, idx, classKey: chosenKey, hp, policy: C.policy});
	const changes = levelChanges(result, preview.res);
	const offered = levelSwaps(result, preview.res, chosenKey);
	// Only a replacement that is complete counts. One that is begun holds the button back, and so does a roll that the die cannot show.
	const chosenSwaps = offered.filter(s => swaps[s.id]?.from);
	const halfDone = chosenSwaps.some(s => !swaps[s.id].to) || (hpMode === "roll" && hp === null);
	const confirm = () => {
		const withPlan = Boolean(plannedKey && usePlan && chosenKey === plannedKey);
		const applied = applyLevel({idx, result, preview, swaps: chosenSwaps, values: swaps, withPlan, policy: C.policy});
		C.update(applied.char);
		outcome.record(nextLevel, applied.ages, applied.lost);
	};

	return <div>
		<h2 className="section-title">{t("levelup.title", {n: nextLevel})}</h2>
		{plannedKey ? <PlanNote choice={choice} use={usePlan} onUse={setUsePlan} /> : null}
		<LevelUpClass choice={choice} sheet={result.sheet} onPick={pickClass} faces={faces} hpMode={hpMode} rolled={rolled}
			onMode={setHpMode} onRolled={setRolled} averageOnly={Boolean(rule?.averageHp)} />
		<LevelUpGains changes={changes} gained={preview.gained} newChoices={preview.newChoices} />
		{offered.length ? <LevelUpSwaps offered={offered} values={swaps} onChange={setSwaps} /> : null}
		<div className="action-bar">
			<button className="btn" onClick={() => navigate(`/c/${id}/sheet`)}>{t("common.cancel")}</button>
			<span className="action-bar__status" aria-live="polite">{halfDone ? t("levelup.unfinished") : null}</span>
			<button className="btn btn-primary" disabled={halfDone} onClick={confirm}>{t("levelup.confirm")}</button>
		</div>
	</div>;
}

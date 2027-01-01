// Guided character builder: steps in 2024-PHB order, freely navigable, with a live preview.
import {useEffect, useLayoutEffect, useMemo, useRef, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {navigate} from "../lib/router.js";
import {useCharacter} from "../lib/character.js";
import {newCharacterId} from "../lib/new-character.js";
import {SourcesDialog, sourcesText} from "../components/sources/SourcePicker.jsx";
import {BlockedParts} from "../components/sources/BlockedParts.jsx";
import {SaveConflicts} from "../components/SaveConflicts.jsx";
import {Confirm, Icon, PageWait, SourceBadge} from "../components/ui.jsx";
import {STEPS, stepLabel, stepOf} from "../lib/builder-steps.js";
import {DetailsEditor} from "../components/DetailsEditor.jsx";
import {availableOptions} from "@shared/engine/randomize.js";
import {equipmentMissing} from "@shared/engine/equipment.js";
import {Preview} from "../components/builder/Preview.jsx";
import {ClassStep} from "../components/builder/ClassStep.jsx";
import {BackgroundStep, SpeciesStep} from "../components/builder/OriginSteps.jsx";
import {AbilitiesStep} from "../components/builder/AbilitiesStep.jsx";
import {EquipmentStep} from "../components/builder/EquipmentStep.jsx";
import {SpellsStep} from "../components/builder/SpellsStep.jsx";
import {ReviewStep} from "../components/builder/ReviewStep.jsx";
import {ActionBar} from "../components/builder/ActionBar.jsx";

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

// A step must be a component with a fixed identity. An arrow function made inside the render of the
// builder would be a new component type on every change, and React would then rebuild the step and
// the text field would lose the focus after each key.
function DetailsStep ({ctx}) {
	return <DetailsEditor id={ctx.id} char={ctx.char} update={ctx.update} result={ctx.result} />;
}

const STEP_PARTS = {
	class: ClassStep,
	background: BackgroundStep,
	species: SpeciesStep,
	abilities: AbilitiesStep,
	equipment: EquipmentStep,
	spells: SpellsStep,
	details: DetailsStep,
	review: ReviewStep,
};

/** The list of the steps, with the number of open decisions of each. */
function StepNav ({id, step, counts, ruleset}) {
	const t = useT();
	const list = useRef(null);
	// On a narrow window, the list is wider than the window. The current step goes to the middle, so the steps beside it show too.
	useLayoutEffect(() => {
		const frame = list.current.getBoundingClientRect();
		const active = list.current.querySelector(".active").getBoundingClientRect();
		list.current.scrollLeft += active.left - frame.left - (frame.width - active.width) / 2;
	}, [step]);
	const badge = s => (counts[s] ? <span className="badge-open">{counts[s]}</span> : <span className="badge-done">{"✓"}</span>);
	return <nav className="steps" ref={list} aria-label={t("builder.steps")}>
		{STEPS.map((s, i) => <a key={s} href={`#/c/${id}/build/${s}`} className={s === step ? "active" : ""} aria-current={s === step ? "step" : undefined}>
			<span>{i + 1}. {t(stepLabel(s, ruleset))}</span>
			{s === "review" ? null : badge(s)}
		</a>)}
	</nav>;
}

export function BuilderPage ({id, step: rawStep}) {
	const t = useT();
	const {idx, toast} = useApp();
	const C = useCharacter(id);
	const counts = useStepCounts(C.result, C.char, idx);
	// An unknown step in the address shows the first step.
	const step = STEPS.includes(rawStep) ? rawStep : "class";
	const [nudged, setNudged] = useState(null);
	const [sources, setSources] = useState(false);
	const [discarding, setDiscarding] = useState(false);
	// The steps are one page. "Back" of the browser can also leave a step while a dialog is open.
	useEffect(() => {
		setNudged(null);
		setSources(false);
		setDiscarding(false);
	}, [step]);
	const [marked, setMarked] = useState(null);
	const ruleset = C.char?.ruleset;
	const opts = useMemo(() => (ruleset && idx ? availableOptions(idx, ruleset, C.policy) : null), [ruleset, C.policy, idx]);
	if (C.error || !C.char || !C.result || !opts) return <PageWait error={C.error} retry={C.reload} />;
	if (C.readOnly) return <div className="alert alert-warning">{t("sheet.readOnly")}</div>;
	const ctx = {
		id, char: C.char, update: C.update, result: C.result, opts, policy: C.policy, canShop: C.canShop, leveling: C.leveling,
		onMark: setMarked,
	};
	const Step = STEP_PARTS[step] || ClassStep;
	const {sheet} = C.result;
	// The step "Review" shows the whole character itself.
	const isReview = step === "review";
	const summary = [sheet.species?.name, sheet.classes.map(c => `${c.name} ${c.level}`).join(" / "), sheet.background?.name].filter(Boolean).join(" · ");
	const discard = async () => {
		setDiscarding(false);
		try {
			await C.discard();
			newCharacterId.done(id);
			navigate("/");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	let saved = null;
	if (C.unsaved) saved = <span className="small text-danger" role="status">{t("common.notSaved")}</span>;
	else if (C.saving) saved = <span className="small muted">{t("common.saving")}</span>;
	// The bar stands below the grid, so it is as wide as the page with its side columns.
	return <><div className={`builder${isReview ? " builder--review" : ""}`}>
		<StepNav id={id} step={step} counts={counts} ruleset={C.char.ruleset} />
		<div className="builder__main">
			<div className="row mb">
				<h2 className="section-title grow" style={{margin: 0}}>{t(stepLabel(step, C.char.ruleset))}</h2>
				{saved}
				{C.party ? <span className="pill">{t("sheet.party", {name: C.party.name})}</span> : null}
				<button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => setSources(true)}>{sourcesText(t, C.policy)}</button>
				<SourceBadge source={C.char.ruleset} />
				{newCharacterId.is(id) ? <button type="button" className="btn btn-sm" aria-haspopup="dialog" aria-label={t("builder.discard")}
					title={t("builder.discard")} onClick={() => setDiscarding(true)}><Icon name="trash" size={16} /></button> : null}
			</div>
			{discarding
				? <Confirm action={t("builder.discard")} message={t("builder.discardConfirm", {name: C.char.name})} onNo={() => setDiscarding(false)}
					onYes={discard} />
				: null}
			{sources ? <SourcesDialog char={C.char} party={C.party} update={C.update} onClose={() => setSources(false)} /> : null}
			<SaveConflicts C={C} />
			<BlockedParts key={id} id={id} char={C.char} party={C.party} />
			{/* Narrow screens have no side column: the summary folds open here instead. */}
			{isReview ? null : <details className="preview-fold">
				<summary>{t("builder.summary")}: {summary || "—"}</summary>
				<Preview result={C.result} char={C.char} />
			</details>}
			<Step ctx={ctx} />
		</div>
		{isReview ? null : <Preview result={C.result} char={C.char} />}
	</div>
	<ActionBar id={id} step={step} result={C.result} counts={counts} marked={marked} nudged={nudged} setNudged={setNudged} />
	</>;
}

// The bar below a builder step: back, the open decisions, finish and next.
import {useRef} from "react";
import {useT} from "../../i18n/index.js";
import {navigate} from "../../lib/router.js";
import {STEPS} from "../../lib/builder-steps.js";
import {open} from "@shared/engine/decisions.js";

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

/** The status between the buttons: what is marked in the list, the open decisions or the number of the step. */
function Status ({step, marked, nudged, openCount}) {
	const t = useT();
	const ix = STEPS.indexOf(step);
	let jump = null;
	if (!marked) {
		jump = openCount && step !== "review"
			? <button type="button" className="btn btn-sm btn-open" title={t("builder.openJumpHelp")} onClick={jumpToOpen}>
				{t("builder.openJump", {n: openCount})}
			</button>
			: <span>{t("builder.stepOf", {n: ix + 1, total: STEPS.length})}</span>;
	}
	// A click in the list only shows an entry. So the way to select it is always in view, also below a long text.
	let hint = nudged === step && openCount ? <span className="action-bar__hint">{t("builder.stillOpen")}</span> : null;
	if (marked) {
		const text = marked.equipment
			? t(marked.open && nudged === step ? "builder.equipmentPick" : "builder.equipmentNone")
			: t("builder.notSelected", {name: marked.name});
		hint = <span className="action-bar__hint" data-testid="not-selected">
			<span>{text}</span>
			{marked.compare ? <button type="button" className="btn" aria-haspopup="dialog" onClick={marked.compare}>{t("compare.button")}</button> : null}
			{marked.keep
				? <button type="button" className="btn action-bar__keep" onClick={marked.keep.click}>{t("builder.keep", {name: marked.keep.name})}</button>
				: null}
		</span>;
	}
	return <span className="action-bar__status" aria-live="polite">
		{jump}
		{hint}
	</span>;
}

/**
 * `marked` is what the bar offers in the place of "Next": to select the entry that the list shows, see ListDetail, or to
 * add the equipment: {equipment, open, select}. "Next" with open decisions first shows them, `nudged` is the step
 * where that happened; a second click goes on.
 */
export function ActionBar ({id, step, result, counts, marked, nudged, setNudged}) {
	const t = useT();
	const acted = useRef(false);
	const ix = STEPS.indexOf(step);
	const next = () => {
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
	};
	// With open decisions, the way leads to the review step, which lists them. So the button has the name of this step.
	const isOpen = open(result).length > 0 || counts.equipment > 0;
	const finish = () => navigate(isOpen ? `/c/${id}/build/review` : `/c/${id}/sheet`);
	let nextLabel = <>{t("common.next")} {"→"}</>;
	if (marked) nextLabel = marked.equipment ? t("builder.applyEquipment") : t("builder.selectNow", {name: marked.name});
	// After "Select" or "Add starting equipment", the buttons move, and "Finish" can be below the mouse. So the second click
	// of a double click does nothing in the whole bar.
	return <div className="action-bar" role="navigation" aria-label={t("builder.stepNav")}
		onClickCapture={e => e.detail > 1 && acted.current && e.stopPropagation()}>
		<button className="btn" disabled={ix <= 0} onClick={() => navigate(`/c/${id}/build/${STEPS[ix - 1]}`)}>{"←"} {t("common.back")}</button>
		<Status step={step} marked={marked} nudged={nudged} openCount={counts[step]} />
		{/* After a change on an earlier step, this button skips the other steps. */}
		{step !== "review" ? <button className="btn" title={t(isOpen ? "builder.reviewHelp" : "builder.finishHelp")} onClick={finish}>
			{t(isOpen ? "builder.step.review" : "builder.finish")}
		</button> : null}
		{ix < STEPS.length - 1
			// While the list shows an entry that is not selected, "Select" has the place of "Next". Before the
			// equipment is there, its button has this place.
			? <button type="button" className="btn btn-primary action-bar__next" onClick={next}>{nextLabel}</button>
			: <button className="btn btn-primary" onClick={() => navigate(`/c/${id}/sheet`)}>{t("builder.toSheet")}</button>}
	</div>;
}

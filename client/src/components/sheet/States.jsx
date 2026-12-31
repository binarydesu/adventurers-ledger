// The states of a character, such as a rage or a transformation: the switches of the Features tab and of the dialog
// "+ Effect", and their values in words. The rules are in @shared/engine/collect/states.js. A state that is on stands in
// the line "On you".
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {aboutFeature} from "@shared/engine/text-numbers.js";
import {usesLeft} from "@shared/engine/counters.js";
import {setMode} from "@shared/engine/modes.js";
import {canPay, paidFor, pickState, takeBack} from "@shared/engine/state-cost.js";
import {stateText} from "./effect-text.js";
import {ModeField} from "./Modes.jsx";

const ON = "on";

/** The states that are on, for the line "On you": [{id, name, text, feature, end}]. A pick inside a state belongs to it. */
export function activeStates (t, sheet, setState) {
	const all = sheet.states || [];
	const picked = ({options, value}) => options.find(option => option.value === value)?.label;
	return all.filter(one => one.isOn && !one.of).map(one => {
		const parts = [one, ...all.filter(({of, isOn}) => isOn && of === one.id)];
		return {
			id: one.id, name: one.name, feature: one.feature,
			text: parts.flatMap(part => [picked(part), stateText(t, part)]).filter(Boolean).join(" · "),
			end: () => setState(s => setMode(s, one.id, null)),
		};
	});
}

/**
 * What the state costs, or what the player paid for it with the way to take it back. `state` is the play state. It is
 * nothing for a state without a cost.
 */
function CostLine ({one, state, sheet, setState}) {
	const t = useT();
	const {resources} = sheet;
	const leftOf = id => usesLeft(state, resources.find(counter => counter.id === id));
	const listOf = costs => costs.map(({id, name, count}) => t("states.costOf", {count, name, left: leftOf(id)})).join(", ");
	const paid = paidFor(state, one);
	if (paid.length) return <p className="small state-text" role="status" data-testid="state-paid">
		{t("states.paid", {costs: listOf(paid)})}{" "}
		{setState ? <button type="button" className="btn btn-xs no-print" aria-label={t("states.takeBackOf", {name: one.name})}
			onClick={() => setState(s => takeBack(s, one, resources))}>{t("states.takeBack")}</button> : null}
	</p>;
	if (!one.cost.length || one.isOn) return null;
	return <p className="small muted state-text">{t(canPay(state, one, resources) ? "states.costs" : "states.costsNone", {costs: listOf(one.cost)})}</p>;
}

/** One switch: a button for a state without options, and a list for one with options. */
export function StateSwitch ({one, state, sheet, setState}) {
	const t = useT();
	const {setPopover} = useApp();
	const pick = setState ? value => setState(s => pickState(s, one, value, sheet.resources)) : null;
	const cost = <CostLine one={one} state={state} sheet={sheet} setState={setState} />;
	const text = one.isOn ? stateText(t, one) : "";
	if (one.options.length) return <div data-testid="state">
		<ModeField mode={one} sheet={sheet} onPick={pick} none={one.ends ? t("states.off") : undefined} />
		{text ? <p className="small muted state-text">{text}</p> : null}
		{cost}
	</div>;
	return <div data-testid="state">
		<div className="mode-field">
			<button type="button" className="plain-btn attack-name" title={t("common.details")}
				onClick={() => setPopover({kind: "feature", entity: one.feature, about: aboutFeature(one.feature, sheet)})}>
				<b>{one.name}</b>{" "}
				<span className="small muted">ⓘ</span>
			</button>
			{pick ? <button type="button" className={`btn btn-sm${one.isOn ? " btn-primary" : ""}`} aria-pressed={one.isOn}
				aria-label={t(one.isOn ? "effects.endOf" : "states.startOf", {name: one.name})}
				onClick={() => pick(one.isOn ? null : ON)}>{t(one.isOn ? "effects.end" : "states.start")}</button>
				: <span className="muted">{t(one.isOn ? "states.on" : "states.off")}</span>}
		</div>
		{text ? <p className="small muted state-text">{text}</p> : null}
		{cost}
	</div>;
}

/** The switches of one group of features, or of all. A pick inside a state stands behind its state. */
export function StateList ({states, state, sheet, setState}) {
	const main = states.filter(one => !one.of || !states.some(({id}) => id === one.of));
	const inOrder = main.flatMap(one => [one, ...states.filter(({of}) => of === one.id)]);
	return inOrder.map(one => <StateSwitch key={one.id} one={one} state={state} sheet={sheet} setState={setState} />);
}

/** The switch of a state in the row of its feature in the box "Actions". The counter beside it shows what it spends. */
export function StateButton ({one, sheet, setState}) {
	const t = useT();
	return <button type="button" className={`btn btn-xs no-print${one.isOn ? " btn-primary" : ""}`} aria-pressed={one.isOn}
		aria-label={t(one.isOn ? "effects.endOf" : "states.startOf", {name: one.name})}
		onClick={() => setState(s => pickState(s, one, one.isOn ? null : ON, sheet.resources))}>{t(one.isOn ? "effects.end" : "states.start")}</button>;
}

/** The state that a row of the box "Actions" starts, or null. A state with options has its list in the tab "Features". */
export const stateOfRow = (sheet, row) => (sheet.states || []).find(one => !one.of && one.ends && !one.options.length && one.name === row.name) || null;

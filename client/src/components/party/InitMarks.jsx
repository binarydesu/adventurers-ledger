// The part "Effects" in the dialog of a combatant: the DM marks it with a weapon mastery of another combatant.
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {newItemId} from "@shared/engine/equipment.js";
import {lastingMasteries} from "@shared/engine/mastery-rules.js";
import {isRunning, toggleMasteryMark} from "@shared/initiative.js";
import {MarkPicker} from "../sheet/MasteryMarks.jsx";

/** `marked` is the combatant of the dialog. The list of the attackers starts with the one whose turn it is. */
export function InitMarks ({init, party, marked, change}) {
	const t = useT();
	const {idx} = useApp();
	const policy = {...party.sourcePolicy, variants: party.variants};
	const offered = idx ? lastingMasteries(idx, {ruleset: party.ruleset, policy}) : [];
	const marks = marked.masteryMarks || [];
	if (!offered.length && !marks.length) return null;
	const toggle = (mark, name, isOn) => change(now => toggleMasteryMark(now, marked.id, mark, newItemId),
		t(isOn ? "init.step.unmark" : "init.step.mark", {name: marked.name, condition: name}));
	return <MarkPicker offered={offered} marks={marks} attackers={init.combatants.filter(c => c.id !== marked.id)}
		first={isRunning(init) ? init.combatants[init.turn]?.id : null} onToggle={toggle} />;
}

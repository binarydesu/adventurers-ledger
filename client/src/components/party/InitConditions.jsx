// The conditions and the marks of a combatant in the initiative list.
import {ConditionLabels} from "../sheet/Conditions.jsx";
import {MarkLabels} from "../sheet/MasteryMarks.jsx";

/** The conditions and the marks of a combatant. A character of the app has those of its sheet, and the list has no second ones. */
export function Conditions ({c, member}) {
	const {conditions, exhaustion, masteryMarks} = c.characterId ? member?.state || {} : c;
	return <>
		<ConditionLabels value={conditions} exhaustion={exhaustion} who={c.name} />
		<MarkLabels marks={masteryMarks} who={c.name} />
	</>;
}

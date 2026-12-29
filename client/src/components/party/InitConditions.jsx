// The conditions of a combatant in the initiative list.
import {ConditionLabels} from "../sheet/Conditions.jsx";

/** The conditions of a combatant. A character of the app has those of its sheet, and the list has no second ones. */
export function Conditions ({c, member}) {
	if (!c.characterId) return <ConditionLabels value={c.conditions} who={c.name} />;
	if (!member) return null;
	return <ConditionLabels value={member.state?.conditions} exhaustion={member.state?.exhaustion} who={c.name} />;
}

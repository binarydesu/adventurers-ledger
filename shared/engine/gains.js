// The Choices that give a skill, a tool or a language. The same one can come from several places, so the engine marks
// what the character has already.

/** The label of such a Choice and the kind of its values. null: each value names its kind. */
const GAIN_KINDS = new Map([
	["choice.skills", "skill"], ["choice.skillSwap", "skill"], ["choice.tool", "tool"], ["choice.language", "language"],
	["choice.skillToolLanguage", null], ["choice.skillTool", null], ["choice.toolLanguage", null], ["choice.skillLanguage", null],
	["choice.replaceSkill", "skill"], ["choice.replaceTool", "tool"],
]);

export const givesGain = choice => GAIN_KINDS.has(choice.labelKey);

/** Whether the values of a Choice name their kind, so it can be between skills, tools and languages. */
export const isMixedGain = choice => GAIN_KINDS.get(choice.labelKey) === null;

/** What a value of such a Choice gives, such as "language:elvish". null for another Choice. */
export function gainKey (choice, value) {
	if (!givesGain(choice)) return null;
	const kind = GAIN_KINDS.get(choice.labelKey);
	return kind ? `${kind}:${value}` : String(value);
}

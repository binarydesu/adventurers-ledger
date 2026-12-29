// When the character has a weapon that exists only for a time: during a rage, while shifted, while a feature is active.
// The box "Actions" shows such an attack in a group of its own that names this time, so that it does not look permanent.

/** "When you enter your rage", "until your rage ends", "while raging", "during your rage" */
const RAGE = /\b(?:(?:enter|start|begin|activate)s? (?:a |your )?rage|(?:your|the) rage (?:ends|lasts)|raging|(?:during|in) (?:a |your )rage|while you rage)\b/i;
/** "While shifted, …", "While you are transformed, …". Nothing else follows, so "while holding a sword" is no state. */
const STATE = /\bwhile (?:you(?:'re| are) )?(?:in (?:your|this|the) )?(?<state>[a-z]{3,20}(?:ed|ing)|[a-z]{3,20} form)(?=[,.;]| you\b| your\b)/i;
/** "While climbing", "while holding a sword": this says when something helps, and not how long a weapon exists. */
const DOING = /\bwhile (?:you(?:'re| are) )?(?:not )?(?:climbing|holding|wielding|wearing|carrying|grappling|swimming|burrowing)\b/gi;
/** The text gives a time in other words. */
const FOR_A_TIME = /\b(?:while|until|during|shifted|transform(?:ed|s)?|minutes?|hours?|rounds?)\b/i;

/** Whether a sentence says that something lasts only for a time. */
export const isForATime = line => FOR_A_TIME.test(line.replace(DOING, ""));

/**
 * The time in the sentences that give a weapon: {state: "raging"}, {feature: name} when the words give no short name, or
 * null for a weapon that is always there.
 */
export function timeOf (lines, feature) {
	if (lines.some(line => RAGE.test(line))) return {state: "raging"};
	for (const line of lines) {
		const state = STATE.exec(line.replace(DOING, ""))?.groups.state;
		if (state) return {state: / form$/i.test(state) ? `in ${state.toLowerCase()}` : state.toLowerCase()};
	}
	return lines.some(isForATime) ? {feature} : null;
}

/** One key for each time, for the groups of the list. */
export const timeKey = when => (when.state ? `state:${when.state}` : `feature:${when.feature}`);

/** The time as words of the rules, for a file that has no translation. */
export const timeWords = when => (when.state ? `While ${when.state}` : `While ${when.feature} is active`);

/** The time as words. `t` is the translation of the page or of the PDF. */
export const timeText = (when, t) => (when.state
	? t("sheet.actions.whileState", {state: when.state})
	: t("sheet.actions.whileFeature", {name: when.feature}));

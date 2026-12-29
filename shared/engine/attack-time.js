// When the character has a weapon that is not always there: during a rage, while shifted, while a feature is active, or a
// few times per rest. The box "Actions" keeps such an attack behind a line that names this time, so that it does not look
// permanent. The module reads the sentences of the feature. It looks for the shortest name of the time first.

/** "When you enter your rage", "until your rage ends", "while raging", "while your rage is active" */
const RAGE = new RegExp([
	"\\b(?:enter|start|begin|activate)s? (?:a |your )?rage\\b",
	"\\b(?:your|the|a) rage (?:ends|lasts|is active)\\b",
	"\\b(?:during|in|duration of) (?:a |your )rage\\b",
	"\\bwhile (?:you(?:'re| are) )?raging\\b",
	"\\bwhile you rage\\b",
].join("|"), "i");
/** "While shifted, ...", "While you are transformed, ...". Nothing else follows, so "while holding a sword" is no state. */
const STATE = /\bwhile (?:you(?:'re| are) )?(?<state>[a-z]{3,20}(?:ed|ing))(?=[,.;:]| you\b| your\b)/i;
/** "While in your wolf form", "in this hybrid form". The words "in this form" name nothing. */
const FORM = /\b(?:while (?:you(?:'re| are) )?(?:in )?(?:your |this |that )?|in (?:your|this|that) )(?<form>[a-z]{3,20}(?: [a-z]{3,20})? form)\b/i;
const NO_NAME = /^(?:the|this|that|your|new|own|its|in) /i;

/** "While climbing", "while holding a sword": this says when something helps, and not how long a weapon exists. */
const DOING = /\bwhile (?:you(?:'re| are) )?(?:not )?(?:climbing|holding|wielding|wearing|carrying|grappling|swimming|burrowing)\b/gi;
/** The text gives a time in other words. */
const FOR_A_TIME = /\b(?:while|until|during|shifted|transform(?:ed|s)?|minutes?|hours?|rounds?)\b/i;
/** The time can also stand behind the weapon. Then it must be about the weapon, and not about a poisoned target. */
const LASTS = /\b(?:transformation|form|shape|change|mutation|effect|weapons?|claws?|fangs?|it|they|these|this) (?:lasts?|remains?) (?:for|until)\b/i;

/** "As an action, you can hurl a boulder", "In place of an unarmed strike, you can bite" */
const ONE_ATTACK = /^(?:as an? (?:bonus )?action, you\b|in place of an? (?:unarmed strike|attack)\b)/i;
/** "You can use this trait a number of times", "After you make the attack, the blade vanishes" */
const FEW_USES = /\byou can use (?:this|it)\b[^.]*\b(?:a number of times|once|twice)\b|\bafter you make the attack, the\b/i;

/** Whether a sentence says that something lasts only for a time. */
export const isForATime = line => FOR_A_TIME.test(line.replace(DOING, ""));

/** The name of a state in the sentences, such as "shifted" or "in wolf form", or null. */
function stateIn (lines) {
	for (const line of lines) {
		const text = line.replace(DOING, "");
		const state = STATE.exec(text)?.groups.state;
		if (state) return state.toLowerCase();
		const form = FORM.exec(text)?.groups.form;
		if (form && !NO_NAME.test(form)) return `in ${form.toLowerCase()}`;
	}
	return null;
}

/**
 * The time for which a weapon exists, or null for a weapon that is always there. `before` are the sentences up to the
 * one with the damage, and `after` the ones that follow. `feature` is the name of the feature. The result is one of:
 * - {state: "raging"}: the text has a short name for the time
 * - {feature}: the text has no short name
 * - {limited: true}: the weapon is there for one attack, and only a few times
 */
export function timeOf (before, after, feature) {
	if (before.some(line => RAGE.test(line))) return {state: "raging"};
	const state = stateIn(before);
	if (state) return {state};
	if (before.some(isForATime) || after.some(line => LASTS.test(line))) return {feature};
	const isOneAttack = before.some(line => ONE_ATTACK.test(line)) && [...before, ...after].some(line => FEW_USES.test(line));
	return isOneAttack ? {limited: true} : null;
}

/** One key for each time, to compare them. */
export function timeKey ({state, feature, limited}) {
	if (limited) return "limited";
	return state ? `state:${state}` : `feature:${feature}`;
}

/** The time as words of the rules, for a file that has no translation. */
export function timeWords ({state, feature, limited}) {
	if (limited) return "Limited uses";
	return state ? `While ${state}` : `While ${feature} is active`;
}

/** The time as words. `t` is the translation of the page or of the PDF. */
export function timeText ({state, feature, limited}, t) {
	if (limited) return t("sheet.actions.limitedUses");
	return state ? t("sheet.actions.whileState", {state}) : t("sheet.actions.whileFeature", {name: feature});
}

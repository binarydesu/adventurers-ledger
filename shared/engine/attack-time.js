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
/** "While shifted, ...", "While you are transformed, ...". Armor is no state in this sense. */
const STATE = /\bwhile (?:you(?:'re| are) )?(?<state>(?!un|armored|mounted)[a-z]{3,20}ed)(?=[,.;:]| you\b| your\b)/i;
/** "While in your wolf form", "in this hybrid form". The words "in this form" name nothing. */
const FORM = /\b(?:while (?:you(?:'re| are) )?(?:in )?(?:your |this |that )?|in (?:your|this|that) )(?<form>[a-z]{3,20}(?: [a-z]{3,20})? form)\b/i;
const NO_NAME = /^(?:the|this|that|your|new|own|its|in) /i;

/** The text gives a time in other words. */
const FOR_A_TIME = new RegExp([
	// "for 1 minute", "lasts up to 10 minutes", but not "a 1-hour ritual"
	"\\b(?:for|lasts?)(?: up to)? (?:\\d{1,2}|one|ten|an?) (?:minutes?|hours?|rounds?)\\b",
	"\\bfor the duration\\b",
	// "for the next hour"
	"\\bfor the next (?:\\d{1,2} |ten )?(?:minutes?|hours?|rounds?)\\b",
	// "until you dismiss it", "until the trance ends"
	"\\buntil you (?:dismiss|end|use|choose|revert|change|finish|die|are)\\b",
	"\\buntil (?:the|your|it|this)\\b",
	// "while in this form", "while the armor is active", "while you have these claws"
	"\\bwhile (?:you(?:'re| are) )?in (?:this|that|your|the)\\b",
	"\\bwhile (?:this|that|the|your|these) [^,.]{1,60} (?:is|are) (?:active|manifested|bound)\\b",
	"\\bwhile you have (?:this|these|your)\\b",
	"\\bwhile it lasts\\b",
	"\\bwhile (?:you(?:'re| are) )?(?:shifted|transformed|bound)\\b",
	"\\bin (?:this|that) form\\b",
	// "As a bonus action, you create a blade": somebody can take it away or put it away
	"\\bas a bonus action, you (?:can )?(?:create|manifest|conjure|summon|grow)\\b",
	// "You can use a bonus action to manifest claws"
	"\\buse a bonus action to (?:cause|create|manifest|conjure|summon|grow)\\b",
	// "while you bear the mark", "while you are in a frenzy"
	"\\bwhile you (?:bear|are in)\\b",
	// "you can transform", but not "one of your arms is transformed"
	"\\byou (?:can |may )?(?:magically )?transform\\b",
	// "You drink it and transform into a wolf", but not "your teeth transform into fangs"
	"(?<!\\byour [a-z' ]{1,40} )\\btransform into\\b",
].join("|"), "i");
/** The time can also stand behind the weapon. Then it must be about the weapon, and not about a poisoned target. */
const LASTS = new RegExp(
	"\\b(?:transformation|form|shape|change|mutation|effect|weapons?|claws?|fangs?|it|they|these|this)"
	+ " (?:lasts? (?:for|until)|remains? (?:for|until you (?:dismiss|end|use)))\\b", "i",
);

/** "While climbing", "while you aren't holding anything": this says when something helps, and not how long it exists. */
const DOING = /\bwhile (?:you(?:'re| are| aren't| are not) )?(?:not )?(?:climbing|holding|wielding|wearing|carrying|grappling|swimming|burrowing)\b/gi;
const IS_CONDITION = /\b(?:while|until|during)\b/i;

/** "As an action, you can hurl a boulder", "In place of an unarmed strike, you can bite" */
const ONE_ATTACK = /^(?:as an? (?:bonus )?action, you\b|in place of an? (?:unarmed strike|attack)\b)/i;
/** "You can use this trait a number of times", "After you make the attack, the blade vanishes" */
const FEW_USES = /\byou can use (?:this|it)\b[^.]*\b(?:a number of times|once|twice)\b|\bafter you make the attack, the\b/i;

/** The name of a state in a sentence, such as "shifted" or "in wolf form", or null. */
function stateIn (line) {
	const state = STATE.exec(line)?.groups.state;
	if (state) return state.toLowerCase();
	const form = FORM.exec(line)?.groups.form;
	return form && !NO_NAME.test(form) ? `in ${form.toLowerCase()}` : null;
}

/** Whether a sentence sets a condition or a time for what follows. Such a sentence is not always clear. */
export const hasCondition = line => RAGE.test(line) || IS_CONDITION.test(line.replace(DOING, ""));

/**
 * The time for which a weapon exists, or null for a weapon that is always there. `before` are the sentences up to the
 * one with the damage, and `after` the ones that follow. `feature` is the name of the feature. The result is one of:
 * - {state: "raging"}: the text has a short name for the time
 * - {feature}: the text has no short name
 * - {limited: true}: the weapon is there for one attack, and only a few times
 */
export function timeOf (before, after, feature) {
	if (before.some(line => RAGE.test(line))) return {state: "raging"};
	const state = before.map(stateIn).find(Boolean);
	if (state) return {state};
	if (before.some(line => FOR_A_TIME.test(line)) || after.some(line => LASTS.test(line))) return {feature};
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

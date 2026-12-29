// Whether an attack itself takes a bonus action or a reaction: "You can use your fangs to make an unarmed strike as a
// bonus action." It is not the same as "As a bonus action, you grow fangs", after which the Attack action uses them.

/** The words for an attack that the character makes. */
const ATTACK = "(?:unarmed strikes?|attacks?)\\b";
const MAKES_ATTACK = new RegExp(`\\bmake (?:[a-z' ]{0,60} )?${ATTACK}`, "i");
const FORMS = [
	{type: "bonus", words: "a bonus action"},
	{type: "reaction", words: "(?:a|your) reaction"},
].map(({type, words}) => ({type, form: new RegExp([
	// "make an unarmed strike with them as a bonus action"
	`\\bmake (?:[a-z' ]{0,60} )?${ATTACK}[a-z' ]{0,60} as ${words}\\b`,
	// "use a bonus action to make one attack"
	`\\b${words} to make\\b`,
	// "As a bonus action, you can make an attack", "as a bonus action, you can use your fangs to make an unarmed strike"
	`\\bas ${words}(?: on your turn)?, you can (?:use your [a-z' ]{1,60} to )?make\\b`,
].join("|"), "i")}));

/**
 * The type of the action that the attacks in the sentences take: "bonus", "reaction", or null for the Attack action. One
 * sentence about an attack without such words is enough for the Attack action.
 */
export function attackAction (lines) {
	const attacks = lines.filter(line => MAKES_ATTACK.test(line));
	const found = FORMS.find(({form}) => attacks.length && attacks.every(line => form.test(line)));
	return found?.type || null;
}

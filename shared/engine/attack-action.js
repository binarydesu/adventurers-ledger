// Whether an attack itself takes a bonus action or a reaction: "You can use your fangs to make an unarmed strike as a
// bonus action." It is not the same as "As a bonus action, you grow fangs", after which the Attack action uses them.

/** Sentences that only repeat an attack from before them: "You can make this attack a number of times" */
const REPEATS = /\bmake this attack\b/i;
/** The words for an attack that the character makes: "make an attack", "bite a creature as an unarmed strike" */
const ATTACK = "(?:unarmed strikes?|attacks?)\\b";
const MAKES_ATTACK = new RegExp(`\\bmake (?:[a-z' ]{0,60} )?${ATTACK}|\\bas an unarmed strike\\b|\\buse (?:this|your) [a-z' ]{0,30}attack as an?\\b`, "i");
/** The weapon also works with the Attack action, or it is a weapon like all others. */
const ALSO_NORMAL = /\b(?:when(?:ever)? you (?:use|take)|as part of) the attack action\b|\bwhen(?:ever)? you attack with\b|\b(?:simple|martial) (?:melee |ranged )?weapons?\b/i;
/** "on your turn", "on your other turns while shifted", "while your rage is active" */
const ON_TURN = "(?: on [a-z' ]{1,30} turns?)?(?: while [a-z' ]{1,40})?";
const FORMS = [
	{type: "bonus", words: "a bonus action"},
	{type: "reaction", words: "(?:a|your) reaction"},
].map(({type, words}) => ({type, form: new RegExp([
	// "make an unarmed strike with them as a bonus action"
	`\\bmake (?:[a-z' ]{0,60} )?${ATTACK}[a-z' ]{0,60} as ${words}\\b`,
	// "use a bonus action to make one attack"
	`\\b${words} to make\\b`,
	// "As a bonus action, you can make an attack", "as a bonus action, you can use your fangs to make an unarmed strike"
	`\\bas ${words}${ON_TURN}, you can (?:use (?:your|the) [a-z' ]{1,60} to )?make\\b`,
	// "You gain an additional reaction, which you can use only to make a tail attack"
	`\\b${type === "bonus" ? "bonus action" : "reaction"}\\b[^.]{0,40} use only to make\\b`,
	// "You can use this bite attack as a bonus action"
	`\\buse (?:this|your) [a-z' ]{0,30}attack as ${words}\\b`,
	// "As a bonus action, you can bite a creature as an unarmed strike"
	`\\bas ${words}${ON_TURN}, you can [a-z' ]{1,60} as an unarmed strike\\b`,
].join("|"), "i")}));

/**
 * The type of the action that the attacks in the sentences take: "bonus", "reaction", or null for the Attack action. One
 * sentence about an attack without such words is enough for the Attack action. `rest` are the sentences behind the damage.
 * A bonus action there gives one more attack, so they can only show that the Attack action works too.
 */
export function attackAction (lines, rest = []) {
	if ([...lines, ...rest].some(line => ALSO_NORMAL.test(line))) return null;
	const attacks = lines.filter(line => MAKES_ATTACK.test(line) && !REPEATS.test(line));
	const found = FORMS.find(({form}) => attacks.length && attacks.every(line => form.test(line)));
	return found?.type || null;
}

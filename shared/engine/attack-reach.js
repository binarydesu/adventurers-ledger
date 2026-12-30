// How far an unarmed strike or a natural weapon reaches, as the text of its feature says it.

const NORMAL_REACH = 5;
const LONG_REACH = 10;
const FEET = "(?<feet>\\d{1,2}) ?(?:feet|ft)\\b";

/** The reach of the weapon itself. */
const OWN_REACH = [
	// "It has a reach of 10 feet", "a natural weapon with a reach of 10 ft."
	`\\b(?:has|have|natural weapons? with) a reach of ${FEET}`,
	// "It deals 1d6 slashing damage, as well as 15 feet of reach"
	`\\bas well as ${FEET} of reach\\b`,
	// "You can make unarmed strikes with it against targets up to 10 feet away from you"
	`\\bunarmed strikes?(?: with it)? against targets? up to ${FEET} away\\b`,
].map(form => new RegExp(form, "i"));
/** "It has the finesse and reach properties" */
const REACH_PROPERTY = /\bthe (?:[a-z-]+,? (?:and )?)*reach(?:,? (?:and )?[a-z-]+)* propert(?:y|ies)\b/i;

/** "Your reach with unarmed strikes increases to 10 feet": the whole reach */
const STRIKE_REACH = [
	`\\byour reach (?:with|for) [^.]*unarmed (?:strike|attack)s?[^.]* (?:increases to|becomes|is) ${FEET}(?! (?:greater|longer|more))`,
].map(form => new RegExp(form, "i"));

/** Feet that add to the reach of the character. */
const LONGER_REACH = [
	// "Your reach is 5 feet greater than normal"
	`\\byour reach (?:with [^.]{1,100} )?is ${FEET} (?:greater|longer) than normal\\b`,
	// "Your reach increases by 5 feet", "your reach is increased by 5 feet when making unarmed strikes"
	`\\byour reach (?:with [^.]{1,100} )?(?:increases|is increased) by ${FEET}`,
	// "The range of your unarmed strikes increases by 5 feet"
	`\\bthe (?:range|reach) of your unarmed strikes (?:increases|is increased) by ${FEET}`,
].map(form => new RegExp(form, "i"));
/** "Until the end of your turn, your reach increases by 5 feet": this is not there with each attack. */
const FOR_A_MOMENT = /\b(?:until|if|once|on|during|the first|for (?:the|that|this|one|an?)|while (?!making))\b/i;

const feetIn = (lines, forms) => lines.map(line => forms.map(form => form.exec(line)?.groups.feet).find(Boolean)).find(Boolean);

/** The reach that the sentences give the only weapon of a paragraph, or null. */
export function reachIn (lines) {
	const feet = feetIn(lines, [...OWN_REACH, ...STRIKE_REACH]);
	if (feet) return Number(feet);
	return lines.some(line => REACH_PROPERTY.test(line)) ? LONG_REACH : null;
}

/** The longer reach that a feature gives the strikes of the character in any of its sentences, or null. */
export function longerReach (lines) {
	const lasting = lines.filter(line => !FOR_A_MOMENT.test(line));
	const more = feetIn(lasting, LONGER_REACH);
	return more ? NORMAL_REACH + Number(more) : Number(feetIn(lasting, STRIKE_REACH)) || null;
}

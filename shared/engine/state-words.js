// The words around a value that counts only in a state: the time that they name, how a feature speaks of the state, and
// whom it speaks about. text-states.js finds the states, and state-sentence.js reads the values.

export const COUNT = "(?:\\d+(?:d\\d+)?|one|an?|ten|two|three|eight)";
/** It is over before the next turn of others, so nobody switches it on. */
const THIS_TURN = new RegExp("\\b(?:until|for|before|on|during) (?:the )?(?:end of )?(?:the|that|this|your|each) (?:current |same )?"
	+ "(?:turn|action|attack|roll|move|movement)\\b|\\brest of (?:the|that|your) turn\\b", "gi");
const LONG_TIME = new RegExp("\\b(?:until|before) (?:you|the end of your)[^.]{0,40} long rest\\b"
	+ `|\\bfor (?:the next )?(?:(?:8|eight|24|12|10|ten) hours|${COUNT} days?)\\b`, "i");
/** "whenever you are not underground or indoors": the player switches it for the place, and no rest ends it. */
const AT_PLACE = "(?:while|when|whenever|as long as) you(?:'re| are)(?: not|n't)? (?:underground|indoors|outdoors|outside)"
	+ "(?: (?:or|and) (?:underground|indoors))?";
const AT_A_PLACE = new RegExp(`\\b${AT_PLACE}\\b`, "i");
/** No rest ends such a state. */
const WHILE_KEPT = /\bas long as the [a-z' ]{3,30} is in (?:your|the creature's) possession\b|\blasts until you use this feature again\b/i;
export const SAME_TIME = /\b(?:for|during) (?:the duration of )?(?:that|this) (?:time|duration|period)\b|\bfor the duration\b/i;
/** "while you", "while this form is active". "While all rangers know the wilds" is no time. */
const WHILE = "\\bwhile (?=(?:you|your|in|it|they|this|that|these|the|active|transformed|raging|shifted|within|under|using|wearing|concentrating"
	+ "|maintaining)\\b)";
const A_TIME = new RegExp(`\\bfor (?:the next |up to |a duration of )?${COUNT} (?:minutes?|hours?|rounds?)\\b|\\bfor the next (?:minute|hour|round)\\b|${WHILE}`
	+ "|\\b(?:until|during|duration|as long as|active)\\b|\\blasts?\\b", "i");
/** The words about the uses of the feature, and about what the character wears, are not about the time of a state. */
const NO_STATE = [
	/\b(?:again|regains?|can't (?:use|do)|expended)\b[^.]*\b(?:until|when|rest)\b/gi,
	/\bonce you (?:use|have used)\b/gi,
	/\buntil they\b[^.,]*/gi,
	/\buntil you suffer level \d exhaustion\b/gi,
	/\bfor (?:the |its |both (?:the )?)?attack and damage rolls\b/gi,
	/\b(?:while|as long as|if|even (?:while|when|if)) [^.,]{0,30}\b(?:wearing|wielding|isn't active|incapacitated|conscious)\b[^.,]*/gi,
];
export const withoutLimits = line => NO_STATE.reduce((words, form) => words.replace(form, ""), line);

/** How long the state of a sentence lasts: "turn", "short", "long", or "kept" for one that no rest ends. null without a word about it. */
export function timeOf (line) {
	const sentence = withoutLimits(line);
	if (WHILE_KEPT.test(sentence) || AT_A_PLACE.test(sentence)) return "kept";
	if (LONG_TIME.test(sentence)) return "long";
	const rest = sentence.replace(THIS_TURN, "");
	if (rest !== sentence && !A_TIME.test(rest)) return "turn";
	return A_TIME.test(rest) ? "short" : null;
}

// ---------- The words of a state around a value ----------

const RAGING = "(?:while|when) (?:you(?:'re| are) )?raging|while (?:in|under) (?:a|your) rage|(?:while|when|as long as) your rage is active"
	+ "|during (?:your|a) rage|(?:while|when) you rage|until (?:your|the) rage ends";
const LASTING = "(?:is|are) (?:active|summoned|present|manifested|grown|unfurled|out|raised|in effect)|(?:lasts?|exists?|remains?(?: active)?)";
const SOMETHING = "[A-Za-z][A-Za-z' -]{0,40}?";
const IN_STATE = [
	RAGING,
	AT_PLACE,
	"(?:while|when|as long as) (?:you(?:'re| are) )?(?:in|within|using|under|wearing|wreathed in|surrounded by|transformed(?: by| using| with| into)?) "
		+ `(?:this|that|the|your|these) ${SOMETHING}`,
	"(?:while|when|as long as) (?:you(?:'re| are) )?(?:(?:shape-?)?shifted(?: with this (?:trait|feature))?|transformed"
		+ "|enlarged|manifested|in it|active|under this effect)",
	`(?:while|when|as long as) (?:it|they|(?:this|the|your|these) ${SOMETHING}) ${LASTING}`,
	"(?:while|as long as) you (?:maintain|are maintaining) (?:your )?concentration on [^,.]{3,40}",
	"while (?:you(?:'re| are) )?(?:maintaining concentration|concentrating) on [^,.]{3,40}",
	"when(?:ever)? you (?:finish|complete) an? (?:short|long) (?:or (?:short|long) )?rest",
	"in (?:this|that) (?:form|shape|state)",
	"for the duration(?: of [^,.]{3,40})?|(?:for|during) (?:the duration of )?(?:that|this) (?:time|duration|period)|during it|until then",
	`for (?:the next |up to )?${COUNT} (?:minutes?|hours?|rounds?)|for the next (?:minute|hour|round)`,
	"until [^,.]{3,60}? (?:ends?|fades?|expires?|disappears?|emerge|rest|dismiss it|turn|incapacitated)(?: \\(no action required\\))?",
	`that lasts? for ${COUNT} (?:minutes?|hours?)(?:, during which you can hover)?`,
].join("|");
const STARTS_IT = "as an? (?:bonus action|magic action|action|reaction)(?: on your turn)?";
const BEFORE = new RegExp(`^(?:${IN_STATE}|${STARTS_IT}), (?=your?\\b)`, "i");
const BEHIND = new RegExp(`,? (?:${IN_STATE})(?=\\.?$)`, "i");
/** "you can use your action to gain", "you can expend one use of it to give yourself" */
const TO_GAIN = /^you can (?:use|take|expend|spend) [^.;]{3,80}? to (?:gain|give yourself|grant yourself|have) /i;
/** "you gain the ability to sprout a pair of wings from your back, gaining" */
const ABLE_TO_GAIN = /^(?:(?:starting )?at \d+(?:st|nd|rd|th) level, )?you (?:gain|have) the ability to (?:sprout|grow|manifest|create) [^.,;]{3,60}, gaining /i;
/** "In addition, you can invoke the rune as a bonus action, gaining" */
const STARTED_BY_ACTION = /^(?:in addition, )?you can (?:invoke|activate) (?:the|this) [a-z ]{3,25} as an? (?:bonus )?action, gaining /i;
const CAN_GAIN = /^you can (?:gain|have|(?:give|grant) yourself) /i;
/** "This spectral cloak grants you", "granting you", "which gives you" */
export const GRANTING = /,? (?:and |which |that )?(?:grant(?:ing|s)?|giv(?:ing|es|e)) you (?=an? |the |resistance|immunity|advantage)/gi;
/** "You are blessed with an otherworldly presence, gaining advantage on all Charisma checks" */
const AND_GAINING = /^you are [^,.]{3,60}, gaining (?=(?:advantage|resistance|immunity) )/i;
const NEXT_PART = /(?:[,;] and |[,;] | and )(?=(?:you(?:'re| are| have| gain| can)?|have|gain|are immune|if|once (?:on each|per)|no creature|your (?:walking )?(?:speed|ac|reach|size|armor))\b)/i;
export {NEXT_PART};
/** The second part has a state of its own: "..., and while the Dragon is active, you have" */
export const OWN_STATE = /[,;] (?:and|but) (?=(?:while|until|during|for the duration)\b)/i;
/** A part of a sentence that starts so depends on something that the player has to check for each roll. */
export const DEPENDS = /^(?:to (?:gain|use|have)|if|when|while|whenever|once|as long as|at the (?:start|end)|after|unless|until|on your)\b/i;
const JOINED = /^(?:in addition|additionally|also|moreover|furthermore|finally|at the same time), /i;

const AT_LEVEL = /^(?:(?:starting|beginning) )?at \d+(?:st|nd|rd|th) level, (?=your?\b)/i;
/** Other words for the character, and words that say nothing about a value. */
const ITSELF = [
	[/^(?:as a side effect,|side effect:) /i, ""],
	[/,? (?:while|as long as|if) [^.]{0,60}\b(?:aren't|are not) incapacitated$/i, ""], [/ \((?:including|no action)[^)]{1,80}\)/gi, ""],
	[/^you grant yourself /i, "you gain "], [/^your spirit and body (?=gain|have)/i, "you "], [/^the (?:bearer|wearer) gains /i, "you gain "],
	[/^the (?:bearer|wearer)'s /i, "your "],
];
/** An option can leave out the verb: "Proficiency in Constitution saving throws", "An increase to speed of 10 feet". */
const WITHOUT_VERB = [
	[/, as described in chapter \d+(?=\.?$)/i, ""],
	[/^(?=(?:darkvision out to|proficiency in|resistance to) )/i, "you gain "],
	[/^an increase to (?:their |your )?speed (?:of|by) (\d+) feet(?: while the creature is unencumbered)?/i, "your speed increases by $1 feet"],
];
/** What helps the creature that has an object, such as a stone. The character can keep it. */
const OF_KEEPER = [
	[/^the creature's /i, "your "], [/^(?:the creature|a creature with the [a-z' ]{3,30} in its possession) gains /i, "you gain "],
];
const replaceAll = (forms, text) => forms.reduce((words, [form, by]) => words.replace(form, by), text);
/** A sentence in the usual words, for its place in the text. */
export const usualWords = (line, {option, time}) => replaceAll([...(time === "kept" ? OF_KEEPER : []), ...(option ? WITHOUT_VERB : [])], line);

export const plain = text => text.replace(/\.$/, "").replace(JOINED, "");
/** Words that say who does something: the character, or others. */
const ABOUT_YOU = /(?:^|, |\b(?:action|then|and|but|both) )(?:your?|the character)\b/i;
const ABOUT_OTHERS = /\bthey\b|^(?:on a fail[^,]*, )?(?:all|each|any|every)\b/i;
/** "Each creature is deafened and has ..." or "... they fall and have ...": the part without a "you" is about others. */
export function isAboutOthers (part, before) {
	if (!/^(?:have|gain|are)\b/i.test(part)) return false;
	return before ? ABOUT_OTHERS.test(before) || !ABOUT_YOU.test(before) : part.startsWith("have ");
}
export const withYou = part => (/^(?:have|gain|are)\b/i.test(part) ? `you ${part}` : part);

/** A sentence without the words of its state: {text, isInState}. */
export function withoutState (sentence) {
	let text = plain(sentence);
	let isInState = false;
	const cut = (form, by = "") => {
		const next = text.replace(form, by);
		if (next !== text) isInState = true;
		text = next;
	};
	text = replaceAll(ITSELF, text).replace(AT_LEVEL, "");
	cut(BEFORE);
	cut(BEHIND);
	cut(TO_GAIN, "you gain ");
	cut(ABLE_TO_GAIN, "you gain ");
	cut(STARTED_BY_ACTION, "you gain ");
	text = text.replace(AND_GAINING, "you gain ");
	text = text.replace(CAN_GAIN, "you gain ").replace(JOINED, "");
	return {text: replaceAll(ITSELF, text), isInState};
}

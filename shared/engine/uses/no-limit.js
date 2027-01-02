// Sentences that have the words of a limit and do not limit the feature, and the signs of a limit that no rule reads.
import {COUNT} from "./amounts.js";
import {AT_LEVEL} from "./phrases.js";

const anyOf = texts => new RegExp(texts.join("|"));

/** Another way to get a use back, which the player marks by hand. It changes neither the number nor the rest. */
const EXTRA = anyOf([
	"^you can (?:also )?expend [^.]{1,80} to restore (?:your|a|one) use\\b",
	"^(?:you|any time before you) (?:then )?regain the use of this feature\\b(?! when you finish a [a-z ]*rest\\.)",
	"^you (?:can )?(?:also )?restore (?:your|a|one) use\\b",
	"^you can also regain (?:uses by expending|(?:the )?use of this feature when)\\b",
	"^(?:when|whenever|if) you roll initiative\\b[^.]*\\bregain\\b",
	"^you (?:can )?regain one expended use when you use\\b",
	"^if you have no (?:more )?uses\\b[^.]*\\b(?:regain|gain)\\b",
	"^(?:when|whenever) you finish a short rest, you can regain the use of your\\b",
	// The player picks the feature: "When you finish a short rest, you can regain a use of a trait, such as your Loud Song."
	"^when you finish a short rest, you can regain (?:a|one) use of (?:a|one|any) (?:feature|trait|ability)\\b",
]);
/** "On a roll of 20, you regain a use of your Loud Song." Only the limit of this sentence says when, and it is no rest. */
const GIVES_BACK = /^(?!.*\b(?:rests?|dawn|days?|minutes?|hours?|weeks?|turns?)\b).*\b(?:regain|restore|recover)\b[^.]*\b(?:uses?\b|the ability to use\b)/;
export const isExtra = line => EXTRA.test(line) || GIVES_BACK.test(line);

/** A limit for one target: "a creature can't receive this benefit again until after a long rest". The feature has no limit by it. */
const FOR_TARGET = anyOf([
	"^(?!.*\\b\\d+d\\d+ (?:short|long) rests\\b)(?:.*\\b(?:it|they|creature|target) finish(?:es)?\\b"
	+ "|.*\\bcan't (?:affect|target) the same (?:creature|target)\\b"
	+ "|.*\\b(?:on|against) (?:it|them|(?:that|the|the same|this) (?:creature|target|attacker|person)) again\\b"
	+ "|creatures can (?:only )?benefit\\b"
	+ "|an? (?:creature|target) can (?:gain|benefit|receive|be|regain)\\b"
	+ "|(?:once|if|after|when) (?:an?|the|that) (?:creature|target)\\b[^.]*"
	+ "(?:\\bthat (?:creature|target) can't\\b|\\b(?:on|against) (?:it|that (?:creature|target)) again\\b))",
]);

const PICK = "(?:take|select|choose|gain|retake) (?:this|the same) "
	+ "(?:feat|talent|trait|upgrade|option|modification|invocation|gadget|fighting style|benefit)";
/** The words of a limit for something else, such as a number of attacks or how often the player can take a feat. */
const OTHER_MATTER = anyOf([
	`^(?:${AT_LEVEL}, )?you can attack ${COUNT}\\b`,
	"\\bdoesn't count against the number of\\b",
	"\\b(?:you|swarm) can attack (?:twice|a number of times)\\b",
	"\\bare still limited to the number of uses\\b",
	"\\bable to produce it once per day in addition to\\b",
	"^if you take this trait (?:multiple times|twice)\\b",
	"\\bbefore the bond ends\\b",
	"\\btimes longer\\b",
	// "You can use this without ill effects once per long rest. If you use it a second time ... Once you use it a second time, ..."
	"\\bwithout (?:negative|ill|harmful) effects once per\\b",
	"^if you use this (?:feature|trait|ability) a second time before\\b",
	"\\bdoesn't restore expended uses\\b",
	`\\b${PICK}[a-z' ]{0,20} (?:twice|more than once|(?:\\w+ )?(?:more|additional) times?)\\b`,
]);

/** Whether a sentence has the words of a limit and does not limit the feature. */
export const isNoLimit = line => isExtra(line) || FOR_TARGET.test(line) || OTHER_MATTER.test(line);

/** Parts of a sentence that look like a limit: what one use costs, and how long an effect lasts. */
const LOOKS = new RegExp([
	"\\b(?:expend|spend)(?:ing|s)? (?:up to )?(?:an additional|one additional|another|additional|two|three|four|\\d+|one or more) uses?\\b",
	"\\buntil you use (?:this feature|it) again\\b",
	"\\blasts? until you transform again or (?:finish|take) (?:a|your next) (?:short or long|short|long) rest\\b",
	"\\blasts? until you (?:finish|take) (?:a|your next) (?:short or long|short|long) rest\\b",
].join("|"), "g");
export const withoutLooks = line => line.replace(LOOKS, "");

const NOT_A_FACTOR = "(?! (?:your|the|as|its|that|their)\\b)";
/** Another number of uses. "Twice your level" and "roll the die twice" are none. */
const ANOTHER_NUMBER = new RegExp("(?<!\\broll\\b[^.]{0,80})(?:"
	+ `\\btwice\\b(?! per turn\\b)${NOT_A_FACTOR}|\\b(?:two|three|four|five|six|\\d+) (?:uses|times)\\b${NOT_A_FACTOR}`
	+ "|\\b(?:additional|extra|more|another) (?:uses?|times?)\\b)");
export const isAnotherNumber = text => ANOTHER_NUMBER.test(text);

const LIMIT = anyOf([
	"\\bexpended uses?\\b",
	"\\bnumber of (?:times|uses)\\b",
	"\\bcast\\b.*\\b(?:once|twice(?! the\\b))\\b",
	"^(?=.*\\bagain\\b)(?=.*\\b(?:rests?|days?|dawn|week)\\b)",
	"\\b(?:once|twice|times|uses?)\\b.*\\b(?:between|before|per|until|after|every|each)\\b.*\\b(?:rests?|days?|dawn|dusk|week)\\b",
	"\\bregain\\b.*\\b(?:ability|uses?)\\b",
]);
/** Whether a sentence that no rule reads limits the uses. Then the uses of the feature are not clear. */
export function isUnreadLimit (line) {
	const text = withoutLooks(line);
	return isAnotherNumber(text) || LIMIT.test(text);
}

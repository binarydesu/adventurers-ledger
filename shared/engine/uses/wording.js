// The usual words for a sentence that limits the uses of a feature. The books have few forms for it, and homebrew has
// many: "You may use this ability twice between rests" is "you can use this ability twice per long or short rest". The
// rules in this folder know only the forms of the books. A change here never drops a word that says for whom or when
// the limit counts, such as "that creature" or "of 6th level or higher".

const REST = "(?:short or long|long or short|short|long) rest";
const WHEN_REST = "(?:at the end of|(?:up)?on(?: completion of)?|following|after|whenever|once|when|each time)(?: finishing| you finish)? "
	+ `(?:a|each|every|any) (${REST})`;
/** What a text calls the thing with the limit. */
export const THING = "(?:feature|feat|exploit|ability|trait|benefit|property|power|energy|boon|gift|talent|technique|maneuver|invocation|manifestation|"
	+ "relic|rune|gadget|device|upgrade|application|mantra|craft|effect|option|action|bonus action|reaction|magic action)";
const THIS = `(?:this|the) ${THING}`;

/** "Starting at 6th level, ", "when you reach 6th level in this class, " */
const AT_LEVEL = new RegExp("\\b(?:(?:also )?(?:starting|beginning) (?:when you reach )?|once you reach |when you reach |when you reach at )?(?:at )?(?:the )?"
	+ "(\\d+(?:st|nd|rd|th))[- ]level(?: (?:in this class|as an? [a-z-]+))?(?=,|\\.)", "g");

/** One group: "finish a long rest in order to ". */
const BEFORE_YOU = `(\\bfinish a ${REST}) (?:before|in order to|to) (?:you )?(?:can )?`;

const HALF = "\\bhalf your [a-z' -]{3,40}?(?: bonus| modifier| level)";

/** [other words, usual words]. The sentence is in lower case. The order counts: a row can need the words of a row above it. */
const WORDS = [
	// A broken link in some files: "a long rest'24"
	[/(?<=\brest)'\d+/g, ""],
	[/[;,]$|(?<=[a-z)])$/, "."],
	// "can" and "can't"
	[/\b(?:can ?not|may not|shouldn't|(?:are|is) (?:unable|not able) to)\b/g, "can't"],
	[/\byou may\b/g, "you can"],
	[/\bcan only\b/g, "can"],
	[/\byou (?:need to|have to|must then|then must)\b/g, "you must"],
	[/\byou then can't\b/g, "you can't"],
	[/\bdoes not\b/g, "doesn't"],
	[/\bcan (?:do|use) (?:this|it)(?= (?:once|twice|a number of times|(?:three|four|five|six|\d) times)\b)/g, "can do so"],
	[/\byou can now\b/g, "you can"],
	[AT_LEVEL, "at $1 level"],
	// The rest
	[/\b(?<!until )(?:once|after) you(?:'ve| have) finish(?:ed)? (?=a (?:short|long)\b)/g, "when you finish "],
	[/\b(and|then|must) (?:require|need) (?=a (?:short|long)\b[a-z ]*\brest before you\b)/g, "$1 you must finish "],
	[/\b(?:have |has )?(?:finish(?:ed)?|complete[d]?|take|taken) (?=(?:a|an|your next|another) (?:short|long)\b)/g, "finish "],
	[/\b(?:completing|taking) (?=(?:a|an|your next|another) (?:short|long)\b)/g, "finishing "],
	[/\b(?:your next|another) (?=(?:short|long)\b[a-z ]*\brest\b)/g, "a "],
	[/\b(short|long) rest or (?:a )?(short|long) rest\b/g, "$1 or $2 rest"],
	[new RegExp(`\\buntil (?:after )?(?:you(?:'ve| have)? )?(?:finish )?a (${REST})\\b`, "g"), "until you finish a $1"],
	[/\b(?:in )?between (?:each |every |a )?(?=(?:short|long)\b[a-z ]*\brests?\b)/g, "per "],
	[/\bin between\b/g, "between"],
	[/\b(?:before|until) (?:you must )?(?:finish|finishing) a (?=(?:short|long)\b[a-z ]*\brest\.$)|\bbefore a (?=(?:short|long)\b[a-z ]*\brest\.$)/g, "per "],
	[/(?<=\b(?:once|twice|times) )(?:each|every|a) (?=(?:short|long)\b[a-z ]*\brest\b)/g, "per "],
	[/(?<=\bper (?:short or long|long or short|short|long)) rests\b/g, " rest"],
	[/\b(once|twice|times) (?:a|each|every) day\b/g, "$1 per day"],
	// The number
	// "the ability modifier of the score increased by this feat"
	[/\bthe (?:ability )?modifier of the (?:ability score|ability|score) (?:increased by|(?:that )?you increased with) this feat\b/g, "your raised modifier"],
	[/\bpb\b|\bproficiency modifier\b/g, "proficiency bonus"],
	[/\b(strength|dexterity|constitution|intelligence|wisdom|charisma) bonus\b/g, "$1 modifier"],
	// "half of your proficiency (round up, minimum of 1)". A half is always rounded down, so only "rounded up" stays.
	[/\b(?:your )?half (?:of )?your\b/g, "half your"],
	[/\b(half your proficiency)(?=[.,;]| \(| rounded\b)/g, "$1 bonus"],
	[new RegExp(`(${HALF}),? \\(round(?:ed)? (up|down), `, "g"), "$1 (rounded $2) ("],
	[/,? \((?:to )?(?:a |with a )?min(?:imum|\.)?(?: of)? (?:1|one|once)(?: (?:time|use))?\)/g, " (minimum of one)"],
	[/,? (?:to |with )?(?:a )?minimum(?: of)? (?:1|one|once)(?: (?:time|use))?(?=[.,;]|$| and\b)/g, " (minimum of one)"],
	[/(?<=\b(?:strength|dexterity|constitution|intelligence|wisdom|charisma)) ability(?= modifier\b)/g, ""],
	[new RegExp(`(${HALF})( \\(minimum of one\\))?,? (?:\\(round(?:ed)? up\\)|rounded up\\b)`, "g"), "$1 (rounded up)$2"],
	[new RegExp(`(${HALF}(?: \\(minimum of one\\))?),? (?:\\(round(?:ed)? down\\)|rounded down\\b)`, "g"), "$1"],
	[/(?<!\b(?:your|half|twice) )\bproficiency bonus times\b/g, "a number of times equal to your proficiency bonus"],
	[/(?<!\b(?:a|the|total) )\bnumber of times equal\b/g, "a number of times equal"],
	[/\ban amount of (?=times\b|uses\b)/g, "a number of "],
	[/\bas many times as\b/g, "a number of times equal to"],
	[/\b(?:up to )(?=(?:a number of|two|three|four|five|six|\d+) times\b)/g, ""],
	// "A number of times per day equal to your proficiency bonus, you may ask the game master"
	[/^(a number of times (?:per|each) (?:day|(?:short or )?long rest|short rest) equal to your [a-z ]{3,40}), you can [^.]{2,200}(?=\.?$)/g, "you can do so $1"],
	// "a number of times per day equal to your charisma modifier, and you regain all expended uses when you finish a long rest"
	[/(?<=\b(?:times|once|twice)) per day(?=[^.]*\bregain[^.]* uses\b[^.]* rest\b)/g, ""],
	[/\b1 time\b|\bone time\b/g, "once"],
	[/\b(?:2|two) times\b/g, "twice"],
	[new RegExp(`^(${THIS}) can be used\\b`), "you can use $1"],
	[/\(minimum of (?:one|1) (?:point|die|charge)s?\)/g, "(minimum of one)"],
	// What comes back
	[/\b(any|all) expended use\b/g, "$1 expended uses"],
	[/\b(?:recover|regain)(s|ing)? (?:(?:all|any|the|both) )?(?:of )?(?:your |its )?(?:(?:expended|spent|used) )?uses\b(?: of it\b)?/g, "regain$1 all expended uses"],
	[new RegExp(`(\\bregain(?:ing)? [^.;]{3,60}?),? ${WHEN_REST}`, "g"), "$1 when you finish a $2"],
	[/\bregain (?:the|your) use of (this [a-z]+) again\b/g, "regain the use of $1"],
	[/\bregain your use of (?=this\b)/g, "regain the use of "],
	[/\bregain this ability (?:when you finish|after finishing) (?=a\b)/g, "regain the ability to do so when you finish "],
	[/,? then (?=regain|you must finish)/g, ", and "],
	[/\band can't (?=use this [a-z]+ again\b)/g, "and you can't "],
	[/\bnumber of times up to (?=(?:one|\d|your|twice|half)\b)/g, "number of times equal to "],
	// "you can gain inspiration a number of times, instead of once, before you must finish a long rest"
	[/, instead of once,(?= (?:before|per)\b)/g, ""],
	[/\b(?<=times equal to your [a-z ]{5,40}) before you must (?=finish a\b)/g, " per "],
	[/\byou can regain the use of your reaction in this way (?=a number of times\b)/g, "you can do so "],
	// "You can detonate a total number of Cubes, all at once or one by one, equal to your modifier, and you regain all expended uses"
	[/\byou can [a-z]+ a total number of [^.]{3,90}?[ —](?=equal to\b[^.]*\bregain[^.]* uses\b)/g, "you can do so a number of times "],
	[/\b(all expended uses) of doing so\b/g, "$1"],
	[/, after which this ability always [^.]{3,60}(?=\.)/g, ""],
	[/^after casting one of these spells using this, /, "once you use it, "],
	[/\bonce you use this (?:feat|feature) to cast the spell, (?=you can't use it again\b)/g, "once you use it, "],
	// "you can't gain it in this way again until", and a word is missing in "you can't use the again until"
	[/\bcan't (?:gain (?:it|this benefit)(?: in this way)?|use the) again\b/g, "can't do so again"],
	// "you can't do this again", "you can't use it until", "you can't use this feature in this way again"
	[/\bcan't (?:do (?:it|this|that)|use (?:this|that)) (?=again\b|until\b)/g, "can't do so "],
	[new RegExp(`\\b(can't (?:do so|use (?:it|${THIS}))) (?:in )?this way again\\b`, "g"), "$1 again"],
	[new RegExp(`\\b(can't (?:do so|use (?:it|${THIS}))) until\\b`, "g"), "$1 again until"],
	[/\bagain again\b/g, "again"],
	[/\b(can't [a-z ]{2,40} again),? until\b/g, "$1 until"],
	// "you can't do so again before you finish a short rest", "once used, can't use again until"
	[/\b(can't [a-z ]{2,40} again) before (?=you finish\b)/g, "$1 until "],
	[/, can't use again until\b/g, ", you can't use it again until"],
	// "before doing so again", "to use it again"
	[new RegExp(`${BEFORE_YOU}(?:do(?:ing)? (?:so|this|it)|us(?:e|ing) (?:it|this)),? again\\b`, "g"), "$1 before you can do so again"],
	[new RegExp(`${BEFORE_YOU}us(?:e|ing) (${THIS}) again\\b`, "g"), "$1 before you can use $2 again"],
	// "Once before you finish a long rest, you can replace a roll"
	[/^once before you finish (a (?:short|long) rest|a short or long rest), (?=you can\b)/, "once per $1, "],
	[/^once per a (?=(?:short|long))/, "once per "],
	// "Once you have used this feature you can't": the books have a comma and no "have"
	[/^(once|after|when) you(?:'ve| have) used\b/g, "$1 you use"],
	[/^after using\b/g, "after you use"],
	[new RegExp(`^(?:once|after|when) (?:it is |${THIS} is |${THIS} has been )?used(?: once)?,`), "once you use it,"],
	[new RegExp(`(^|, |\\band )(?:it|${THIS}) (?:must be (?:recharged|reset) and )?(?:${THIS} )?can't be used again(?= until\\b)`), "$1you can't use it again"],
	[/^((?:once|after|when) you [^,.;]{2,80}?) (?=you (?:can't|must)\b)/, "$1, "],
];

/** The sentence in the usual words. Its other parts stay as they are, in lower case. */
export const usualUses = sentence => WORDS.reduce((text, [other, usual]) => text.replace(other, usual), sentence);

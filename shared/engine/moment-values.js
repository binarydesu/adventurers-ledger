// The defenses, senses and speeds that a text gives only for a moment or under a condition: "While you manifest your other
// form, you are immune to the charmed condition". The sheet cannot know when that is, so it shows the value with the words
// of the rule that say when it counts. Values that always count, or that a switch turns on, belong to fixed-values.js and
// text-states.js.
import {MAX_DEPTH, NOT_ABOUT_FEATURE, sentences} from "./feature-text.js";
import {ABILITY} from "./ability-words.js";
import {NEXT, WHEN, inWords} from "./roll-hints.js";
import {TYPES} from "./damage-words.js";
import {lc} from "../util.js";

/** The words that stand for somebody else. */
const OTHERS = "(?:target|creature|ally|enemy|object|servant|homunculus|companion|beast|steed|mount|spirit|drake|familiar)";
const SENSE = "(?:darkvision|blindsight|tremorsense|truesight)";
const CONDITION = "(?:blinded|charmed|deafened|diseased|exhausted|frightened|grappled|incapacitated|knocked prone|paralyzed|petrified|poisoned|prone"
	+ "|restrained|stunned)";
const MODE = "(?:fly|flying|climb|climbing|swim|swimming|burrow|burrowing)";
/** Not "creatures that are friendly to you have", and not "if you have advantage on the roll". */
const YOU = "(?<!\\b(?:if|when|whenever|unless|once|to|of"
	+ "|from|than|with|by|for|behind|near|around|against|like|see) )\\byou (?:also |now |both |each |then |instead |can )*";
const ADD = "(?<!\\b(?:don't|can't|not) )add";
/** "to your weapon damage rolls", and not "to your AC against that attack" */
const TO = "to ?(?:(?!(?:against|to|when|if)\\b)[a-z']+ ){0,6}?";
const HAVE = `${YOU}(?:have|gain|get)\\b`;
/** More values can stand in front of this one: "you have advantage on saving throws, a fly speed of 30 feet, and resistance to fire damage". */
const WITH_MORE = `${HAVE}(?:(?!\\b(?:the|that|each|any) (?:target|creature)|;)[^.]){0,160}?`;

/** "you can take a Reaction to gain", and not "the ally can use its reaction to gain" */
const BY_ACTION = "\\b(?:an?|your) (?:bonus |magic )?(?:action|reaction) to gain";

const ABILITY_SCORES = `(?:${ABILITY})(?:(?:, | and |, and )(?:${ABILITY}))*(?: ability)? scores?`;

/** "a +4 bonus to AC, and you have advantage on saving throws" has no bonus to saving throws. */
const NO_ADVANTAGE = "(?:(?!\\badvantage\\b)[^.])";

/** [the part of the sheet, form]. The group "value" has the words of the value. What stands behind it can say when it counts. */
const FORMS = [
	["rolls", `${HAVE}(?: yourself)? (?<value>advantage\\b(?! or disadvantage).*)`],
	["rolls", `(?:${YOU}|\\bto )(?:give|grant) yourself (?<value>advantage\\b.{5,})`],
	["rolls", `\\byou (?:can )?make (?<value>(?:all|any|this|that|the|your|each|an?)\\b[^,.]{3,80} with advantage\\b.*)`],
	["rolls", "\\b(?:gives?|grants?) (?:its|the|an?) (?:wielder|wearer|bearer|owner|user) (?<value>advantage on .{5,})"],
	["rolls", "\\bit (?:can )?(?:choose to )?make (?<value>the [a-z ]{4,40} with advantage)\\b"],
	["rolls", "\\bconferring (?<value>advantage on .{5,})"],
	["rolls", `\\bgranting you (?:${SENSE} [^.,]{3,40}? and )?(?<value>advantage on .{5,})`],
	["rolls", "^(?<value>(?:ranged |melee )?(?:weapon )?attack rolls made with this (?:magic )?(?:ammunition|weapon|[a-z]+) have advantage against .{5,})"],
	["resist", `${WITH_MORE} (?<value>resistance (?:to|against) .+)`],
	["resist", "\\b(?:give|grant(?:ing)?) (?:yourself|you) (?<value>resistance (?:to|against) .+)"],
	["immune", "\\b(?:give|grant(?:ing)?) (?:yourself|you) (?<value>immunity (?:to|against) .+)"],
	["resist", `${YOU}(?:have|gain) (?<value>resistance to one of the following damage types of your choice: .+)`],
	// "Once per round, a creature with this boon can roll a d6, adding the result to a skill check, saving throw, or attack roll"
	["rolls", "\\bcan (?<value>roll an? d\\d+,? (?:and add|adding) the result to (?:an? |any |one )?(?:skill|ability|attack|saving|d20)\\b.{3,80})"],
	["rolls", "\\b(?<value>your (?:weapon )?attacks are made with (?:dis)?advantage)\\b"],
	["rolls", "\\byou can (?<value>reroll one of the (?:dice|d20s)\\b.*)"],
	["rolls", `${BY_ACTION} (?<value>advantage\\b.{5,})`],
	["resist", `${BY_ACTION} (?<value>resistance to .+)`],
	["immune", `${BY_ACTION} (?<value>immunity (?:to|against) .+)`],
	["ac", `${BY_ACTION} (?<value>an? \\+\\d+ bonus to (?:your )?(?:ac|armor class)\\b.*)`],
	["resist", `${YOU}(?:are|become) (?<value>resistant to .+)`],
	["immune", `${WITH_MORE} (?<value>immunity to .+)`],
	["immune", `\\b(?:you|and)(?:'re)? (?:also |now |both )*(?:are |become )?(?<value>immune to .+)`],
	["immune", `\\byou (?<value>can't be (?:magically )?(?:${CONDITION}|put to sleep)\\b.*)`],
	["sense", `${WITH_MORE} (?<value>${SENSE} (?:with a (?:range|radius) of|out to(?: a range of)?|within|of|to) ?\\d+ (?:feet|ft)\\b.*`
		+ `|${SENSE} \\d+ (?:feet|ft)\\b.*`
		+ `|${SENSE} \\(\\d+ (?:feet|ft)\\.?\\).*`
		+ `|${SENSE} within the range of .+)`],
	["sense", `${YOU}(?:have|gain) (?<value>truesight)$`],
	["sense", `\\bgranting you (?<value>${SENSE} with a range of \\d+ (?:feet|foot))\\b`],
	["sense", `\\b(?<value>(?:the )?(?:range|radius) of your ${SENSE} (?:increases|is increased|becomes) .+)`],
	["sense", `\\b(?<value>your ${SENSE}(?:'s)?(?: range)? (?:increases|is increased|becomes) .+)`],
	["speed", `${WITH_MORE} (?<value>(?:an? )?${MODE} speed (?:of|equal to|up to) .+)`],
	["speed", "(?<!\\b(?:while|if|when|unless) )\\b(?<value>your (?:walking |base |fly(?:ing)? |climb(?:ing)? |swim(?:ming)? )?speed "
		+ "(?:is|becomes|equals|increases by|is increased by) (?:now )?(?:\\d+|a number of feet equal to ).*)"],
	["speed", `(?:${BY_ACTION}|\\b(?:charges?|action)(?: to)?,? (?:and |to )?gain(?:ing)?) (?<value>an? ${MODE} speed (?:of|equal to) .+)`],
	["speed", "\\b(?<value>your (?:walking )?(?:speed|movement) (?:is (?:reduced|decreased)|decreases) by \\d+(?: feet)?(?: for every .{3,60})?)"],
	["speed", "\\b(?<value>all nonmagical speeds you possess are reduced to \\d+ feet)"],
	["speed", "\\b(?<value>your only method of movement is an? [^.,]{4,60})"],
	["speed", "\\b(?<value>doubles? your (?:walking )?speed)\\b"],
	["speed", "\\byou can (?<value>(?:fly|swim|climb|burrow) twice as fast as your [a-z]+ speed\\b.*)"],
	["critical", "(?:^|, (?:and )?)(?<value>(?:your|any|all|attack rolls|weapon attacks|attacks|you)\\b(?:(?!, )[^.])*"
		+ "\\bscores? a critical hit on a roll of \\d+.*)"],
	["ac", "\\b(?<value>your (?:base )?(?:ac|armor class) (?:is|becomes|equals)(?: equal to)? .+)"],
	["ac", `${HAVE} (?<value>(?:an? )?\\+\\d+ (?:bonus )?to (?:your )?(?:ac|armor class)\\b.*)`],
	["ac", `(?:${HAVE}|\\bto gain) (?<value>a bonus to (?:your )?(?:ac|armor class)\\b.* equal to the number .+)`],
	["ac", "\\b(?<value>(?:lowers|reduces) your (?:ac|armor class) by \\d+.*)"],
	["ac", "\\b(?<value>your (?:ac|armor class) increases by \\d+.*)"],
	["ac", "\\b(?<value>(?:this|the|your) (?:shield|armor) (?:increases|raises) your (?:ac|armor class) by \\d+.*)"],
	["ac", "(?<!\\b(?:if|when|whenever|while|as) )\\byou (?:benefit from|have|gain) (?<value>(?:a )?(?:perpetual )?(?:half|three-quarters) cover\\b.*)"],
	["ac", "\\b(?:gives?|grants?|giving|granting|providing) you (?:with )?(?<value>(?:half|three-quarters) cover\\b.*)"],
	["speed", `\\b(?<value>your ${MODE} speed (?:increases|is increased) by \\d+.*)`],
	["damage", "\\b(?:deals?|takes?|dealing|adds?|causes?) (?<value>(?:an? )?(?:bonus|extra|additional) "
		+ "(?:(?:[^.,]{1,40} )?damage\\b(?! rolls?\\b)|\\d*d\\d+ of (?:that|the same) type\\b).*)"],
	["damage", `\\b(?<value>(?:an? )?(?:\\+\\d+ )?bonus to (?:[a-z]+ ){0,4}?(?:attack (?:rolls )?and )?damage rolls?\\b.*)`],
	["damage", `\\b(?<value>${ADD} (?:your |the |its |an? )?[^.,]{2,70} ${TO}damage\\b.*)`],
	// "You can deal double your Rage Damage bonus to a target", "taking twice your Vessel Damage on a failed save"
	["damage", "\\b(?:deals?|dealing|takes?|taking) (?<value>(?:double|triple|twice) your [a-z ]{3,30}? damage\\b(?: bonus)?.*)"],
	["damage", "\\b(?<value>roll another die of the same type and add its result to the damage\\b.*)"],
	["damage", "\\bto (?<value>deal d\\d+s of [a-z]+ damage instead of d\\d+s\\b.*)"],
	["hp", "\\bto regain hit points?\\b.{0,60}?, you can (?<value>roll one extra die and discard the lowest die)"],
	["save", "\\b(?<value>\\+\\d+ bonus to (?:your )?(?:ac|armor class) and [a-z]+ saving throws\\b.*)"],
	["save", `\\b(?<value>${ADD} (?:your |the |an? )?[^.,]{2,70} ${TO}(?:saving throws?|saves?)\\b.*)`],
	["save", `${HAVE} (?<value>an? (?:\\+\\d+ )?bonus to ${NO_ADVANTAGE}{0,60}\\bsaving throws?\\b(?! dcs?\\b).*)`],
	// "You can spend one of your Hit Dice, rolling it and adding the number rolled to the result of the save."
	["save", "\\byou can (?<value>(?:spend|expend) one of your hit (?:point )?dice, rolling it and adding the number rolled to the (?:result of the )?save)"],
	["check", `\\byou (?:can|may) (?:choose to )?(?<value>use (?:your )?(?:${ABILITY})(?: or (?:${ABILITY}))? `
		+ `to make (?:${ABILITY}) (?:ability )?checks\\b.*)`],
	["check", `\\b(?<value>${ADD} (?:your |the |an? )?[^.,]{3,70} ${TO}(?:\\([a-z ]+\\) )?checks?\\b.*)`],
	["check", `(?:${HAVE}|${YOU}give yourself) (?<value>an? (?:\\+\\d+ )?bonus to ${NO_ADVANTAGE}{0,60}\\bchecks?\\b.*)`],
	["attack", `\\b(?<value>${ADD} (?:your |the |an? )?[^.,]{2,70} ${TO}attack(?: rolls?)?\\b(?!'s).*)`],
	["attack", "\\byou (?:can |may |must )?(?<value>use (?:your|its|the) [^.]{3,40}\\bmodifier\\b,? (?:instead of|in place of|rather than) .*)"],
	["attack", "\\bmake an? (?<value>(?:ranged|melee) attack using your [a-z]+ modifier (?:\\+|plus) your proficiency bonus)"],
	["attack", "^(?<value>apply your proficiency bonus and .{3,40} to the attack roll)$"],
	["attack", "^(?<value>your proficiency bonus applies to the attack roll)$"],
	["attack", "\\byou can choose to (?<value>use your [a-z]+ modifier for the attack (?:roll )?and damage rolls?\\b.*)"],
	["proficiency", `${HAVE} (?<value>(?:proficiency|expertise) (?:in|with) .+)`],
	["proficiency", "\\b(?<value>your proficiency bonus is doubled(?:$| (?:for|on|if|with)\\b.+))"],
	["proficiency", `\\b(?:and|damage,) (?<value>proficiency (?:in|with) .+)`],
	["proficiency", "\\byou (?:also |can )?(?:know|learn|speak) (?<value>all languages\\b.*)"],
	["initiative", `${HAVE} (?<value>an? (?:\\+\\d+|\\d*d\\d+) bonus to (?:your )?initiative\\b.*)`],
	["initiative", "\\b(?<value>add \\d*d\\d+ to your initiative rolls?)"],
	["initiative", "\\bwhen you roll initiative, .{0,60}?\\b(?<value>(?:add|subtract) (?:or subtract )?your [a-z ]{3,40} (?:from|to) the (?:total )?roll)"],
	["initiative", "^you (?<value>double your bonus to initiative)$"],
	["hp", "\\b(?<value>your hit points? maximum and current hit points (?:each )?increases? by .+)"],
	["hp", "\\b(?<value>your hit points? maximum (?:also )?(?:increases|is increased) by .+)"],
	["score", `\\b(?<value>your ${ABILITY_SCORES} (?:both |each )?(?:increases?|(?:is|are) (?:increased|reduced)) by \\d+.*)`],
	["reach", "\\b(?<value>your reach (?:(?:for|with) [a-z ]{3,40} )?(?:also )?(?:increases|is increased) by .+)"],
].map(([target, form]) => [target, new RegExp(form, "i")]);

/** "advantage on your next attack roll" says itself when it counts. */
const SAYS_WHEN = new RegExp("^advantage (?:when|whenever|while)\\b|^all ability checks for [a-z]+ing\\b|\\([a-z ]+\\) and [a-z]+ \\(|"
	+ "\\b(?:next|first|this|that|these|those|new)\\b|\\bto hit a target\\b|\\badvantage on .{4,} (?:against|to|made|vs|when|while|if"
	+ "|whenever|related|involving|connected|relating|from|of|using|with|until|before|during|as)\\b", "i");
/** Without words of a condition, only such a value is a note. */
const SAYS_ITSELF = {
	rolls: SAYS_WHEN, critical: /\b(?:against|with|during)\b/i, immune: /\b(?:any|that would|effects of|[a-z]+-blindness)\b/i,
	speed: /\bscore\b/i, proficiency: /^all languages\b|^expertise in .+ checks when\b/i,
	save: /\b(?:death|against)\b/i, damage: /\b(?:with|using)\b/i, attack: /\binstead of\b|\bproficiency bonus\b/i,
	sense: /^truesight$| with a range of 1 foot$/i, initiative: /^double\b/i, resist: /\bdealt by\b|\bone of the following\b/i,
	check: /\bbonus to [a-z]+ checks\b/i,
};
/** "Your flying speed increases by 10 feet" gives nothing to a character without one. */
const IF_HAS_IT = new RegExp(`^your ${MODE} speed (?:increases|is increased) by`, "i");
/** What the words of a value need, so that they name one. */
const NAMES_VALUE = {
	resist: new RegExp(`\\b(?:${TYPES}|all|that|those|the|nonmagical|damage|one|two)\\b`, "i"),
	immune: new RegExp(`\\b(?:${TYPES}|${CONDITION}|disease|damage|conditions?|effects?|spells?|sleep|[a-z]+-blindness)\\b`, "i"),
};
/** Somebody else has the value. */
const OF_OTHERS = new RegExp(`\\b(?:the|that|this|each|one|another|chosen|an?) (?:willing |affected |chosen |triggering )?${OTHERS}`
	+ "(?:(?!\\byou\\b)[^,.]){0,60} (?:has|have|gains?|is|are|becomes?)\\b"
	+ "|\\b(?:allies|creatures|targets|they)(?:(?!\\byou\\b)[^,.]){0,60} (?:have|gain|are|become)\\b"
	+ "|\\bignores?\\b|\\bto gain this benefit\\b|\\byou can't benefit\\b", "i");

const WHO = "it deals\\b|you(?:r|'re)?\\b|attack rolls\\b|any\\b|attacks\\b|this\\b|weapon attacks\\b|(?:choose|spend|expend|deal|add|roll|that|the|an?)\\b";
/** A dose or a paint names its user as a creature: "An undead creature subjected to a dose of the ichor is immune to". */
const USER = new RegExp("^an? ((?:[a-z]+ )?creature) (subjected to a dose of [^,.]{3,40}?) (can't be|is|gains|has)\\b"
	+ "|^the (painted) creature (can't be|is|gains|has)\\b", "i");
const YOUR_FORM = {__proto__: null, is: "are", gains: "gain", has: "have", "can't be": "can't be"};
const asUser = line => line.replace(USER, (_, creature, dose, verb, painted, verb2) => {
	const state = painted ? "while you are painted" : `when you are a ${creature} ${dose}`
		.replace("when you are a creature ", "when you are ").replace("a undead", "an undead");
	return `${state}, you ${YOUR_FORM[lc(verb || verb2)]}`;
});

/** "You and your allies have Half Cover while in your Aura of Protection": the character has it too. */
const WITH_ALLIES = /\byou and (?:your |any |each |all )?(?:chosen |friendly |willing )?(?:allies|ally|companions?|creatures?)(?: of your choice)?(?: (?:within|in) (?:(?!\b(?:while|when|if|can|can't)\b)[^,.]){3,50}?)? (have|has|gain|gains|are|is)\b/gi;
const YOUR_FORMS = {__proto__: null, have: "have", has: "have", gain: "gain", gains: "gain", are: "are", is: "are"};
const withoutAllies = line => line.replace(WITH_ALLIES, (_, verb) => `you ${YOUR_FORMS[lc(verb)]}`);

/** What an item says about anybody who uses it: [form, the same words about the character]. */
const ABOUT_USER = [
	[/\bany creature within that light whose alignment matches (that of [^.]{3,40}?) makes ([^.]{5,80}) with advantage\b/i,
		"while you are within that light and your alignment matches $1, you have advantage on $2"],
	[/\bout to a range of (\d+ (?:feet|foot)), granting you ([a-z]+) within that range\b/i, "granting you $2 with a range of $1"],
	[/\byou and (?:any |your |all )?allies (?:that|who) can see you (?=have\b)/i, "you "],
	// "Druids wielding this weapon can use their Wisdom modifier instead of Strength"
	[/^([a-z]{4,12})s wielding this weapon can use their (?=[a-z]+ modifier\b)/i, "while you are a $1, you can use your "],
	[/^(?:the|a) target adds (\d*d\d+) to its initiative rolls?\b/i, "you add $1 to your initiative rolls"],
	[/^to its intended wearer, the (?:armor|item) grants (?=(?:dis)?advantage\b)/i, "while you are its intended wearer, you have "],
];
const aboutUser = line => ABOUT_USER.reduce((text, [form, words]) => text.replace(form, words), line);

export const plain = text => asUser(aboutUser(withoutAllies(text)).replace(/[’‘]/g, "'")
	.replace(/\b(resistance|immunity) against\b/gi, "$1 to").replace(/\bcannot\b/g, "can't").replace(/[.!]+$/, ""));
const CLAUSE = new RegExp("^(?:(?:in addition|additionally|also|finally|moreover|furthermore),? |[^.]{3,120},? and (?=when\\b))?"
	+ "((?:as an? (?=(?:magic |bonus )?(?:action|reaction)\\b)|if|the next time|when|whenever|while|once|for|during|until|as long as"
	+ "|so long as|on a|immediately after|after|against|within|at the (?:start|end) of|on your)\\b[^.]{4,200}?)"
	+ `(?:, (?=${WHO}|$)| ?$| (?=you (?:have|gain|also have|also gain|are immune|can't be)\\b))`, "i");
/** A sentence behind the value that limits it: "You lose this bonus if you are incapacitated". */
const LIMITS = /^(?:you lose (?:this|these) [^.]{3,160}|this (?:benefit|bonus|speed|resistance|immunity) [^.]*\b(?:only|lasts?|ends?|until|while|if|unless)\b[^.]*)$/i;
/** "As a bonus action, you take on another form." The next sentences say what the form gives. */
const ACTS = /^(?:as an?|you can (?:take|use) (?:an?|your)) (?:magic |bonus )?(?:action|reaction)\b[^.]{3,200}$/i;
/** This opens the benefits after it: "While you are in the form, you gain the following benefits:" */
const OPENS = /\bfollowing (?:benefits?|effects?|features?|traits?|abilities|properties)\b|\byour choice of the\b|:$/i;
const SAYS_NOTHING = /^if (?:your|the) attunement\b.*\bends$|^(?:when|once|if) you (?:do(?: so| this)?$|use this (?:feature|trait)$|(?:choose|reach|gain|take this |select|learn|adopt|finish|join)\b)/i;
/** "You gain one of the following benefits of your choice:" */
const CHOOSES = new RegExp("\\b(?:choos(?:e|ing)|select(?:ing)?|gain|have) (?:your choice of )?(?:one|an? [a-z ]{3,40}) (?:of (?:the|these) |of your choice )?"
	+ "(?:following|from the (?:list|options))\\b|\\bchoosing from the (?:list|options) below\\b|\\bone of (?:the following|these) [a-z]+ of your choice\\b"
	+ "|\\bof your choice from the options below\\b", "i");
/** In a sentence before the value, only a state or an act of the character counts for it. */
const STATE = /^(?:while|during|for|until|as long as|so long as)\b|^once per turn,? when(?:ever)? you\b|^(?:immediately )?(?:when|whenever|if|once|after) you(?:r|'re)?\b/i;
const GAINS_LIST = /,? (?:and )?(?:you |to )?(?:gain|have) the following [a-z]+\b/i;
const SAYS_MORE = /^(?:in addition|additionally|also|finally|moreover|furthermore)\b/i;
/** The words behind a value that say when it counts. */
const TIME = /^(?:against|made|when|while|if|unless|caused|from|until|before|during|for|as long as|within|dealt|on|in)\b/i;

/** Behind such words, the sentence gives something else. */
const OTHER_VALUE = new RegExp(",? (?:and|or|but) (?:advantage|disadvantage|resistance|immunity|immune|an? (?!condition)|as an?|can|has|have|gain|cause"
	+ "|your|you)\\b.*$"
	+ "|, (?:an?|you|your|attack rolls|advantage|immunity|resistance|immune|have|gain|which|so)\\b.*$", "i");

/** "You gain the following benefits while you are in that form:" */
const BEHIND_LIST = /\bfollowing [a-z]+(?: [a-z]+)?(?: of your choice)? ((?:while|when|during|until|for|as long as)\b[^.:]{3,100}):?$/i;

function clauseIn (line) {
	const [, clause] = CLAUSE.exec(line) || BEHIND_LIST.exec(line) || [];
	return clause && !SAYS_NOTHING.test(clause) ? inWords(clause) : null;
}

/** "You can use an action to speak its command word": the next sentence has what this gives. */
const CAN_ACT = /^(?:while [^,]{3,80}, )?you can (use|take) (?=(?:an?|your) )/i;

/** "Once on each of your turns, you can cause the swarm to assist you, immediately after you hit a creature with an attack" */
const EACH_TURN = /^(once (?:per turn|on each of your turns)),[^.]{3,140}?,? ((?:immediately )?(?:after|when) you [^.:,]{3,100})/i;

/** When the sentences around a value let it count: the nearest clause, or the action that starts it. */
function timeOf (before) {
	for (const line of before.map(plain)) {
		const clause = clauseIn(line);
		if (clause && STATE.test(clause)) return clause;
		const [, often, act] = EACH_TURN.exec(line) || [];
		if (act) return inWords(`${often} ${act}`);
		if (CHOOSES.test(line)) return "if you choose it";
		if (ACTS.test(line)) {
			return inWords(line.replace(/[.:]$/, "").replace(GAINS_LIST, "").replace(CAN_ACT, "when you $1 "));
		}
	}
	return null;
}

/** The words of the value, and the ones behind it that say when it counts. */
const wordsOf = (words, target) => words.replace(NEXT, "").replace(target === "proficiency" ? /(?!)/ : OTHER_VALUE, "").replace(/,?(?: and)?$/, "");
/** These values keep all their words. */
const ONE_PIECE = new Set(["rolls"]);
const OTHER_DEALS = new RegExp(`\\b${OTHERS}s? (?:deals?|gains?|adds?|causes?)\\b`, "i");
/** "Whenever the eidolon makes two attacks, its claws deal": the damage of somebody else. Or the condition is only a piece of the sentence. */
const OTHER_ACTS = new RegExp("\\b(?:when|whenever|if) (?:it|the (?!target|next|damage|attack|spell|creature)[a-z]+) (?:first )?(?:hits?|makes?)\\b"
	+ "|\\b(?:it|and|latch[^,.]*|which) deals?$|\\binstead gain$", "i");
/** "add the number rolled to one saving throw it makes", "add its modifier to the damage it deals": the roll of somebody else. */
const OTHER_ROLLS = new RegExp("\\b(?:it|they|sidekick|creature|ally) (?:just |next )?(?:makes?|made|deals?|hits?|has just made)\\b|^add its\\b"
	+ "|\\b(?:after|when|whenever) the (?:creature|sidekick|ally) (?:hits|rolls|makes|misses|uses|casts)\\b", "i");
/** "proficiency in it", "expertise in the chosen skill": without the text, nobody knows what it is. "reduce the damage" is no extra damage. */
const SAYS_NO_MORE = {
	proficiency: new RegExp("\\b(?:in|with) (?:it|them|(?:that|the|those|these)(?: chosen)? (?:skills?|tools?|weapons?))\\b(?! of\\b)"
		+ "(?:$|.*\\b(?:if|with it$))|\\b(?:the chosen|either of those|either of the)\\b", "i"),
	damage: /\breduce the damage\b|, (?:one|a) creature\b/i,
	// "add your modifier to the damage of that attack" is a value of the damage.
	attack: /^add (?!.*\battack (?:rolls?|and)\b).*\bdamage\b/i,
	sense: /\([a-z]\)/,
};
const ROLLS = new Set(["check", "save", "attack", "damage"]);
/** "If the target is cold, it takes an extra 1d4 damage" */
const TAKES = /, (?:it|they|the (?:target|creature)) takes?$/i;
/** "proficiency in the Stealth skill" belongs together. */
const NOT_A_TIME = {proficiency: /^(?:in|with|on|using)\b/i};
/** "a +3 bonus to attack rolls and damage rolls" */
const WITH_ATTACK = /\bbonus to (?:[a-z]+ ){0,4}?attack (?:rolls )?and damage\b/i;
/** "The creature takes an extra 1d6 damage" and "a creature within 5 feet": the sentence names the target. */
const MAY_NAME_OTHERS = new Set(["rolls", "damage"]);

function partsOf (words, target) {
	// "a critical hit on a roll of 19 or 20" and "truesight within 60 feet" belong together.
	const roll = / on a roll of \d+(?:(?:-|–| or | to | through )\d+)?(?: on the d20)?|^[a-z]+ within \d+ feet|^your reach .*? by \d+ feet/i.exec(words);
	const text = wordsOf(words, target);
	const isTime = words => TIME.test(words) && !NOT_A_TIME[target]?.test(words);
	const from = roll ? roll.index + roll[0].length : 0;
	const end = [...text.matchAll(WHEN)].map(({index}) => index).filter(index => index >= from)
		.find(index => isTime(text.slice(index).replace(/^,? /, "")));
	if (end === undefined) return [text, ""];
	// "proficiency in the Stealth skill, and while you are in dim light, you can hide": the second part is about something else.
	const isOther = / and$/.test(text.slice(0, end));
	return [text.slice(0, end).replace(/,? and$/, ""), isOther ? "" : text.slice(end).replace(/^,? /, "")];
}

/** When a value counts, by the words in front of it in its sentence and by the sentences before it. */
export const timeIn = (start, before, behind) => clauseIn(start) || (SAYS_MORE.test(start) && behind ? null : timeOf(before));

/**
 * The notes of one sentence. `option` is the name of the picked option, for a value that has no other condition. `before` are
 * the sentences before it, the nearest first, and `next` is the one behind it.
 */
function notesOf (written, before, next, option) {
	const line = plain(written);
	const limit = LIMITS.test(plain(next)) ? inWords(plain(next)) : null;
	const notes = [];
	for (const [target, form] of FORMS) {
		const match = form.exec(line);
		if (!match || notes.some(({targets}) => targets[0] === target)) continue;
		const [value, behind] = ONE_PIECE.has(target) ? [wordsOf(match.groups.value, target), ""] : partsOf(match.groups.value, target);
		if (target === "damage" && OTHER_DEALS.test(line)) continue;
		if ((!MAY_NAME_OTHERS.has(target) && OF_OTHERS.test(line)) || (NAMES_VALUE[target] && !NAMES_VALUE[target].test(value))) continue;
		const start = line.slice(0, match.index + match[0].length - match.groups.value.length);
		const condition = [behind, timeIn(start, before, behind), limit].filter(Boolean).join(", ").replace(TAKES, "")
			|| (target === "speed" && IF_HAS_IT.test(value) ? "if you have this speed" : null)
			|| (SAYS_ITSELF[target]?.test(value) ? null : option);
		if (condition && OTHER_ACTS.test(condition)) continue;
		if (SAYS_NO_MORE[target]?.test(`${value} ${condition || ""}`.trim())) continue;
		if (ROLLS.has(target) && OTHER_ROLLS.test(`${value} ${condition || ""}`.trim())) continue;
		if (!condition && !SAYS_ITSELF[target]?.test(value)) continue;
		const targets = target === "damage" && WITH_ATTACK.test(value) ? ["attack", "damage"] : [target];
		notes.push({targets, kind: "gets", value: inWords(value), condition: condition || null});
	}
	return notes;
}

/** The sentences of the entries with the ones before them: [{line, before, next}]. A point of a list also has the ones before the list. */
export function linesIn (node, around = [], depth = 0) {
	if (depth > MAX_DEPTH) return [];
	const list = [];
	let before = around;
	for (const entry of [node].flat()) {
		if (typeof entry === "string") {
			sentences(entry).forEach((line, i, all) => {
				list.push({line, before, next: all[i + 1] || ""});
				before = [line, ...before].slice(0, 3);
			});
			continue;
		}
		if (!entry || NOT_ABOUT_FEATURE.includes(entry.type)) continue;
		const inner = entry.entries ?? entry.items ?? entry.entry;
		// The points of a list do not depend on each other. Only a sentence that opens the list counts for them.
		const opens = entry.type === "list" || OPENS.test(before[0] || "") ? before : [];
		const points = entry.type === "list" && Array.isArray(inner) ? inner : [];
		if (entry.type === "list") for (const item of points) list.push(...linesIn(item?.entries ?? item?.entry ?? item, opens, depth + 1));
		else if (inner) list.push(...linesIn(inner, opens, depth + 1));
	}
	return list;
}

const notesIn = (entries, option = null) => {
	const notes = linesIn(entries).flatMap(({line, before, next}) => notesOf(line, before, next, option));
	return [...new Map(notes.map(note => [lc(`${note.targets} ${note.value} ${note.condition}`), note])).values()];
};
/** The same for the option that the player picked for a state, also with the values that always count in it. */
export const valuesOfOption = (entries, option) => (Array.isArray(entries) ? notesIn(entries, option) : []);

const known = new WeakMap();
/** The values of a text for a moment, as notes of the sheet: [{targets, kind: "gets", value, condition}]. */
export function momentValuesIn (entries) {
	if (!Array.isArray(entries)) return [];
	if (!known.has(entries)) known.set(entries, notesIn(entries));
	return known.get(entries);
}

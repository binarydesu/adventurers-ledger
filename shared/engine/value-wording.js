// The usual words for a sentence with a value. The books have few forms for it, and homebrew has many: "Your speed is
// increased by 10 ft." is "Your speed increases by 10 feet". The readers of values know only the forms of the books. A
// change here never drops a word that limits the value, such as "while" or "against".

import {ABILITY} from "./ability-words.js";
import {TYPES} from "./damage-words.js";

const SENSE = "(darkvision|blindsight|tremorsense|truesight)";
const MODE = "(?:climb|swimm?|fly|burrow)(?:ing)?";
const DISTANCE = "(?:a )?(?:range|radius|distance)";

const TYPE_LIST = `(?=(?:${TYPES})\\b)`;

const NO_ARMOR = "you (?:are not|aren['’]t) wearing (?:any )?armor";
const END = "(?=$|,| equal\\b| and\\b)";

/** [other words, usual words]. Each one stands alone: no entry needs the one before it, except where it says so. */
const WORDS = [
	[/(?<=\d ?)ft\b\.?/gi, "feet"],
	[/(?<=\d)feet\b/gi, " feet"],
	[/\b(speed|maximum|class|ac|initiative|saving throws) (?:is|are) increased by\b/gi, "$1 increases by"],
	[/\byour (?:base )?(?:walking |movement )?speed increases by (?:an (?:additional|extra) )?(?=\d)/gi, "your speed increases by "],
	[/^you(?: are|['’]re) (?:also|now) /i, "you are "],
	[/^you['’]re (?=(?:immune|resistant|vulnerable)\b)/i, "you are "],
	[/\byou['’]ve gained (?=[a-z]+ out to\b|an? [a-z]+ speed\b)/i, "you gain "],
	[/^in all forms, (?=you have\b)/i, ""],
	[/^(you (?:can['’]t|cannot) be [a-z]+ or [a-z]+), and ignore penalties\b[^.]*$/i, "$1"],
	[/^to (?:adjust|adapt) to [^,.]{3,60}, (?=you gain\b)/i, ""],
	[/^your (?:walking )?speed (?:is (?:reduced|decreased)|decreases) by (?=\d)/i, "your speed increases by -"],
	[/^you may (?=add\b)/i, "you can "],
	[/^you (?:can )?add a bonus to (?=[^.]*\bequal to\b)/i, "you gain a bonus to "],
	[/ \(rounded (?:down|up)\)$/i, ""],
	[/\ban additional (?=\+\d)/gi, "a "],
	// "You have gills that allow you to breathe water, and you have webbed hands that grant you a swim speed"
	[/^you have [^,.]{3,60} that (?:allow|let) you (?:to )?breathe [a-z ]{3,30}, and (?=you\b)/i, ""],
	[/^you have [^,.]{3,60} that (?:grant|give) you (?=an? (?:\+\d|(?:swim|climb|fly|burrow)))/i, "you gain "],
	[/\byou receive (?=an? \+\d)/gi, "you gain "],
	[/ \(see [^)]{3,80}\)/gi, ""],
	// What stands behind a value and says nothing about it
	[/(?<=\bspeed\b[^.]{0,40}),? and (?:you )?can hover(?=\.?$)/i, ""],
	[/,? and (?:you )?can hold your breath\b[^.]*$/i, ""],
	[/,? and give off an? [^.,]{3,40}$/i, ""],
	[/\bresistance to falling damage\b/gi, "resistance to damage from falling"],
	// Bonuses, and the numbers in them
	[/\b(?:take|suffer|have|gain) an? [-\u2013\u2212](\d{1,2}) penalty (?:to|on) /gi, "gain a -$1 bonus to "],
	[/^you (?:gain|have) \+(\d+) (?:(?:bonus )?to )?(?=(?:your |all |the )?[a-z ]*\b(?:ac|armor class|initiative|saving throws|checks)\b)/i, "you gain a +$1 bonus to "],
	[/^you (gain|have) a \+(\d+) bonus to (?:your )?speed$/i, "your speed increases by $2 feet"],
	[/^\+(\d+) bonus to /i, "you gain a +$1 bonus to "],
	[/^your (ac|armor class|initiative|saving throws) increases? by (\d+)(?=$|,? and\b)/i, "you gain a +$2 bonus to your $1"],
	[/^(you (?:can )?add your [a-z]+ modifier) as a bonus (?:on|to) /i, "$1 to "],
	[/\bbonus on (?=(?:your |all |any )?(?:initiative|[a-z]+ saving throws|saving throws|[a-z]+ checks)\b)/gi, "bonus to "],
	[new RegExp(`\\b(?:any |all |your )?initiative (?:rolls?|checks?)${END}`, "gi"), "initiative"],
	[new RegExp(`\\byour (${ABILITY}) bonus\\b`, "gi"), "your $1 modifier"],
	[/\bproficiency modifier\b/gi, "proficiency bonus"],
	[/ \((?:(?:to )?a )?minimum (?:bonus )?(?:of )?\+?1\)/gi, " (minimum of +1)"],
	[/(?<=\binitiative),? and (?:you )?(?:can['’]t|cannot) be surprised$/i, ""],
	// The armor class without armor
	[/(?<=\barmor, )the [a-z]+ (?:grants|gives) you an armor class of (?=\d)/i, "your armor class is "],
	[/^(?:so|as) long as (?=you\b[^,]{3,60}\barmor\b)/i, "while "],
	[new RegExp(`^(your (?:base )?(?:ac|armor class) [^,]{5,120}?),? (?:while|when|if|(?:so|as) long as) (${NO_ARMOR})$`, "i"), "while $2, $1"],
	// Resistances and immunities
	[/\bnon-magical\b/gi, "nonmagical"],
	[/\bdamage (?=resistance to\b)/gi, ""],
	[/(?<=\bnonmagical (?:attacks|weapons)) (?:that are(?:n['’]t| not) silvered|not made with silver(?:ed)? weapons)$/i, " that aren't silvered"],
	[/\b(?:are|is) resistant (?=to\b)/gi, "have resistance "],
	[new RegExp(`^you (have|gain) (${TYPES}) resistance$`, "i"), "you $1 resistance to $2 damage"],
	[/\b(resistance|immunity|immune) to both (?=[a-z])/gi, "$1 to "],
	[new RegExp(`\\b(resistance|immunity|immune) to all ${TYPE_LIST}`, "gi"), "$1 to "],
	[new RegExp(`\\b(resistance|immunity|immune) to nonmagical ([a-z, ]{4,80}) damage$`, "i"), "$1 to $2 damage from nonmagical attacks"],
	[/\b(?:all )?(?:forms of )?diseases\b|\ball disease\b/gi, "disease"],
	[/\b(immun(?:e|ity) to [a-z, ]{3,80}) and to (?=being|the|[a-z]+ damage)/i, "$1 and "],
	[/\bspells and (?:other )?magical effects$/i, "spells"],
	// Other speeds. All their forms become "a flying speed" and "equal to your walking speed".
	[/\bflight speed\b/gi, "flying speed"],
	[new RegExp(`\\b(\\d+)[- ]foot (${MODE}) speed\\b`, "gi"), "$2 speed of $1 feet"],
	[new RegExp(`\\b(\\d+ feet) of (${MODE}) speed\\b`, "gi"), "$2 speed of $1"],
	[/\bequal to (half |twice )?(?:of )?your (?:current |base |normal )?(?:walking |walk |movement |land |base )?speed\b/gi, "equal to $1your walking speed"],
	[
		new RegExp(`\\b(${MODE})(?:, (${MODE}),?)? and (?:an? )?(${MODE}) speeds?\\b`, "gi"),
		(all, ...modes) => `${modes.slice(0, 3).filter(Boolean).join(" speed and a ")} speed`,
	],
	[new RegExp(`\\b(gain|have) (?=${MODE} speed\\b)`, "gi"), "$1 a "],
	// "You gain truesight and telepathy out to 60 feet": the player sees the telepathy in the text.
	[new RegExp(`\\b${SENSE} and telepathy (?=out to \\d)`, "gi"), "$1 "],
	[/, as you are able to\b.*$/i, ""],
	[new RegExp(`(\\bproficiency (?:in|with) [^,.]{3,60}) and (?=${SENSE} (?:out to|with))`, "gi"), "$1, and you have "],
	[new RegExp(`\\b${SENSE} \\((out to [^)]{5,40})\\)`, "gi"), "$1 $2"],
	// Senses. All their forms become "darkvision out to 60 feet".
	[new RegExp(`\\ban? (?=${SENSE}\\b)`, "gi"), ""],
	[/(?<=\d)[- ]foot[- ]radius\b/gi, " feet"],
	[new RegExp(`\\b${SENSE} \\((\\d+ feet)\\)`, "gi"), "$1 out to $2"],
	[new RegExp(`(?<!\\badditional )\\b(\\d+ feet) of ${SENSE}\\b`, "gi"), "$2 out to $1"],
	[
		new RegExp(`\\b${SENSE},? (?:(?:out|up) to|with|within|at|in|to|for up to)?(?: ${DISTANCE}(?: of| equal to)?| an?)? ?(?=\\d+ feet\\b)`, "gi"),
		"$1 out to ",
	],
	[new RegExp(`\\b(${SENSE} out to \\d+ feet),? or your \\2 (?:is increased|increases) by (?:an additional )?(\\d+ feet)$`, "i"),
		"$1, or an additional $3 if you already have that sense"],
	[/(?<= feet),? and can (?:also )?see (?:normally )?(?:in|through) (?:even )?(?:magical )?darkness$/i, ""],
];

/** The sentence in the usual words. Its other parts stay as they are. */
export const usualWords = sentence => WORDS.reduce((text, [other, usual]) => text.replace(other, usual), sentence);

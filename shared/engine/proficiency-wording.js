// The usual words for a sentence about proficiencies, for text-proficiencies.js. Homebrew says "proficient" and "armour",
// writes "Charisma (Deception)" for the skill, and puts two things in one sentence. A change here never drops a word that
// limits the proficiency, such as "while" or "until".
import {ABILITY} from "./ability-words.js";
import {lc} from "../util.js";

/** "medium and heavy armor", "simple and martial weapons" */
const SHORT_LIST = /\b(light|medium|simple|martial)(?:,| and|, and) (?=(?:(?:light|medium|heavy|simple|martial),? (?:and )?)*(?:light|medium|heavy|simple|martial) (armor|(?:ranged |melee )?weapons))/g;
const SHORT_TOOLS = /\b(disguise|forgery|herbalism|poisoner's|land|water)(?: kit)?,? and (?=(?:disguise|forgery|herbalism|poisoner's|land|water) (kit|vehicles)\b)/g;
const ONE_MORE_SAVE = /\b(you (?:also |now |instead )*(?:gain|have)) saving throw proficiency (?:in|with) one ability in which you lack it$/;
const YOU_GAIN = "you (?:also |now )?(?:gain|have)";
const COUNT_WORD = "(an?|one|two|three)";

/** [other words, usual words] in this order. The sentence is in lower case. */
const WORDS = [
	[/armour/g, "armor"],
	[/\bkits\b/g, "kit"],
	[/ & /g, " and "],
	[/\b(?!thieves')([a-z]{2,20})s' (?=(?:tools|supplies|utensils)\b)/g, "$1's "],
	// "smith's and tinker's tools"
	[/\b([a-z]{2,20}'s),? and (?=[a-z]{2,20}'s (tools|supplies)\b)/g, "$1 $2, "],
	[SHORT_LIST, "$1 $2, "],
	[SHORT_TOOLS, "$1 $2, "],
	[/[.:]$/, ""],
	[/^(?:additionally|finally|lastly|in addition),? (?=you\b)/, ""],
	[/^(additionally|also),? (?=at \d)/, "$1 "],
	[/^starting (?=\d)/, "starting at "],
	[/^you (also |now )?(?:become|are) proficient (?=in |with )/, "you $1gain proficiency "],
	[/^you gain (an? [^,]{3,60}), and you have proficiency with (?:it|them)$/, "you gain proficiency with $1"],
	[ONE_MORE_SAVE, "$1 proficiency in one saving throw of your choice"],
	[/\bproficiency (in|with) the use of /g, "proficiency $1 "],
	[new RegExp(`\\b(?:${ABILITY}) \\(([a-z ]{4,20})\\)(?: (?:checks?|skills?))?`, "g"), "$1"],
	[/\b(in|with) the following skills?:? /g, "$1 "],
	[
		new RegExp(`\\b${COUNT_WORD} (saving throw|skills?)(?: in which| that)? you(?: are not|'re not| aren't) already proficient(?: in| with)?$`),
		"$1 $2 of your choice",
	],
	[/\bin (?:a|one) saving throw of your choice$/, "in one saving throw of your choice"],
	[/\byour choice of (?=[a-z ,]{8,90} saving throws?$)/, ""],
	// "in the Persuasion or Deception skill (your choice)"
	[/\b(in|with) (?:the )?([a-z ]{4,20} or (?:the )?[a-z ]{4,20}) skills? (?:\(your choice\)|of your choice)$/, "$1 your choice of $2"],
	[/\byour choice of one of (?=the following skills: )/, "one of "],
	[/^you can speak (?=(?:one|two|three) other languages? of your choice\b)/, "you know "],
	[/^(you know (?:one|two|three) other languages? of your choice), but you can't read or write (?:it|them)$/, "$1"],
	// Expertise. The ability and "checks" are gone by now: "for any persuasion you make"
	[/\byour proficiency bonus is doubled for (?:any|all|every) ([a-z ]{4,20}?)(?: checks?)? you make$/,
		"your proficiency bonus is doubled for any ability check you make using $1"],
	[/\b(?:you )?(?:can )?(?:add|double) (?:double |twice )?your proficiency bonus (?:to|for) (?:any |all |the )?(?:ability )?checks? (?:that )?you make (?:that uses?|using|with) /g,
		"your proficiency bonus is doubled for any ability check you make using "],
	[/\byour proficiency bonus is doubled for (?:any |all |every )?(?:ability )?checks? (?:(?:that )?you make )?(?:(?:that|which) uses?|using|with|in) /g,
		"your proficiency bonus is doubled for any ability check you make using "],
	[/\byou instead (?=gain\b)/g, "you "],
	// "You have training with all ranged weapons (including thrown weapons and firearms), and you do not have ..."
	[/(?<=\btraining with all (?:ranged|melee) weapons) \([^)]{3,60}\)/, ""],
	// Languages
	[/\b(?:read, write,? and speak|read, speak,? and write|speak, read and write)\b/g, "speak, read, and write"],
	[/\byou are able to (?=speak\b|read\b|understand\b)/, "you can "],
	// "You can speak and understand Draconic", "you gain the ability to understand the Draconic language", "you can speak Aquan fluently"
	[/^(in addition, |also, )?you (?:(?:can|may)(?: also)?|(?:also )?(?:gain|have) the ability to) (?:(?:speak|understand|comprehend|read|write)(?:,? and |, )){1,3}(?:speak|understand|comprehend|read|write) (?!all\b|any\b|every\b)(?:your choice of )?(?:either )?(?=[a-z][a-z ,'-]{2,60}\.?$)/,
		"$1you know "],
	[/^you can speak ([a-z]{3,20}) fluently(\.?)$/, "you know $1$2"],
];

/** The sentence in lower case and in the usual words. */
export const usualProficiencyWords = line => WORDS.reduce((text, [other, usual]) => text.replace(other, usual), lc(line));

const BOTH = new RegExp(`^((?:[^,]{4,60}, )?${YOU_GAIN} proficiency) and expertise ((?:in|with) .{3,90}?)(\\.?)$`, "i");
/** "You gain proficiency and expertise in the Nature skill" as two sentences. Another sentence stays one. */
export function asSentences (line) {
	const [, start, object] = BOTH.exec(line) || [];
	return start ? [`${start} ${object}.`, "You gain expertise in it."] : [line];
}

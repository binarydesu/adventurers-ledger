// What a text always changes for jumps, falls, the load, cover and the checks with tools, as rules for `effectOf` in text-effects.js.
// The 2014 and the 2024 rules have the same words for them. A sentence with another form gives nothing.
import {ABILITY, abilityOf} from "./ability-words.js";

const AMOUNT = `your (proficiency bonus|(?:${ABILITY}) modifier)(?: \\((?:a )?minimum (?:bonus )?of \\+?1\\))?`;
const form = (...parts) => new RegExp(`^(?:in addition, |additionally, |also, )?${parts.join("")}$`, "i");
const TIMES = new Map([["doubled", 2], ["doubles", 2], ["tripled", 3], ["triples", 3], ["quadrupled", 4], ["quadruples", 4]]);
const NUMBERS = new Map([["twice", 2], ["two", 2], ["three", 3], ["four", 4], ["five", 5], ["ten", 10]]);

/** "your jump distance", "your long and high jump distances", "the distance of your long and high jumps" */
const JUMPS = "(?:(?:long|high|jumping) (?:jumps? )?and (?:your )?(?:high|long) jumps?|jump(?:ing)?s?|jump's)";
const DISTANCE = `(?:your ${JUMPS} distances?|the distance of your ${JUMPS})`;
const RUNNING_JUMP = "(?:long jump|high jump|jump)(?: or (?:a )?(?:running )?(?:long|high) jump)?";
/** Something about the cost of the jump, which the sheet does not count. */
const COST = "(?: \\([^)]*\\))?";
const JUMP_FORMS = [
	[form(DISTANCE, " (?:is|are) (doubled|tripled|quadrupled)(?:, and [^.]*)?"), ([times]) => ({times: TIMES.get(times)})],
	[form("you can jump (twice|three times) the normal distance(?:, though [^.]*)?"), ([times]) => ({times: NUMBERS.get(times.split(" ")[0])})],
	[
		form("you (?:can )?(?:also (?:can )?)?add (\\d+) feet to your long jump distance and (\\d+) feet to your high jump distance"),
		([long, high]) => ({long: Number(long), high: Number(high)}),
	],
	[form(DISTANCE, " increases? by (\\d+)(?: feet)?", COST), ([feet]) => ({long: Number(feet), high: Number(feet)})],
	[form("increase your jump distance by (\\d+)(?: feet)?"), ([feet]) => ({long: Number(feet), high: Number(feet)})],
	[
		form(`you can (?:determine|calculate) your jump distance using your (${ABILITY})(?: score)? (?:rather than|instead of) (?:your )?strength`),
		([ability]) => ({ability: abilityOf(ability)}),
	],
	[
		form(`you can use (?:your )?(${ABILITY})(?: score)?,? (?:instead|in place) of (?:your )?strength,? `,
			"(?:when determining|to calculate|when calculating|for) [^.]*\\bjumps?\\b[^.]*"),
		([ability]) => ({ability: abilityOf(ability)}),
	],
	[
		form("when you make a running (long )?jump, the distance you (?:can )?cover increases by a number of feet equal to ", AMOUNT),
		([onlyLong, by]) => ({runLong: by, ...(onlyLong ? {} : {runHigh: by})}),
	],
	[form("the distance you are able to long jump is increased by ", AMOUNT), ([by]) => ({runLong: by})],
	[
		form("you can make a running ", RUNNING_JUMP, " after moving only (\\d+) feet(?: on foot)?(?:,? rather than 10(?: feet)?)?"),
		([feet]) => ({runUp: Number(feet)}),
	],
	[
		form("your (?:base )?long jump is (?:up to )?(\\d+) feet,? and your (?:base )?high jump is (?:up to )?(\\d+) feet,? ",
			"with or without a running start"),
		([long, high]) => ({fixed: {long: Number(long), high: Number(high)}}),
	],
	[form("you (?:need no|do not need a|don't need a) running start to [^.]*\\bjump\\b[^.]*"), () => ({runUp: 0})],
	[form("you can jump your full [^.,]*distance,? with or without a running start"), () => ({runUp: 0})],
	[form("your standing jump distance is the same as your running[^.]*"), () => ({runUp: 0})],
];

const DAMAGE = "(?:(?:any )?fall(?:ing)? damage|(?:any )?(?:bludgeoning )?damage from (?:falling|falls|a fall|the fall))";
const WHEN_FALLING = "(?:(?:when|if|whenever) you fall(?! into\\b)(?: [^,]{0,60})?, )?";
const REACTION = "(use your reaction to |take a reaction to )?";
const FALL_FORMS = [
	[
		form(WHEN_FALLING, "(?:you descend \\d+ feet per round and )?(?:you )?(?:take no|do(?:n't| not) take|are immune to|have immunity to) ", DAMAGE,
			"(?:,? (?:from a height of )?(?:less than |up to )?(\\d+) feet(?: or less)?)?"),
		([upTo]) => ({none: true, ...(upTo ? {upTo: Number(upTo)} : {})}),
	],
	[form("you have resistance to ", DAMAGE), () => ({half: true})],
	[
		form("(?:you can (use your reaction|take a reaction) when you fall to |", WHEN_FALLING, "you (?:can )?", REACTION, ")reduce ", DAMAGE,
			"(?: (?:that )?you (?:would )?take)?(?: from (?:the|a) fall)? (?:by|to) an amount equal to (?:(twice|two|three|four|five|ten) (?:times )?)?",
			"(?:your )?([a-z ]{4,40})"),
		readReduced,
	],
	[
		form("(?:you can (use your reaction|take a reaction) when you fall to )reduce any damage you take from the fall by an amount equal to ",
			"(?:(twice|two|three|four|five|ten) (?:times )?)?(?:your )?([a-z ]{4,40})"),
		([reaction, times, of]) => readReduced([reaction, null, times, of]),
	],
	[
		form("when(?:ever)? you fall[^.]*, (?:you )?(?:can )?subtract up to (\\d+) feet from (?:the|your) (?:fall|distance fallen)\\b[^.]*"),
		([feet]) => ({lessFeet: Number(feet)}),
	],
];

/** "five times your Monk level", "your proficiency bonus". null for words that are no number of the character. */
function readReduced ([first, second, times, of]) {
	const [, className] = /^([a-z]+(?: [a-z]+)?) level$/.exec(of) || [];
	if (!className && of !== "proficiency bonus" && of !== "proficiency") return null;
	return {less: {times: NUMBERS.get(times) || 1, ...(className ? {level: className} : {pb: true})}, ...(first || second ? {reaction: true} : {})};
}

const LARGER = "one size (?:category )?larger (?:than your current size )?";
const LOAD_FORMS = [
	[form("you (?:also )?(?:count|are considered) (?:as )?(?:if you were )?", LARGER, "(?:when|for) [^.]*\\bcarry[^.]*"), () => ({carrySizes: 1})],
	[
		form("your carrying capacity(?: \\([^)]*\\))?(?: and (?:the|your) [^.]*?)? ",
			"(?:(?:is|are) )?(doubled|tripled|quadrupled|doubles|triples|quadruples)(?:,? (?:and|as) [^.]*)?"),
		([times]) => ({carryTimes: TIMES.get(times)}),
	],
	[form("you can carry, push, drag, and lift twice as much weight as normal"), () => ({carryTimes: 2})],
];

const COVER_FORMS = [
	[form("you (?:have|gain) (?:the benefits? of )?(half|three-quarters) cover(?: against (?:all )?attacks)?"), ([kind]) => ({cover: kind})],
];
const TOOL_FORMS = [
	[
		form("your proficiency bonus is (?:now )?doubled for any ability check you make that uses ",
			"(?:your proficiency with (?:a tool|tools)|a tool proficiency)"),
		() => ({toolTimes: 2}),
	],
];

const within = (field, forms) => forms.map(([expr, read]) => [expr, groups => {
	const rule = read(groups);
	return rule && {[field]: rule};
}]);

/** [form of a sentence, match => rule]. The rules: jump, fall, carrySizes, carryTimes, cover and toolTimes. */
export const MOVEMENT_FORMS = [...within("jump", JUMP_FORMS), ...within("fall", FALL_FORMS), ...LOAD_FORMS, ...COVER_FORMS, ...TOOL_FORMS];

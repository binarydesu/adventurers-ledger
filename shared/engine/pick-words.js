// The words with which a text lets the player choose. Each pattern answers another
// question of the readers of texts.

/** A sentence that asks: "Choose one of the following options:", "You gain two traits of your choice from the options below." */
export const ASKS = new RegExp(
	"\\b(?:choose|choice|gain|select|pick|take|have)\\b[^.]*?\\b(?<count>one|two|three|four)\\b"
	+ "[a-z' ]{0,60} (?:of|from) the (?:following|options)\\b", "i",
);

/** The player took one of these options for good, and the text does not say which. */
export const PICKED_ONCE = new RegExp([
	"\\b(?:choose|choice of) (?:one|two|an?)\\b", "\\bone of the following\\b",
	// "Choose the fist, the crown, or the eye"
	"\\bchoose (?:the|your) [^.]{1,80},? or ",
	// "You get 2 enhancements", but not "you get 2 ki points"
	"\\byou get (?:\\d|two|three) (?!feet\\b|(?:[a-z]+ )?(?:hit )?points?\\b)[a-z]+s\\b",
].join("|"), "i");

/** The player takes only some of the features that come after such words. */
export const PICKS_SOME = /\b(?:choose|chooses|chosen|choice|select|selected|one of (?:the following|these))\b/i;

/** What stands below such words are options, and the player did not take all of them. */
export const LISTS_OPTIONS = new RegExp([
	"\\b(?:one|two|three|four|any)\\b[a-z' ]{0,60} (?:of|from) the (?:following|options)\\b",
	"\\bfollowing options\\b", "\\boptions? of your choice\\b",
].join("|"), "i");

/** What stands in a list below such words can be an option. "When you choose this path" says only when the feature comes. */
export const MAY_LIST_OPTIONS = /\b(?<!\bwhen you )(?:choose|chosen|choice|one of the following)\b/i;

/** Each part below such words is one of several, or it is for something else than the character. */
export const OPENS_PARTS = new RegExp([
	"\\b(?:depending|depends?|dependent|(?<!\\bproperties )based) (?:on|upon) (?:the|your|which)\\b", "\\bdetermined by (?:the|your)\\b",
	"\\b(?:select|choose|choosing|chosen|choice|pick)\\b[^.]{0,120}\\bbelow\\b",
	"\\bchoose (?:the|an?|your) (?:type|form|kind)\\b",
	"\\byou (?:learn|gain|get|know) (?:one|two|three|four) (?![^.]{0,60}\\b(?:languages?|skills?|cantrips?|spells?|tools?|weapons?|sets?|instruments?)\\b)"
	+ "[a-z' -]{3,60} of your choice\\b",
	"\\b(?:effects|options|benefits) (?:that )?you can (?:give|grant|add|apply)\\b",
].join("|"), "i");

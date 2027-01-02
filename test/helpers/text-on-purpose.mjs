// The values that stay text on purpose, each with its reason. A person or two readers looked at each of them. The count of
// rule-coverage.mjs does not call them missing, and the lists show the reason. Keep the list short: a value that a reader
// can find does not belong here, and a kind of sentence that is never a value belongs in the patterns of promises.js.
import {lc} from "../../shared/util.js";

/** The reasons. There are no others. */
export const REASONS = {
	others: "Another creature has the value, not the character and not its companion.",
	story: "Only the DM can tell when it counts, or how much it is.",
	row: "The sheet has the action, the reaction or the counter with the text. The value lasts for a moment only.",
	note: "The sheet has the number as a note and sends the player to the text for the moment.",
	elsewhere: "The sheet has the value in another place, which the count cannot compare with the text.",
	noLimit: "The feature has no number of uses. The text only names what another use costs.",
	playtest: "Playtest material that no book has.",
};

/** "name|source" of a feature -> {kind: reason} */
const TEXTS = {
	__proto__: null,
	"overchannel|phb": {uses: "noLimit"},
	"overchannel|xphb": {uses: "noLimit"},
	"protection of the talisman|tce": {save: "others"},
	"severed from dreams|erlw": {immune: "story"},
	"khenra twins|psa": {immune: "story"},
	"favored in house|efa": {uses: "story"},
	"ghostly gaze|xge": {sense: "row"},
	"mantle of whispers|xge": {check: "note"},
	"spell breaker|xphb": {check: "note"},
	// The note names the saving throw, because the bonus of the shield counts there and not for the armor class.
	"shield master|phb": {ac: "elsewhere"},
	// The counter of Lunar Embodiment and the ones of the runes have these uses.
	"waxing and waning|dsotdq": {uses: "elsewhere"},
	"master of runes|tce": {uses: "elsewhere"},
	// The spells of the domain or of the Decision stand in the tab "Spells".
	"divine domain|phb": {spell: "elsewhere"},
	"vestige spells|au": {spell: "elsewhere"},
	"fey gift|efa": {spell: "elsewhere"},
	"hone the blade|uathemysticclass": {damage: "playtest"},
	"strength of mind|uathemysticclass": {proficiency: "playtest"},
	"elemental mastery|uathemysticclass": {immune: "playtest"},
	"arcane dabbler|uathemysticclass": {spell: "playtest"},
};

/** The reason why a value of a feature is text, as a key of REASONS, or null. */
export const reasonFor = ({name, source}, kind) => TEXTS[lc(`${name}|${source}`)]?.[kind] || null;
/** All entries, for the tests: [{key, kind, reason}]. */
export const allReasons = () => Object.entries(TEXTS).flatMap(([key, kinds]) => Object.entries(kinds).map(([kind, reason]) => ({key, kind, reason})));

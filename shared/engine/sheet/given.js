// What a rule with a function gets for its number: "a bonus equal to your Charisma modifier", "+2 when you reach ranger level 11".
import {lc} from "../../util.js";

/** The values of the character for such a function. `levelOf(name)` is the level in the class with this name, or 0. */
export const givenFor = ({mod, scores, pb, totalLevel, attunedCount, classes = []}) => ({
	mod, scores, pb, totalLevel, attuned: attunedCount,
	levelOf: name => classes.find(({cls}) => lc(cls?.name) === name)?.level || 0,
});

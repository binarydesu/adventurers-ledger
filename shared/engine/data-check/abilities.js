// The names of the abilities in the data.
import {ABILITIES} from "../../util.js";

const NAMES = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];

/** The short name of an ability by its long or short name in lower case. */
export const ABILITY_BY_NAME = new Map(NAMES.flatMap((name, i) => [[name, ABILITIES[i]], [ABILITIES[i], ABILITIES[i]]]));

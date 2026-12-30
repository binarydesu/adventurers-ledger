// The names of the abilities in a text.
import {ABILITIES, lc} from "../util.js";

/** For a pattern. */
export const ABILITY = "strength|dexterity|constitution|intelligence|wisdom|charisma";

/** "Wisdom" is "wis". */
export const abilityOf = word => ABILITIES.find(ability => lc(word).slice(0, 3) === ability) || "str";

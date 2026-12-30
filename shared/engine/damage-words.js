// The words for damage and for a choice of the player, as parts of the patterns of all readers of texts.
import {DAMAGE_TYPES} from "../util.js";

/** "1d6" or "d6" */
export const DICE = "\\d{0,2}d\\d{1,3}";
/** The same as the group `die`. */
export const DIE = `(?<die>${DICE})`;
/** "fire|cold|…" */
export const TYPES = DAMAGE_TYPES.join("|");
/** The same as the group `type`. */
export const TYPE = `(?<type>${TYPES})`;

// The spells that a feature adds to a spellbook by name: "you add the animate dead spell to your spellbook". The spells of
// a school that the player can choose, such as the ones of Evocation Savant, come from the fields of the data.
import {plainTexts, sentences} from "./feature-text.js";
import {lc} from "../util.js";

/** "You add the Creation and Fabricate spells to your spellbook if they aren't there already" */
const NAMED = /\b(?:you )?add the ([^.,;]{3,120}?) spells? to your spellbook\b/i;

/** The names of the spells that a text adds to the spellbook. */
export const freeBookSpells = entries => plainTexts(entries || []).flatMap(text => sentences(text))
	.flatMap(line => (NAMED.exec(line)?.[1] || "").split(/, and |, | and /)).map(lc).filter(Boolean);

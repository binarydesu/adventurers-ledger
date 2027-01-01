// A bonus to the saving throw that keeps the concentration on a spell. It counts only for this roll, so the sheet names it
// in the notes for rolls.
import {AMOUNT, amountOf} from "./text-effects.js";

const SAVE = "constitution saving throws?";
const TO_KEEP = "to maintain (?:your |this )?concentration(?: on (?:a|the) spells?)?";
const FORMS = [
	// "You gain a bonus to any Constitution saving throws you make to maintain concentration on a spell equal to your Intelligence modifier"
	`you (?:gain|have) a bonus to (?:any |all |your )?${SAVE} (?:that )?(?:you make )?${TO_KEEP} equal to ${AMOUNT}`,
	// "When you make a Constitution saving throw to maintain concentration, you can add your Intelligence modifier to the total"
	`when(?:ever)? you (?:make|are forced to make) an? ${SAVE} ${TO_KEEP}, you (?:can )?add ${AMOUNT} to the (?:total|roll)`,
	`when(?:ever)? you (?:make|are forced to make) an? ${SAVE} ${TO_KEEP}, you gain a bonus to (?:the|your) roll equal to ${AMOUNT}`,
].map(form => new RegExp(`^(?:(?:starting )?at \\d+th level, )?${form}$`, "i"));

/** The note for such a bonus in the form of `rollsOf` in text-rolls.js, or null. `value` is a function for the number. */
export function concentrationBonus (line) {
	const [, amount, minimum] = FORMS.map(form => form.exec(line)).find(Boolean) || [];
	if (!amount) return null;
	return {targets: ["save.con"], condition: "to maintain concentration on a spell", kind: "bonus", value: amountOf(amount.toLowerCase(), minimum)};
}

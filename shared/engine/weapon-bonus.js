// The bonus that a feature gives to one weapon of the character: "This magic weapon grants a +1 bonus to attack and damage
// rolls made with it", "Your bonded weapon gains a +1 bonus to its attack and damage rolls". The sheet does not know which
// weapon it is, so the player picks it (collect/states.js). A bonus for all weapons of a kind, or for one attack only,
// gives nothing here.
import {allTexts, sentences} from "./feature-text.js";
import {lc} from "../util.js";

const THE = "(?:the|this|that|your)";
/** "the weapon", "this magic weapon", "your pact weapon" */
const WEAPON = `${THE} (?:(?!(?:type|kind) of )[a-z'-]+ ){0,3}weapon`;
const WEAPON_OR_IT = `(?:${WEAPON}|it|one)`;
const ROLLS = "(?:(?:both |all )?(?:your |its |the )?(?<rolls>attack (?:rolls )?and damage rolls|attack rolls|damage rolls))";
const BONUS = `an? \\+(?<bonus>\\d) bonus to ${ROLLS}`;
/** Words in front that say when or from where the weapon has it. */
const LEAD = "^(?:(?:in addition|additionally|also|finally|moreover|furthermore), )?(?:(?:starting |beginning )?at (?<level>\\d{1,2})(?:st|nd|rd|th) level,? )?"
	+ "(?:(?:until|for) [^,]{3,80}, )?";
/** "when it's used to make a ranged attack" and the words that do not limit the bonus. */
const TAIL = "(?<ranged> when (?:it's|it is|they're) used to make a ranged attack)?"
	+ "(?:,? (?:and (?!an?\\b)|but |unless |rather than |instead of |for the duration|"
	+ "for \\w+ (?:minutes?|hours?)|until |if it (?:doesn't|does not) ).*|[,;] .*)?\\.?$";
const BECOMES = "(?:becomes?|is|counts as) (?:now )?(?:a )?magic(?:al)?(?: weapon)?"
	+ "(?: if it (?:was not|wasn't|isn't) (?:one )?already)?,? (?:and |with |which )?";
const FORMS = [
	new RegExp(`${LEAD}${WEAPON} (?:also |now )?(?:${BECOMES})?(?:(?:also |now )?(?:gains?|has|grants?) (?:you )?)?${BONUS}`
		+ `(?: (?:you make |that you make |made )?with ${WEAPON_OR_IT})?${TAIL}`),
	new RegExp(`${LEAD}(?:you|the wielder) (?:also |now )?(?:gains?|have|has) ${BONUS} `
		+ `(?:you make |that you make |made )?(?:with|using) ${WEAPON_OR_IT}${TAIL}`),
	// "granting a +1 bonus to AC if it's armor or a +1 bonus to attack and damage rolls if it's a weapon"
	new RegExp(`\\b${BONUS} if it(?:'s| is) a weapon\\b`),
];
/** "expend up to 3 ki points to grant one kensei weapon you touch a bonus to attack and damage rolls" */
const PAID = new RegExp(`\\b(?:expend|spend) up to (?<most>\\d|two|three|four|five) [a-z' ]{3,30}? to `
	+ `(?:grant|give) (?:one|an?) (?:[a-z'-]+ ){0,3}weapon\\b[^.]{0,40} a bonus to ${ROLLS}`);
const AS_PAID = /^the bonus equals the number of [a-z' ]{3,30} (?:you )?(?:spent|expended)\b/;
/** "unless it already has a bonus to those rolls", "no effect on a magic weapon that already has a bonus" */
const ONLY_WITHOUT = /\bunless (?:it|the weapon)\b[^.]*\balready\b|\bno effect on a magic weapon that already has a bonus\b/;
const MORE_LATER = /\b(?:increases?|becomes?|rises?)\b/;
const BONUS_AT_LEVEL = /\+(\d)\b[^.+]{0,60}?(?:\b(\d{1,2})(?:st|nd|rd|th) level|\blevel (\d{1,2})\b)/g;
/** "This bonus increases at 9th level (+2) and at 15th level (+3)" */
const LEVEL_THEN_BONUS = /\b(\d{1,2})(?:st|nd|rd|th) level \(\+(\d)\)/g;
const LEVEL_FIRST = /(?:\b(\d{1,2})(?:st|nd|rd|th) level|\blevel (\d{1,2})\b)[^.+]{0,60}?\bincreases? to \+(\d)\b/;
/** The sheet does not know which of several bonuses counts, or the table that has the number. */
const UNCLEAR = /\bone of the following (?:effects|benefits|properties|bonuses|options|enhancements|enchantments)\b|\bcolumn of\b/;
const WORDS = {two: 2, three: 3, four: 4, five: 5};

/** The bonuses of later levels: [{level, bonus}]. */
function laterBonuses (lines) {
	return lines.filter(line => MORE_LATER.test(line) && !/\bslots?\b/.test(line) && /\bbonus\b|^this becomes \+/.test(line)).flatMap(line => {
		const inBrackets = [...line.matchAll(LEVEL_THEN_BONUS)];
		if (inBrackets.length) return inBrackets.map(([, level, bonus]) => ({level: Number(level), bonus: Number(bonus)}));
		const [, a, b, bonus] = LEVEL_FIRST.exec(line) || [];
		if (bonus) return [{level: Number(a || b), bonus: Number(bonus)}];
		return [...line.matchAll(BONUS_AT_LEVEL)].map(([, more, first, second]) => ({level: Number(first || second), bonus: Number(more)}));
	});
}

/**
 * The bonus for one weapon that the player picks, or null: {bonuses, attack, damage, isRanged, onlyWithout}. `bonuses(level)`
 * has the numbers of which one counts, more than one when the player pays for them. `attack` and `damage` say which rolls
 * have it. `isRanged`: only for a weapon with a range. `onlyWithout`: not for a weapon with a bonus of its own.
 */
export function pickedWeaponBonus ({entries}) {
	const lines = allTexts(entries).flatMap(sentences).map(line => lc(line).replace(/[’‘]/g, "'"));
	const text = lines.join(" ");
	if (!/\bweapon\b/.test(text) || UNCLEAR.test(text)) return null;
	const found = lines.map(line => FORMS.map(form => form.exec(line)).find(Boolean)).find(Boolean)?.groups;
	const paid = !found && lines.some(line => AS_PAID.test(line)) && PAID.exec(text)?.groups;
	if (!found && !paid) return null;
	const {rolls} = found || paid;
	const steps = found ? [{level: Number(found.level) || 1, bonus: Number(found.bonus)}, ...laterBonuses(lines)] : [];
	const most = paid ? WORDS[paid.most] || Number(paid.most) : 0;
	return {
		bonuses: level => {
			if (paid) return Array.from({length: most}, (_, i) => i + 1);
			const now = Math.max(0, ...steps.filter(step => step.level <= level).map(({bonus}) => bonus));
			return now ? [now] : [];
		},
		attack: rolls.startsWith("attack"),
		damage: rolls.includes("damage"),
		isRanged: Boolean(found?.ranged) || /\bthis magic weapon\b[^.]*\bafter it is used to make a ranged attack\b/.test(text),
		onlyWithout: ONLY_WITHOUT.test(text),
	};
}

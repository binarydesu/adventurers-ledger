// The favored enemies and terrains of a ranger, as in the 2014 rules: which ones a feature lets the player choose, which ones
// it names, and what they are good for. A feat such as Elemental Adept has the same choice for a type of damage. The data
// has no fields for it, so this module reads sentences of a fixed form.
import {allTexts, sentences} from "./feature-text.js";
import {lc} from "../util.js";

export const FAVORED = ["enemy", "terrain", "damage"];

const KIND = "(?<kind>enemy|enemies|terrains?)";
const LIST = "(?<list>[a-z' ]+(?:, (?:or )?[a-z' ]+)*,? or [a-z' ]+)";
/** "Choose a type of favored enemy: aberrations, beasts, or undead." */
const CHOOSES = [
	new RegExp(`^(?:at \\d+(?:st|nd|rd|th) level, )?choose (?:a|one) type of (?:greater )?favored ${KIND}: ${LIST}\\.$`),
	new RegExp(`^choose either (?<two>two) types of favored ${KIND} from the following list,[^:]*: ${LIST}\\.$`),
];
/** "When you gain this feat, choose one of the following damage types: acid, cold, or fire." */
const CHOOSES_DAMAGE = new RegExp(`^(?:when you gain this (?:feat|feature|trait), )?choose one of (?:the following|these) damage types: ${LIST}\\.$`);
/** The type counts for good, and not until the next rest or the next use. */
const DAMAGE_FOR_GOOD = /^spells you cast ignore resistance to damage of (?:the|this|that) chosen type\b/;
/** The player can choose this one again, for two other races. */
export const HUMANOIDS = "two humanoid races";
const OR_HUMANOIDS = /\btwo (?:races of humanoid|types of humanoid races)\b/;
/** "At 6th level, you choose one additional favored enemy, as well as an associated language." The data has a feature for each level. */
const ONE_MORE = new RegExp("^(?:also )?(?:at \\d+(?:st|nd|rd|th) level, )?you (?:choose one|gain an) additional favored "
	+ `${KIND}(?<language>,? (?:as well as an|\\(and) associated language\\)?)?(?:,? at \\d+(?:st|nd|rd|th) level)?\\.?$`);
/** "You gain a new favored enemy: undead", "you gain the following favored enemies: fey, fiends, and undead" */
const NAMED = new RegExp(`\\byou gain (?:a new|an additional|the following) favored ${KIND}: (?<list>[a-z' ]+(?:, (?:and )?[a-z' ]+)*)\\.$`);
const LANGUAGE = /^(?:when you gain this (?:feature|feat|trait), )?you (?:also )?learn one language of your choice(?: that is spoken by your favored enem(?:y|ies)|, typically one spoken by your favored enemy)\b|\byou learn to read, speak and write one of those languages\b|\bincluding an additional language\b/;

/** What the text says about the favored ones. The words behind it are the condition of the note. */
const USES = [
	{
		of: "enemy", targets: ["skill.survival"], kind: "advantage", when: "to track",
		form: /\badvantage on wisdom \(survival\) checks to track your favored enemies\b/,
	},
	{
		of: "enemy", targets: ["check.int"], kind: "advantage", when: "to recall information about",
		form: /\bintelligence checks to recall information about them\b/,
	},
	{
		of: "terrain", targets: ["check.int", "check.wis"], kind: "twice", when: "about",
		form: new RegExp("\\bintelligence or wisdom check related to your favored terrain, your (?:proficiency bonus|pb) is doubled"
			+ " if you are using a skill that you're proficient in\\b"),
	},
];

const kindOf = word => (word.startsWith("enem") ? "enemy" : "terrain");
const namesIn = list => list.split(/, | (?:or|and) /).map(name => name.replace(/^(?:or|and) /, "").replace(/^the /, "").trim()).filter(Boolean);

/**
 * What a feature says: {picks, names, uses}. `picks` are {of, count, names} for what the player chooses.
 * `names` is null for "one additional", which has the list of the first feature. `language`: the pick comes with a
 * language. `names` has what the feature gives by name, as {of, name}. `uses` are entries of USES.
 */
export function favoredOf ({entries}) {
	const lines = allTexts(entries).flatMap(text => sentences(text).map(lc));
	const isWithHumanoids = lines.some(line => OR_HUMANOIDS.test(line));
	const hasLanguage = lines.some(line => LANGUAGE.test(line));
	const isDamageForGood = lines.some(line => DAMAGE_FOR_GOOD.test(line));
	const picks = [];
	const names = [];
	for (const line of lines) {
		const first = CHOOSES.map(form => form.exec(line)?.groups).find(Boolean);
		const more = first ? null : ONE_MORE.exec(line)?.groups;
		const named = NAMED.exec(line)?.groups;
		if (first) {
			const of = kindOf(first.kind);
			const list = [...namesIn(first.list), ...(of === "enemy" && isWithHumanoids ? [HUMANOIDS] : [])];
			picks.push({of, count: first.two ? 2 : 1, names: list, language: of === "enemy" && hasLanguage});
		}
		const damage = isDamageForGood && CHOOSES_DAMAGE.exec(line)?.groups;
		if (damage) picks.push({of: "damage", count: 1, names: namesIn(damage.list), language: false});
		if (more) picks.push({of: kindOf(more.kind), count: 1, names: null, language: Boolean(more.language)});
		if (named) names.push(...namesIn(named.list).map(name => ({of: kindOf(named.kind), name})));
	}
	return {picks, names, uses: USES.filter(({form}) => lines.some(line => form.test(line)))};
}

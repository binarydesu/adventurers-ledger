// What a character has only in a Wild Shape form, from the texts of its features: "While you are transformed by Wild Shape,
// you gain a +2 bonus to AC." The app knows when the character is in a form, so the player switches nothing. A sentence
// with a choice or a cost, and one with another form, gives nothing.
import {ABILITY, abilityOf} from "./ability-words.js";
import {MAX_DEPTH, MAX_SENTENCE, NOT_ABOUT_FEATURE, sentences} from "./feature-text.js";
import {numberOf} from "./number-words.js";
import {valuesOf} from "./state-sentence.js";
import {lc, stripTags} from "../util.js";

const SHAPE = "wild ?shape(?:d|s)?|beast form|(?:the|this|that|your) form";
/** Words that say that the sentence, or the list below it, is about the time in a form. */
const IN_FORM = new RegExp(`\\b(?:while|when(?:ever)?|until) [^.,]{0,40}(?:\\b(?:${SHAPE})\\b|\\btransformed$|\\btransformed(?=,))`
	+ `|\\byour (?:beast|wild ?shape) form(?:'s)?\\b|\\bwhile (?:you(?:'re| are) )?transformed,`, "i");
const ABOUT_WILD_SHAPE = /\bwild ?shape|\bbeast form/i;
/** The use goes to something else than a form, such as a companion or a cloud of spores. */
const NO_FORM = new RegExp("\\b(?:rather than|instead of) (?:transform|assum|turn|shape)"
	+ "|\\bexpend [^.]{0,40}\\bwild ?shape\\b[^.]{0,40}\\bto (?![^.]{0,50}\\b(?:beast|wild ?shape))", "i");
/** What the player has to choose or to pay for. The text of the feature stays on the sheet. */
const NOT_SURE = /\b(?:choose|chosen|one of the following|expend(?:ed|ing)?|spend|as an? (?:bonus |magic )?action|(?:use|take) (?:a|your) (?:bonus action|reaction)|once|if)\b/i;
const START = new RegExp("^(?:(?:in addition|additionally|also|furthermore), )?(?:(?:starting |beginning )?at \\d+(?:st|nd|rd|th) level, )?"
	+ "(?:(?:while|when(?:ever)?|until) [^,]{3,90}, )?(?:and )?", "i");
const END = new RegExp(`,? (?:while|when(?:ever)?|until) [^.,]{0,40}(?:\\b(?:${SHAPE})\\b|\\btransformed)[^.,]{0,30}$`, "i");
const JOINED = /,? and (?=you(?:r|'re| are| have| gain| can)?\b)|,? and (?=(?:have|gain) )/i;

const ARMOR_CLASS = new RegExp("^your (?:base )?(?:beast form's )?(?:ac|armor class) (?:equals|is equal to|is) (\\d{1,2}) (?:plus|\\+) "
	+ `(?:your|its|the form's) (${ABILITY}) modifier(?: if that total is higher than the [a-z' ]{3,20})?$`, "i");
const AC_BY_BONUS = /^you gain a bonus to your (?:ac|armor class) equal to (half )?your proficiency bonus$/i;
/** "+2 bonus to AC as spines grow from your body" */
const LOOKS = /(?<=\bto (?:your )?(?:ac|armor class)) as [^,]*$/i;
/** "Your beast form also gains darkvision with a radius of 60 feet, or an additional 60 feet of it if it has that sense" */
const DARKVISION = /^your beast form (?:also )?gains darkvision with a (?:radius|range) of (\d+) feet(?:, or an additional (\d+) feet\b.*)?$/i;
const RESISTANT = /^you(?:'re| are) resistant to /i;
const TEMP_HP = new RegExp("\\bgain (?:a number of )?temporary hit points equal to (?:(\\w+) (?:times|[×x]) |(twice) )?"
	+ "your ([a-z]+) level(?=[.,]| instead| when| until|$)", "i");

const half = n => Math.floor(n / 2);

/** What one part of a sentence gives: {armorClass}, {values}, or {}. */
function readPart (part) {
	const ways = ARMOR_CLASS.exec(part);
	if (ways) return {armorClass: {base: Number(ways[1]), ability: abilityOf(ways[2])}};
	const byBonus = AC_BY_BONUS.exec(part);
	if (byBonus) return {values: {rules: [{acBonus: byBonus[1] ? ({pb}) => half(pb) : ({pb}) => pb}]}};
	const [, feet, more] = DARKVISION.exec(part) || [];
	if (feet) return {values: {senses: [{sense: "darkvision", feet: Number(feet), more: Number(more) || 0}]}};
	const text = part.replace(RESISTANT, "you have resistance to ").replace(LOOKS, "");
	const values = valuesOf(text);
	return values ? {values} : {};
}

class FormReader {
	constructor () {
		this.values = [];
		this.armorClasses = [];
		this.tempHp = null; // {times, className}
		this.isElsewhere = false;
	}

	#readLine (line, isInForm) {
		const [, times, twice, className] = TEMP_HP.exec(line) || [];
		if (className) this.tempHp = {times: twice ? 2 : numberOf(times) || 1, className: lc(className)};
		if (!isInForm || NOT_SURE.test(line.replace(/ if (?:that total is higher than|it already has) .*$/i, ""))) return;
		const plain = line.replace(/\.$/, "").replace(START, "");
		const armor = readPart(plain.replace(/^until you leave the form, /i, ""));
		const parts = armor.armorClass ? [armor] : plain.replace(END, "").split(JOINED).map(readPart);
		for (const {armorClass, values} of parts) {
			if (armorClass) this.armorClasses.push(armorClass);
			if (values) this.values.push(values);
		}
	}

	/** `isInForm`: the text around these entries is about the time in a form. */
	read (entries, isInForm = false, depth = 0) {
		if (!Array.isArray(entries) || depth > MAX_DEPTH) return;
		let isNow = isInForm;
		for (const entry of entries) {
			if (typeof entry === "string") {
				const lines = sentences(entry).filter(line => line.length <= MAX_SENTENCE);
				if (NO_FORM.test(entry)) this.isElsewhere = true;
				isNow = isInForm;
				for (const line of lines) {
					const isOwn = IN_FORM.test(line);
					this.#readLine(line, isNow || isOwn);
					// The list or the blocks below such a sentence are about the form too, but not with a choice.
					if (/[:.]$/.test(line) && /\b(?:benefits?|following|below)\b/i.test(line)) isNow = (isNow || isOwn) && !NOT_SURE.test(line);
				}
			} else if (entry && typeof entry === "object" && entry.type !== "options" && !NOT_ABOUT_FEATURE.includes(entry.type)) {
				this.read(entry.entries ?? entry.items ?? (entry.entry ? [entry.entry] : null), isNow, depth + 1);
			}
		}
	}
}

/**
 * What a feature gives in a Wild Shape form, or null: {values, armorClasses, tempHp}.
 * - `values`: lists as `valuesOf` in state-sentence.js gives them
 * - `armorClasses`: {base, ability} for "13 plus your Wisdom modifier"
 * - `tempHp`: {times, className} for "three times your Druid level", or null
 */
export function formValues ({entries}) {
	if (!ABOUT_WILD_SHAPE.test(JSON.stringify(entries || []))) return null;
	const reader = new FormReader();
	reader.read(entries);
	return reader.isElsewhere ? null : {values: reader.values, armorClasses: reader.armorClasses, tempHp: reader.tempHp};
}

/** "You can cast many of your druid spells in any shape you assume using Wild Shape", "While using Wild Shape, you can cast spells" */
const CASTS = /\bcast [^.]{0,60}\bspells\b[^.]{0,40}\b(?:wild shape|beast (?:form|shape))|\bwild shape\b[^.]{0,40}\byou can cast spells\b/i;
/** "You can cast the spells from this feature while in a Wild Shape form" */
const CASTS_THESE = /\bcast [^.]{0,60}\bspells?\b[^.]{0,20}\b(?:this feature|circle)\b[^.]{0,40}\bwild shape\b/i;

/** What a feature says about spells in a form: "all", "own" for the spells of the feature, or null. */
export function castsInForm ({entries}) {
	const lines = sentences(stripTags(JSON.stringify(entries || []))).filter(line => !/\bcan't cast\b/i.test(line));
	if (lines.some(line => CASTS_THESE.test(line))) return "own";
	return lines.some(line => CASTS.test(line)) ? "all" : null;
}

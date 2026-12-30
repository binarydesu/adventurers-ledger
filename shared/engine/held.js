// What a character has at one point of its levels, for the prerequisites of feats and optional features. Each method
// answers whether something is missing. What the rules data does not have is never missing: the app cannot know it.
import {lc, parseUid} from "../util.js";

const wordsOf = text => ` ${lc(text).split(/[^\p{L}\p{N}'’-]+/u).filter(Boolean).join(" ")} `;
/** Whether a name has these words: "Additional Fighting Style" has "Fighting Style", and "Half-Elf" does not have "Elf". */
export const hasWords = (name, wanted) => wordsOf(name).includes(wordsOf(wanted));

/** "Magic Initiate; Cleric" and "Magic Initiate (Cleric)" are both a "Magic Initiate". */
const baseName = name => lc(name).split(/[;(]/)[0].trim();
const isNamed = (name, wanted) => lc(name) === wanted || baseName(name) === wanted;

const hasOne = (map, isWanted) => [...map.values()].some(isWanted);

/** The names under which a class counts: its own, and those of the class that it copies or reskins. */
function namesOfClass (cls) {
	const reskinned = (cls.reskinOf || []).map(ref => String(ref).split("|")[0]);
	return [cls.name, cls._copy?.name, ...reskinned].filter(Boolean);
}

export class Held {
	/**
	 * @param {object} parts
	 * @param {object} parts.idx the index of the rules data
	 * @param {object[]} parts.features the features that the character has at this point, see FeatureList
	 * @param {object|null} parts.background the entry of the data
	 * @param {{cls: object, level: number}[]} parts.classes the classes with their levels at this point
	 * @param {number|null} [parts.poolLevel] for an option of a class: the level in this class. A prerequisite then means
	 *   this level, also when a homebrew class takes the options of another class.
	 */
	constructor ({idx, features, background, classes, poolLevel = null}) {
		Object.assign(this, {idx, features, background, classes, poolLevel});
	}

	/** `uid` is a name with a source, such as "mark of making|efa". A print in another source counts too. */
	lacksFeat (uid) {
		const {name, key} = parseUid(uid);
		return this.idx.feats.has(key) && !this.features.some(f => f.feat && isNamed(f.name, lc(name)));
	}

	lacksOption (uid) {
		const {name, key} = parseUid(uid);
		return this.idx.optionalfeatures.has(key) && !this.#hasOption(lc(name));
	}

	/** `pact` is the last part of the name: "Blade" for "Pact of the Blade". */
	lacksPact (pact) {
		const name = lc(`Pact of the ${pact}`);
		return hasOne(this.idx.optionalfeatures, option => isNamed(option.name, name)) && !this.#hasOption(name);
	}

	#hasOption (name) {
		return this.features.some(f => f.optionalfeature && isNamed(f.name, name));
	}

	/** Without a background, the player can still choose the right one. A custom background can stand for any other one. */
	lacksBackground (name) {
		if (!this.background || this.background._custom || hasWords(this.background.name, name)) return false;
		return hasOne(this.idx.backgrounds, background => isNamed(background.name, lc(name)));
	}

	/** A feature of a class or a subclass, such as "Fighting Style". */
	lacksFeature (name) {
		if (this.features.some(f => hasWords(f.name, name))) return false;
		const isWanted = feature => isNamed(feature.name, lc(name));
		return hasOne(this.idx.classFeatures, isWanted) || hasOne(this.idx.subclassFeatures, isWanted);
	}

	/** The number of feats of a category, such as "D" for dragonmarks. */
	countOfCategory (category) {
		return this.features.filter(f => f.feat && this.idx.feats.get(lc(`${f.name}|${f.source}`))?.category === category).length;
	}

	/** `wanted` is a level of the data with a class: {level, class: {name}}. */
	lacksClassLevel ({level, class: {name} = {}}) {
		if (!name) return false;
		if (this.poolLevel != null) return this.poolLevel < level;
		const isWanted = cls => namesOfClass(cls).some(own => hasWords(own, name));
		const levels = this.classes.filter(({cls}) => isWanted(cls)).reduce((sum, one) => sum + one.level, 0);
		return levels < (level || 1) && hasOne(this.idx.classes, isWanted);
	}
}

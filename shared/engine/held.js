// What a character has at one point of its levels, for the prerequisites of feats and optional features. Each method
// answers whether something is missing. What the rules data does not have for the rules version is never missing: then
// the app does not know it, or the player cannot get it.
import {pactName} from "../prerequisite.js";
import {lc, parseUid, plainName, stripTags} from "../util.js";
import {findSpell, spellFilter} from "./collect/spell-search.js";
import {optionRefs} from "./feature-refs.js";
import {allTexts} from "./feature-text.js";

const wordsOf = text => ` ${lc(text).split(/[^\p{L}\p{N}'’-]+/u).filter(Boolean).join(" ")} `;
/** Whether a name has these words: "Additional Fighting Style" has "Fighting Style", and "Half-Elf" does not have "Elf". */
export const hasWords = (name, wanted) => wordsOf(name).includes(wordsOf(wanted));

/** "Magic Initiate; Cleric" and "Magic Initiate (Cleric)" are both a "Magic Initiate". */
const baseName = name => lc(name).split(/[;(]/)[0].trim();
const isNamed = (name, wanted) => lc(name) === wanted || baseName(name) === wanted;

const hasOne = (map, isWanted) => [...map.values()].some(isWanted);
const isOptionTag = text => /^\{@optfeature /.test(text);

/** The names under which a class counts: its own, and those of the class that it copies or reskins. */
function namesOfClass (cls) {
	const reskinned = (cls.reskinOf || []).map(ref => String(ref).split("|")[0]);
	return [cls.name, cls._copy?.name, ...reskinned].filter(Boolean);
}

const DEALS_DAMAGE = /\bdeals damage\b/i;

export class Held {
	/**
	 * @param {object} parts
	 * @param {import("./collect/rules.js").Rules} parts.rules
	 * @param {object[]} parts.features the features that the character has at this point, see FeatureList
	 * @param {object|null} parts.background the entry of the data
	 * @param {{cls: object, level: number}[]} parts.classes the classes with their levels at this point
	 * @param {Set<string>} parts.poolTypes the types of optional features that the Pools of the character offer
	 * @param {number|null} [parts.poolLevel] for an option of a class: the level in this class. A prerequisite then means
	 *   this level, also when a homebrew class takes the options of another class.
	 * @param {object[]} [parts.spells] the entries of all spells that the character has
	 */
	constructor ({rules, features, background, classes, poolTypes, poolLevel = null, spells = []}) {
		Object.assign(this, {rules, idx: rules.idx, features, background, classes, poolTypes, poolLevel, spells});
	}

	/** Whether the data has an entry with this name for the rules version of the character. `kind` as for `rules.fits`. */
	#knows (map, kind, name) {
		return hasOne(map, entry => isNamed(entry.name, name) && this.rules.fits(entry, kind));
	}

	/** `uid` is a name with a source, such as "mark of making|efa". A print in another source counts too. */
	lacksFeat (uid) {
		const {name, key} = parseUid(uid);
		if (!this.idx.feats.has(key) || this.features.some(f => f.feat && isNamed(f.name, lc(name)))) return false;
		return this.#knows(this.idx.feats, "feat", lc(name));
	}

	lacksOption (uid) {
		const {name, key} = parseUid(uid);
		return this.idx.optionalfeatures.has(key) && this.#lacksOptionNamed(lc(name));
	}

	lacksPact (pact) {
		return this.#lacksOptionNamed(lc(pactName(pact)));
	}

	#lacksOptionNamed (name) {
		if (this.features.some(f => f.optionalfeature && isNamed(f.name, name))) return false;
		return this.#knows(this.idx.optionalfeatures, "optionalfeature", name) && !this.#isOnlyInText(name);
	}

	/**
	 * Whether the text of a feature offers an option that no Pool has. The player then cannot tell the app that the
	 * character has it, so it is not known to be missing.
	 */
	#isOnlyInText (name) {
		const isInPool = option => (option?.featureType || []).some(type => this.poolTypes.has(type));
		const isOffered = uid => isNamed(parseUid(uid).name, name) && !isInPool(this.idx.optionalfeatures.get(parseUid(uid).key));
		return this.features.some(feature => optionRefs(feature.entries).some(isOffered));
	}

	/**
	 * `wanted` is a name such as "eldritch blast#c", or a filter with its words: {choose: "level=0|class=Warlock", entry: "a
	 * Warlock Cantrip That Deals Damage"}. "hex/curse#x" means a spell or a feature that curses.
	 */
	lacksSpell (wanted) {
		if (typeof wanted === "string") {
			const [uid, mark] = wanted.split("#");
			const [name, ...others] = mark === "x" ? uid.split("/") : [uid];
			return this.#lacksSpellNamed(name) && !others.some(word => this.#isInTexts(word));
		}
		if (typeof wanted?.choose !== "string") return false;
		const isOfFilter = spellFilter(this.rules, wanted.choose);
		const isHarmful = DEALS_DAMAGE.test(wanted.entry) ? spell => spell.damageInflict?.length > 0 : () => true;
		const isWanted = spell => isOfFilter(spell) && isHarmful(spell);
		return !this.spells.some(isWanted) && hasOne(this.idx.spells, spell => isWanted(spell) && this.rules.allowsSpell(spell));
	}

	/** A print of the spell in another book counts too. */
	#lacksSpellNamed (uid) {
		const {ent} = findSpell(this.rules, uid);
		if (!ent || !this.rules.allowsSpell(ent)) return false;
		return !this.spells.some(spell => plainName(spell.name) === plainName(ent.name));
	}

	#isInTexts (word) {
		return this.features.some(({entries}) => allTexts(entries).some(text => wordsOf(text).includes(` ${word}`)));
	}

	/** Without a background, the player can still choose the right one. A custom background can stand for any other one. */
	lacksBackground (name) {
		if (!this.background || this.background._custom || hasWords(this.background.name, name)) return false;
		return this.#knows(this.idx.backgrounds, "background", lc(name));
	}

	/** A feature of a class or a subclass, such as "Fighting Style". Homebrew also has the tag of an optional feature here. */
	lacksFeature (text) {
		const name = stripTags(text);
		if (this.features.some(f => hasWords(f.name, name))) return false;
		if (isOptionTag(text)) return this.#lacksOptionNamed(lc(name));
		const isWanted = feature => isNamed(feature.name, lc(name)) && this.#fitsClassOf(feature);
		const isKnown = hasOne(this.idx.classFeatures, isWanted) || hasOne(this.idx.subclassFeatures, isWanted);
		return isKnown && !this.#isOnlyInText(lc(name));
	}

	#fitsClassOf ({className, classSource}) {
		const cls = this.idx.classes.get(lc(`${className}|${classSource || "PHB"}`));
		return Boolean(cls) && this.rules.fits(cls, "class");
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
		return levels < (level || 1) && hasOne(this.idx.classes, cls => isWanted(cls) && this.rules.fits(cls, "class"));
	}
}

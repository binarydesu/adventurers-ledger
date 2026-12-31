// The features of the chosen subclass of one class. The text of a feature can name other features, and these can name
// more. A feature that the text binds to a state, or that belongs to a Mode, changes no Decision.
import {progressionAt, lc, slug} from "../../util.js";
import {getClassFeature, getSubclassFeature, subclassKey} from "../data-index.js";
import {boundByState, collectRefs, strongerState} from "../feature-refs.js";
import {fixedValues, resistanceByKind} from "../fixed-values.js";

/** The level in a reference: "name|class|source|subclass|source|level". */
const levelOf = ref => Number(String(ref).split("|")[5]);

export class SubclassFeatures {
	/**
	 * `chosen` is {classKey, cls, subclass, firstLevel}. `firstLevel` is the class level at which the character got the
	 * subclass. `gains` are the ClassFeatures, and the others are collectors, see collectors.js.
	 */
	constructor ({classKey, cls, subclass, firstLevel}, gains, {rules, notes, features, modes, values, featQueue}) {
		Object.assign(this, {classKey, cls, subclass, firstLevel, gains, rules, notes, features, modes, values, featQueue});
		this.given = new Set(); // the entries of the data that the character has
		this.nested = new Map(); // entry -> {state, feature}: the ones that only a text names
		this.later = []; // {feat, state, play}: the ones that a text names, but that come at a later level
	}

	/**
	 * Adds what the subclass gives at a level of its class. `charLevel` is the character level, and `isExpected` tells
	 * whether the class has a place for features of a subclass there. Homebrew can have features at other levels.
	 */
	addLevel (level, charLevel, isExpected) {
		const {classKey, cls, subclass} = this;
		const at = {
			level,
			idPrefix: `L${charLevel}`,
			origin: {type: "subclass", name: subclass.name, className: cls.name, level, charLevel, classKey},
			// A feature between the places of the class can come through the text of an earlier one.
			hasAlready: feat => !isExpected && this.given.has(feat),
			open: [], // {feat, state, play?}: the features whose references are still to follow
		};
		for (const ref of subclass.subclassFeatures || []) if (levelOf(ref) === level) this.#addListed(ref, at);
		this.#followReferences(at);
		this.#chooseFeats(at);
	}

	/** The features of the levels before the character had the subclass. The player decides what to do with them. */
	noteEarly () {
		for (const ref of this.subclass.subclassFeatures || []) {
			const level = levelOf(ref);
			const feat = level < this.firstLevel ? getSubclassFeature(this.rules.idx, ref) : null;
			if (feat && !this.given.has(feat)) this.notes.addData(feat.name, "early", "subclassFeatures", level);
		}
	}

	/** Adds a feature that the subclass lists, and the ones that its text names. */
	#addListed (ref, at) {
		const feat = getSubclassFeature(this.rules.idx, ref);
		if (!feat) {
			this.notes.add("warn.missingFeature", {uid: ref});
			return;
		}
		if (at.hasAlready(feat)) return;
		this.#give(feat, at);
		this.#chooseOptions(feat, at);
		const isHeader = this.#introducesSubclass(feat);
		for (const {ref: innerRef, feat: inner} of this.#namedIn(feat)) {
			if (at.hasAlready(inner) || !this.#makeRoom(inner, null)) continue;
			if (this.modes.pickedIn(feat, this.classKey) && this.modes.boundIn(feat, innerRef, this.classKey).play === "idle") {
				this.later.push({feat: inner, state: "choice", play: "idle"});
				continue;
			}
			this.#give(inner, at, {hiddenInList: true}, !isHeader && fixedValues(feat).bound.has(innerRef));
			this.#chooseOptions(inner, at);
			at.open.push({feat: inner, state: isHeader ? null : this.modes.boundIn(feat, innerRef, this.classKey).state});
		}
	}

	#extra (more) {
		return {classKey: this.classKey, subclass: true, ...more};
	}

	#give (feat, at, more = {}, isBound = false) {
		this.given.add(feat);
		if (!isBound) this.#addResistanceOfKind(feat);
		return this.gains.add(feat, at.origin, this.#extra(more), at.idPrefix, isBound);
	}

	/** The kind of a patron is the name of the spell block that the player picks for the subclass. */
	#addResistanceOfKind (feat) {
		const types = resistanceByKind(feat);
		if (!types.size || feat.resist?.length) return;
		const {subclass, gains, values} = this;
		const picked = gains.decisions.stored(`sub:${slug(subclass.shortName)}:spells:alt`);
		const type = types.get(lc(subclass.additionalSpells?.[picked]?.name));
		if (type) values.addDefense("resist", type, feat.name);
	}

	#chooseOptions (feat, at) {
		const {idx} = this.rules;
		this.gains.chooseOptions(feat, `${at.idPrefix}:sfo`, at.origin, ref => {
			const picked = getSubclassFeature(idx, ref) || getClassFeature(idx, ref);
			const isBound = boundByState(feat, ref);
			this.#give(picked, at, {}, isBound);
			at.open.push({feat: picked, state: isBound ? "time" : null});
		});
	}

	/**
	 * Whether a feature that a text names has to be added. One that had a state before and now has none is added again
	 * without it, so this takes the old one out.
	 */
	#makeRoom (feat, state) {
		const before = this.nested.get(feat);
		if (!before) return true;
		if (state || !before.state) return false;
		this.features.remove(before.feature);
		this.nested.delete(feat);
		this.given.delete(feat);
		return true;
	}

	/** What the features of this level name, to the end. */
	#followReferences (at) {
		for (const {feat, state, play} of this.later.splice(0)) this.#addNested(feat, state, play, at);
		for (const {feat, state, play} of at.open) { // The list grows in this loop.
			const isHeader = this.#introducesSubclass(feat);
			for (const {ref, feat: inner} of this.#namedIn(feat)) {
				const bound = isHeader ? {state: null, play: null} : this.modes.boundIn(feat, ref, this.classKey);
				this.#addNested(inner, strongerState(state, bound.state), play === "idle" ? play : bound.play || play, at);
			}
		}
	}

	/**
	 * Adds a feature that only a text names. `state` and `play` say what binds it, see `ModePicks.boundIn`. A feature with a
	 * state is only text: it has no value and no Decision. The picked option of a Mode gives the values of its text, but no
	 * Decision: a pick during play never opens one.
	 */
	#addNested (feat, state, play, at) {
		if (!this.#makeRoom(feat, state) || this.given.has(feat)) return;
		if (Number(feat.level) > at.level) {
			if (!this.#lists(feat)) this.later.push({feat, state, play});
			return;
		}
		const more = {hiddenInList: true, nested: true};
		const isPlain = Boolean(state || play);
		let feature;
		if (isPlain) {
			this.given.add(feat);
			feature = this.features.add(feat, at.origin, this.#extra({...more, ...(state ? {state} : {})}));
		} else feature = this.#give(feat, at, more);
		this.nested.set(feat, {state, feature});
		if (play === "idle") this.modes.idle.push(feature);
		if (!state && play) this.values.addFromText(feat, this.classKey);
		if (!isPlain) this.#chooseOptions(feat, at);
		at.open.push({feat, state, play});
	}

	#lists (feat) {
		return (this.subclass.subclassFeatures || []).some(ref => getSubclassFeature(this.rules.idx, ref) === feat);
	}

	/** The features that the text of a feature names, as {ref, feat}, without those of a "choose one" block. */
	#namedIn ({entries}) {
		const {idx} = this.rules;
		const refs = collectRefs(entries, {skipOptions: true});
		const found = refs.map(({type, ref}) => ({ref, feat: type === "refSubclassFeature" ? getSubclassFeature(idx, ref) : getClassFeature(idx, ref)}));
		return found.filter(({feat}) => feat);
	}

	/** The feature with the name of the subclass only introduces it and lists the first features. */
	#introducesSubclass (feat) {
		const {name, subclassShortName: shortName, subclassSource} = feat;
		const own = shortName ? this.rules.idx.subclasses.get(subclassKey({...feat, shortName, source: subclassSource || "PHB"})) : null;
		return [this.subclass, own].some(subclass => subclass && lc(name) === lc(subclass.name));
	}

	#chooseFeats ({level, idPrefix, origin}) {
		const numbers = new Map();
		const choose = countAt => this.featQueue.chooseByLevel(this.subclass, `${idPrefix}:sub`, origin, origin.charLevel, countAt, numbers);
		choose(progression => progressionAt(progression, level) - progressionAt(progression, level - 1));
		// The feats of the levels before the choice of the subclass. They come last, so the ids of the others stay.
		if (level === this.firstLevel) choose(progression => progressionAt(progression, level - 1));
	}
}

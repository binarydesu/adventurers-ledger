// The classes of a character with their levels and subclasses, as far as the engine has read the levels.
import {ABILITIES} from "../../util.js";
import {classKey} from "../data-index.js";

export class ClassProgress {
	constructor (idx) {
		this.idx = idx;
		this.levels = new Map(); // class key -> level, in the order of the first levels
		this.subclasses = new Map(); // class key -> the entry of the data
	}

	/** The keys of the classes. The first one is the class of level 1. */
	get keys () {
		return [...this.levels.keys()];
	}

	/** Adds a level and returns the new level of this class. */
	advance (cls) {
		const key = classKey(cls);
		this.levels.set(key, this.levelOf(key) + 1);
		return this.levelOf(key);
	}

	levelOf (key) {
		return this.levels.get(key) || 0;
	}

	entryOf (key) {
		return this.idx.classes.get(key);
	}

	/** The name in lower case, as the rules of curated.js have it. */
	ruleName (key) {
		return String(this.entryOf(key)?.name ?? "").toLowerCase();
	}

	/** {key, level, cls, subclass}, with the entries of the data. */
	of (key) {
		return {key, level: this.levelOf(key), cls: this.entryOf(key), subclass: this.subclasses.get(key)};
	}

	/**
	 * The spellcasting ability of the class that gives a spell: through a class, a subclass or one of their
	 * optional features (such as invocations). null for every other origin.
	 */
	spellAbility (origin) {
		const owner = origin?.type === "optionalfeature" ? origin.from : origin;
		if (owner?.type !== "class" && owner?.type !== "subclass") return null;
		const {cls, subclass} = this.of(owner.classKey);
		const ability = cls?.spellcastingAbility || subclass?.spellcastingAbility;
		return ABILITIES.includes(ability) ? ability : null;
	}
}

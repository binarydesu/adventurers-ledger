// Whether the character meets the prerequisites of its feats and optional features, and which options of an open
// Decision it does not qualify for. This comes last, because a prerequisite can ask for a value of the sheet.
import {prerequisiteText} from "../../prerequisite.js";
import {Held} from "../held.js";
import {fromExtra, originLevel} from "../origins.js";
import {prereqMetBySheet} from "../prerequisites.js";

/** The levels of each class up to a level of the character: [{cls, level}]. */
function classesUntil ({levels, idx}, charLevel) {
	const counts = new Map();
	for (const {class: key} of levels.slice(0, charLevel)) counts.set(key, (counts.get(key) || 0) + 1);
	return [...counts].map(([key, level]) => ({cls: idx.classes.get(String(key).toLowerCase()), level})).filter(({cls}) => cls);
}

/** Adds the list `unmet` to a Decision: the values of the options that the character does not qualify for. */
function addUnmet (decision, isMet) {
	let unmet = null;
	Object.defineProperty(decision, "unmet", {
		enumerable: true,
		// A list of feats is long, so the Decision checks it only when somebody reads it.
		get: () => (unmet ||= decision.options.filter(option => !isMet(option)).map(option => option.value)),
	});
}

export class Qualification {
	/** The collectors, the background of the character and the `AbilityScores`. */
	constructor ({rules, notes, decisions, classes, features, feats, options}, {background, sheet, scores}) {
		Object.assign(this, {rules, notes, decisions, classes, features, feats, options, background, sheet, scores});
		this.spells = this.#ownSpells();
		this.poolTypes = new Set(options.pools.flatMap(({decision}) => decision.types));
	}

	/** The entries of the spells that the character chose or has from a feature. The ones of items do not count. */
	#ownSpells () {
		const chosen = [...this.decisions.choices, ...this.decisions.pools].filter(d => d.kind === "spell").flatMap(d => d.value ?? []);
		const {classes, other} = this.sheet.spellcasting;
		const given = [...other, ...classes.flatMap(box => box.grants)].map(({key}) => key);
		return [...new Set([...chosen, ...given])].map(key => this.rules.idx.spells.get(key)).filter(Boolean);
	}

	check () {
		for (const pool of this.options.pools) this.#checkPool(pool);
		for (const entry of this.feats.read) this.#checkFeat(entry);
	}

	/** An optional feature can come at any level of its Pool, so all that the character has now counts. */
	#checkPool ({decision, picks}) {
		const {origin} = decision;
		const {idx, totalLevel} = this.rules;
		const held = new Held({
			rules: this.rules, background: this.background, features: this.features.all, classes: classesUntil(this.rules, totalLevel),
			poolTypes: this.poolTypes, poolLevel: origin.classKey ? this.classes.levelOf(origin.classKey) : null,
			spells: this.spells,
		});
		const isMet = of => prereqMetBySheet(of?.prerequisite, this.sheet, {level: totalLevel, held});
		addUnmet(decision, option => isMet(idx.optionalfeatures.get(option.entity.key)));
		for (const of of picks) {
			if (!isMet(of)) this.notes.add("warn.optionPrereq", {option: of.name, needs: prerequisiteText(of.prerequisite)});
		}
	}

	/** `entry` is an entry of the FeatQueue. It has a `feat`, or it is an open Decision. */
	#checkFeat (entry) {
		const {idx, totalLevel} = this.rules;
		const level = entry.level || totalLevel;
		const held = this.#heldBefore(entry, level);
		const before = this.scores.before(entry);
		const fits = (feat, scores) => prereqMetBySheet(feat?.prerequisite, this.sheet, {level, scores, held});
		const decision = this.decisions.find(entry.originId);
		if (decision) addUnmet(decision, ({value}) => fits(idx.feats.get(value), before));

		const {feat} = entry;
		if (!feat || fits(feat, before)) return;
		// With `item`, the note says why the score of the sheet is not enough.
		const item = fits(feat, this.scores.current) && fits(feat, this.scores.before(entry, {items: true}));
		this.notes.add("warn.featPrereq", {feat: feat.name, needs: prerequisiteText(feat.prerequisite), ...(item ? {item} : {})});
	}

	/** What the character has when it gets a feat. What comes at the same level or at an unknown level counts too. */
	#heldBefore (entry, level) {
		const isBefore = ({origin}) => fromExtra(entry.origin) || (originLevel(origin) ?? 0) <= level;
		return new Held({
			rules: this.rules, background: this.background, classes: classesUntil(this.rules, level),
			poolTypes: this.poolTypes, spells: this.spells, features: this.features.all.filter(feature => feature !== entry.feature && isBefore(feature)),
		});
	}
}

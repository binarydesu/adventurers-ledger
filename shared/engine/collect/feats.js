// The feats of a character: what each one of the queue gives.
import {progressionAt, slug, lc} from "../../util.js";
import {prereqMetBySheet} from "../prerequisites.js";
import {chooseTraitOptions} from "./trait-choices.js";

/** The most feats of one round. A feat can give another feat. */
const MAX_ROUND = 100;

export class Feats {
	/** It reads `featQueue`, and it fills the other collectors. */
	constructor ({rules, notes, decisions, features, increases, grants, spells, optionPools, featQueue}) {
		Object.assign(this, {rules, notes, decisions, features, increases, grants, spells, optionPools, featQueue});
		this.masteries = 0; // the kinds of weapons for Weapon Mastery that feats add
		this.open = []; // the entries of the queue without a feat
		this.withPrerequisite = []; // {feat, entry}
	}

	/** Reads the feats that wait in the queue. Each entry then knows its place among the increases, see AbilityScores. */
	readQueue () {
		let count = 0;
		while (count < MAX_ROUND) {
			const entry = this.featQueue.next();
			if (!entry) return;
			entry.partsBefore = this.increases.all.length;
			entry.partsAfter = entry.partsBefore;
			if (entry.key == null) {
				this.open.push(entry);
				continue;
			}
			count++;
			const feat = this.rules.idx.feats.get(lc(entry.key));
			if (feat) this.#gain(feat, entry);
			else this.notes.add("warn.unknownFeat", {key: entry.key});
		}
	}

	#gain (feat, entry) {
		const {level} = this.rules;
		const origin = {type: "feat", name: feat.name, from: entry.origin, level: entry.level};
		const idPrefix = `feat:${entry.originId}`;
		this.features.add(feat, origin, {feat: true});
		chooseTraitOptions(feat, origin, {idPrefix, source: feat.source, flags: {feat: true}}, this);
		this.increases.add(feat.ability, idPrefix, origin);
		entry.partsAfter = this.increases.all.length;
		const ability = this.#chosenAbility(idPrefix);
		// Resilient: the saving throw belongs to the ability that increases (one decision, not two).
		const isResilient = lc(feat.name) === "resilient";
		const saves = ability ? [{[ability]: true}] : null;
		this.grants.add(isResilient ? {...feat, savingThrowProficiencies: saves} : feat, idPrefix, origin);
		this.featQueue.chooseByLevel(feat, idPrefix, origin, entry.level, progression => progressionAt(progression, level));
		this.spells.add(feat.additionalSpells, idPrefix, origin, {inherited: ability, entries: feat.entries});
		this.optionPools.open(feat, `feat|${slug(entry.originId)}`, level, origin);
		if (lc(feat.name) === "weapon master" && this.rules.ruleset === "2024") this.masteries += 1;
		if (feat.prerequisite) this.withPrerequisite.push({feat, entry});
	}

	/** The ability that the player increases with a feat. */
	#chosenAbility (idPrefix) {
		const value = this.decisions.answered(`${idPrefix}:ability`)?.value;
		return Object.keys(value || {}).find(ability => this.rules.abilities.includes(ability)) || null;
	}

	/**
	 * Adds a note for each feat whose prerequisite the character does not meet. `scores` are the AbilityScores.
	 * An open Decision gets the scores in `scoresBefore`: the random character checks the feats with them.
	 */
	checkPrerequisites (sheet, scores) {
		for (const {feat, entry} of this.withPrerequisite) {
			const level = entry.level || this.rules.totalLevel;
			const fits = numbers => prereqMetBySheet(feat.prerequisite, sheet, level, numbers);
			if (fits(scores.before(entry))) continue;
			// With `item`, the note says why the score of the sheet is not enough.
			const item = fits(scores.current) && fits(scores.before(entry, {items: true}));
			this.notes.add("warn.featPrereq", {feat: feat.name, ...(item ? {item} : {})});
		}
		for (const entry of this.open) {
			const choice = this.decisions.find(entry.originId);
			if (choice) choice.scoresBefore = scores.before(entry);
		}
	}
}

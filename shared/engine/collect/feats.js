// The feats of a character: what each one of the queue gives.
import {progressionAt, slug, lc} from "../../util.js";
import {chooseNamedOptions, chooseTraitOptions} from "./trait-choices.js";
import {ruleFor} from "../rule-differences.js";

/** The most feats of one round. A feat can give another feat. */
const MAX_ROUND = 100;

export class Feats {
	/** It reads `featQueue`, and it fills the other collectors. */
	constructor ({rules, notes, decisions, features, increases, grants, favored, values, spells, optionPools, featQueue}) {
		Object.assign(this, {rules, notes, decisions, features, increases, grants, favored, values, spells, optionPools, featQueue});
		this.masteries = 0; // the kinds of weapons for Weapon Mastery that feats add
		this.read = []; // the entries of the queue, see Qualification. One with a feat also has `feat` and its `feature`.
	}

	/** Reads the feats that wait in the queue. Each entry then knows its place among the increases, see AbilityScores. */
	readQueue () {
		let count = 0;
		while (count < MAX_ROUND) {
			const entry = this.featQueue.next();
			if (!entry) return;
			entry.partsBefore = this.increases.all.length;
			entry.partsAfter = entry.partsBefore;
			this.read.push(entry);
			if (entry.key == null) continue;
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
		entry.feat = feat;
		entry.feature = this.features.add(feat, origin, {feat: true});
		this.favored.add(entry.feature, idPrefix, origin);
		chooseTraitOptions(feat, origin, {idPrefix, source: feat.source, flags: {feat: true}}, this);
		chooseNamedOptions(feat, entry.feature, {idPrefix, flags: {feat: true}}, this);
		this.increases.add(feat.ability, idPrefix, origin);
		entry.partsAfter = this.increases.all.length;
		const ability = this.#chosenAbility(idPrefix);
		// Resilient: the saving throw belongs to the ability that increases (one decision, not two).
		const isResilient = lc(feat.name) === "resilient";
		const saves = ability ? [{[ability]: true}] : null;
		this.grants.add(isResilient ? {...feat, savingThrowProficiencies: saves} : feat, idPrefix, origin);
		this.grants.addFromText(feat, idPrefix, origin);
		this.grants.addResistanceFromText(feat, idPrefix, origin);
		this.values.addFromText(feat);
		this.featQueue.chooseByLevel(feat, idPrefix, origin, entry.level, progression => progressionAt(progression, level));
		this.spells.add(feat.additionalSpells, idPrefix, origin, {inherited: ability, entries: feat.entries});
		this.optionPools.open(feat, `feat|${slug(entry.originId)}`, level, origin);
		if (lc(feat.name) === "weapon master" && ruleFor(this.rules.ruleset, "hasWeaponMasteries")) this.masteries += 1;
	}

	/** The ability that the player increases with a feat. */
	#chosenAbility (idPrefix) {
		const value = this.decisions.answered(`${idPrefix}:ability`)?.value;
		return Object.keys(value || {}).find(ability => this.rules.abilities.includes(ability)) || null;
	}
}

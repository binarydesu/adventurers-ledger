// What an entry of the data gives in its fields: proficiencies, Expertise, resistances, immunities and senses. Species,
// backgrounds, feats, optional features and features of classes have the same fields.
import {displayName, slug} from "../../util.js";
import {describeProfObject} from "../proficiency-words.js";
import {readWeaponFilter} from "../weapon-proficiency.js";
import {grantChoice, mixedOptions, skillOptions} from "./proficiency-options.js";

const lc = s => String(s ?? "").toLowerCase();
/** The kinds of proficiency and their field, in the order of their Decisions. */
const PROFICIENCIES = [
	["skill", "skillProficiencies"], ["language", "languageProficiencies"], ["tool", "toolProficiencies"],
	["weapon", "weaponProficiencies"], ["armor", "armorProficiencies"], ["save", "savingThrowProficiencies"],
];
/** The fields with resistances and immunities, and the part of the id of their Decisions. */
const DEFENSES = [["resist", ""], ["immune", ":imm"], ["conditionImmune", ":cimm"]];
/** Keys of a grant that are no name of a proficiency. */
const NO_NAMES = ["any", "anySkill", "other"];

export class Grants {
	/** The collectors that it fills: `decisions`, `proficiencies` and `values` (LastingValues). */
	constructor ({rules, decisions, proficiencies, values}) {
		Object.assign(this, {rules, decisions, proficiencies, values});
	}

	/** Adds all that the entry gives. `idPrefix` starts the ids of its Decisions. Without `saves`, its saving throws do not count. */
	add (ent, idPrefix, origin, {saves = true} = {}) {
		for (const [kind, field] of PROFICIENCIES) {
			if (kind !== "save" || saves) this.addProficiencies(kind, ent[field], idPrefix, origin);
		}
		this.#addMixed(ent.skillToolLanguageProficiencies, idPrefix, origin);
		this.#addExpertise(ent.expertise, idPrefix, origin);
		for (const [kind, idPart] of DEFENSES) this.#addDefenses(kind, ent[kind], `${idPrefix}${idPart}`, origin);
		this.values.addSensesOf(ent);
	}

	/**
	 * Adds one field with proficiencies: a list of alternatives, of which the player takes one.
	 * `kind`: skill | language | tool | weapon | armor | save. `isFirstClass`: the skills are the ones of a new character
	 * from its class.
	 */
	addProficiencies (kind, alternatives, idPrefix, origin, {isFirstClass = false} = {}) {
		const grant = this.#oneOf(alternatives, {id: `${idPrefix}:${kind}:alt`, labelKey: `choice.${kind}.alt`, origin}, describeProfObject);
		if (!grant || typeof grant !== "object") return;
		// What the variant of the party adds for a new character: skills of its class, and skills in the place of others.
		const {skills} = this.rules;
		const swaps = kind === "skill" && (isFirstClass || origin?.type === "background") ? skills.swaps : [];
		const added = isFirstClass ? [...swaps, ...skills.ofClass(origin.name)] : swaps;
		let number = 0;
		for (const [key, value] of Object.entries(grant)) {
			const id = `${idPrefix}:${kind}:${number}`;
			const choice = grantChoice(this.rules, kind, [key, value], {added, chosen: this.decisions.stored(id)});
			if (choice) {
				number++;
				this.#choose(kind, {id, origin, ...choice});
			} else if (kind === "weapon" && key === "all" && value?.fromFilter) this.#addWeapons(value.fromFilter, origin);
			else if (!NO_NAMES.includes(key) && (value === true || typeof value === "number")) {
				this.#addNamed(kind, key, `${idPrefix}:${kind}`, origin, swaps);
			}
		}
	}

	/** One of several alternatives of the data. The first one without a Choice, when there is only one. null: none yet. */
	#oneOf (alternatives, def, describe) {
		if (!Array.isArray(alternatives) || !alternatives.length) return null;
		if (alternatives.length === 1) return alternatives[0];
		const options = alternatives.map((alternative, value) => ({value, label: describe(alternative)}));
		const index = this.decisions.choose({type: "alt", options, ...def});
		return index === null ? null : alternatives[index];
	}

	/** Opens a Choice and adds what the player picked. */
	#choose (kind, {id, origin, count, ...def}) {
		const picked = this.decisions.choose({id, type: "pick", params: {count}, count, origin, ...def});
		for (const name of picked) this.proficiencies.grant(kind, name, {id, origin});
		return picked;
	}

	/** All weapons of a filter. */
	#addWeapons (filterText, origin) {
		const filter = readWeaponFilter(filterText);
		const {types, categories, ranges, properties, without} = filter;
		const isOnlyCategories = !ranges.length && !properties.length && !without.length;
		// A filter without a known category or property fits every weapon, so it gives nothing.
		if (!categories.length && !ranges.length && (types.length || !properties.length)) return;
		if (isOnlyCategories) categories.forEach(category => this.proficiencies.grant("weapon", category, {origin}));
		else this.proficiencies.weaponFilters.push(filter);
	}

	/** A proficiency that the data names. A variant of the party can have another skill in its place. */
	#addNamed (kind, key, idStart, origin, swaps) {
		const {skills} = this.rules;
		if (kind === "skill" && skills.all(key).length !== 1 && skills.replaces(key)) {
			// The variant of the party has no such skill. The player chooses among the ones in its place, or any other one.
			const instead = skills.all(key);
			const options = skillOptions(this.rules, instead.length ? instead : null);
			this.#choose(kind, {id: `${idStart}:instead:${slug(key)}`, labelKey: "choice.skills", count: 1, options, origin});
			return;
		}
		const name = lc(key.split("|")[0]);
		const instead = kind === "tool" ? skills.forTool(name) : swaps;
		if (instead.length) {
			const picked = this.#choose("skill", {
				id: `${idStart}:swap:${slug(name)}`, labelKey: "choice.skillSwap", params: {name: displayName(name)}, count: 1,
				options: skillOptions(this.rules, instead), optional: true, origin,
			});
			if (picked.length) return;
		}
		this.proficiencies.grant(kind, key, {origin});
	}

	/** Combined picks of skills, tools and languages (e.g. the Skilled feat). */
	#addMixed (alternatives, idPrefix, origin) {
		if (!Array.isArray(alternatives) || !alternatives.length) return;
		(alternatives[0].choose || []).forEach(({from, count: wanted}, i) => {
			const [id, count] = [`${idPrefix}:stl:${i}`, wanted || 1];
			const options = mixedOptions(this.rules, from);
			const picked = this.decisions.choose({id, type: "pick", labelKey: "choice.skillToolLanguage", params: {count}, count, options, origin});
			for (const value of picked) {
				const [kind, name] = value.split(/:(.+)/);
				this.proficiencies.grant(kind, name, {id, origin});
			}
		});
	}

	/** Expertise: a named skill, or a number of skills that the player chooses among the proficient ones. */
	#addExpertise (alternatives, idPrefix, origin) {
		const def = {id: `${idPrefix}:expertise:alt`, labelKey: "choice.expertise.alt", origin};
		const grant = this.#oneOf(alternatives, def, a => describeProfObject(a) || "\u2014");
		if (!grant) return;
		if (grant.anyProficientSkill) this.proficiencies.expertise.push({count: Number(grant.anyProficientSkill) || 1, origin});
		for (const [name, value] of Object.entries(grant)) if (value === true) this.proficiencies.addSkill(name, 2);
	}

	/** Resistances or immunities: names, or Choices between names. */
	#addDefenses (kind, list, idPrefix, origin) {
		if (!Array.isArray(list)) return;
		list.forEach((entry, i) => {
			if (typeof entry === "string") this.values.addDefense(kind, entry);
			else if (entry?.choose?.from) {
				const count = entry.choose.count || 1;
				const options = entry.choose.from.map(x => ({value: lc(x), label: displayName(x)}));
				const id = `${idPrefix}:resist:${i}`;
				const picked = this.decisions.choose({id, type: "pick", labelKey: "choice.resistance", count, params: {count}, origin, options});
				for (const value of picked) this.values.addDefense(kind, value);
			}
		});
	}
}

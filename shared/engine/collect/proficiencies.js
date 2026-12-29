// The proficiencies of a character, and where each skill, tool and language comes from.
import {gainKey, givesGain} from "../gains.js";

const lc = s => String(s ?? "").toLowerCase();
const WEAPON_CATEGORIES = ["simple", "martial", "firearms"];

export class Proficiencies {
	/** @param {{rules: import("./rules.js").Rules}} collectors */
	constructor ({rules}) {
		this.rules = rules;
		this.skills = new Map(); // skill -> 1, or 2 with Expertise
		this.saves = new Set();
		this.armor = new Set();
		this.weapons = new Set(); // the categories
		this.weaponNames = new Set(); // in lower case without an "s" at the end
		this.weaponFilters = []; // from `readWeaponFilter`
		this.tools = new Set();
		this.languages = new Set();
		this.expertise = []; // {count, origin}: skills that the player still picks for Expertise
		this.sources = new Map(); // "language:elvish" -> [{id, origin}]
	}

	/**
	 * Adds a proficiency. `kind`: skill | language | tool | weapon | armor | save. `from` tells where a skill, a tool or a
	 * language comes from: {id, origin}, with the id of the Choice, if one gives it.
	 */
	grant (kind, value, from) {
		const name = lc(String(value).split("|")[0]);
		switch (kind) {
			case "skill":
				this.#addSource(`skill:${this.rules.skills.find(name) || name}`, from);
				this.addSkill(name);
				break;
			case "tool":
				this.#addSource(`tool:${name}`, from);
				this.tools.add(name);
				break;
			case "language":
				this.#addSource(`language:${name}`, from);
				this.languages.add(name);
				break;
			case "armor":
				this.armor.add(name === "shields" ? "shield" : name);
				break;
			case "save":
				if (this.rules.abilities.includes(name)) this.saves.add(name);
				break;
			case "weapon":
				if (WEAPON_CATEGORIES.includes(name)) this.weapons.add(name);
				else this.weaponNames.add(name.replace(/s$/, ""));
				break;
			default:
				break;
		}
	}

	/** The higher level counts. */
	addSkill (name, level = 1) {
		const skill = this.rules.skills.find(name);
		if (skill) this.skills.set(skill, Math.max(this.skills.get(skill) || 0, level));
	}

	/** Adds what an entry of FEATURE_PROFICIENCIES gives. */
	grantRule ({armor = [], weapons = [], weaponNames = [], tools = [], skills = [], expertise = []}) {
		for (const name of armor) this.grant("armor", name);
		for (const name of weapons) this.grant("weapon", name);
		for (const name of weaponNames) this.weaponNames.add(lc(name));
		for (const name of tools) this.grant("tool", name);
		for (const name of skills) this.grant("skill", name);
		for (const name of expertise) this.addSkill(name, 2);
	}

	#addSource (key, from = {}) {
		if (!this.sources.has(key)) this.sources.set(key, []);
		this.sources.get(key).push(from);
	}

	/**
	 * Marks in each Choice of skills, tools and languages what the character has from somewhere else. `known` has the
	 * options that would give nothing new. `twice` has those that are an Answer already. Both: [{value, origin}]. A
	 * Choice with too few other options has no marks, so the player can still answer it.
	 */
	markKnown (choices) {
		const place = new Map(choices.map((c, i) => [c.id, i]));
		choices.forEach((choice, i) => {
			if (choice.type !== "pick" || !givesGain(choice)) return;
			const marks = this.#fromElsewhere(choice);
			const known = marks.filter(({value}) => !choice.value.includes(value))
				.map(({value, from}) => ({value, origin: from[0].origin || null}));
			// Of two Choices with the same Answer, the later one is the one to change.
			const twice = marks.filter(({value}) => choice.value.includes(value))
				.map(({value, from}) => ({value, first: from.find(source => !source.id || place.get(source.id) < i)}))
				.filter(({first}) => first)
				.map(({value, first}) => ({value, origin: first.origin || null}));
			if (known.length) choice.known = known;
			if (twice.length) choice.twice = twice;
		});
	}

	/** The options of a Choice that come from somewhere else too: [{value, from}]. */
	#fromElsewhere (choice) {
		const found = choice.options.map(({value}) => {
			const sources = this.sources.get(gainKey(choice, value)) || [];
			return {value, from: sources.filter(source => source.id !== choice.id)};
		}).filter(({from}) => from.length);
		const hasEnough = choice.options.length - found.length >= (choice.count || 1);
		return hasEnough ? found : found.filter(({value}) => choice.given?.includes(value));
	}
}

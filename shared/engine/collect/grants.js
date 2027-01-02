// What an entry of the data gives in its fields: proficiencies, Expertise, resistances, immunities and senses. Species,
// backgrounds, feats, optional features and features of classes have the same fields.
import {displayName, slug, lc} from "../../util.js";
import {ruleNames, isWeapon} from "../items.js";
import {EXPERTISE_FEATURES, matchesRuleOfOwner} from "../curated.js";
import {fixedValues} from "../fixed-values.js";
import {otherLanguages} from "../other-languages.js";
import {textProficiencies} from "../text-proficiencies.js";
import {describeProfObject} from "../proficiency-words.js";
import {readWeaponFilter} from "../weapon-proficiency.js";
import {grantChoice, mixedOptions, skillOptions} from "./proficiency-options.js";

/** The kinds of proficiency and their field, in the order of their Decisions. */
const PROFICIENCIES = [
	["skill", "skillProficiencies"], ["language", "languageProficiencies"], ["tool", "toolProficiencies"],
	["weapon", "weaponProficiencies"], ["armor", "armorProficiencies"], ["save", "savingThrowProficiencies"],
];
/** The label of a Choice between exactly these kinds. Any other Choice between kinds names all three. */
const MIXED_LABELS = new Map([
	["anySkill,anyTool", "choice.skillTool"], ["anyLanguage,anyTool", "choice.toolLanguage"], ["anyLanguage,anySkill", "choice.skillLanguage"],
]);
/** The kinds of the field `skillToolLanguageProficiencies`. */
const MIXED_KINDS = ["skill", "tool", "language"];
/** The fields with defenses, and the part of the id of their Decisions. */
const DEFENSES = [["resist", ""], ["immune", ":imm"], ["vulnerable", ":vuln"], ["conditionImmune", ":cimm"]];
/** Keys of a grant that are no name of a proficiency. */
const NO_NAMES = ["any", "anySkill", "other"];
/** The longest name that a player can write for a language. */
const LANGUAGE_NAME_LENGTH = 40;

/** The ids of the Decisions of one text. Each kind that the app learned to read later has its own numbers, so old Answers stay. */
function textIds (idPrefix) {
	const next = {text: 0, textLanguage: 0, textPick: 0};
	return (kind, isPicked) => {
		const field = isPicked ? "textPick" : "text";
		const group = kind === "language" ? "textLanguage" : field;
		return `${idPrefix}:${group}${next[group]++}`;
	};
}

export class Grants {
	/** The collectors that it fills: `decisions`, `proficiencies` and `values` (LastingValues). */
	constructor ({rules, decisions, proficiencies, values}) {
		Object.assign(this, {rules, decisions, proficiencies, values});
	}

	/** Adds all that the entry gives. `idPrefix` starts the ids of its Decisions. */
	add (ent, idPrefix, origin) {
		for (const [kind, field] of PROFICIENCIES) {
			const others = kind === "language" ? () => otherLanguages(ent) : undefined;
			this.addProficiencies(kind, ent[field], idPrefix, origin, {others});
		}
		this.#addMixed(ent.skillToolLanguageProficiencies, idPrefix, origin);
		this.#addExpertise(ent.expertise, idPrefix, origin);
		for (const [kind, idPart] of DEFENSES) this.#addDefenses(kind, ent, `${idPrefix}${idPart}`, origin);
		this.values.addSensesOf(ent);
	}

	/**
	 * Adds one field with proficiencies: a list of alternatives, of which the player takes one.
	 * `kind`: skill | language | tool | weapon | armor | save. `isFirstClass`: the skills are the ones of a new character
	 * from its class. `optional`: the Decision is never open. `others` reads the names of the "other" languages.
	 */
	addProficiencies (kind, alternatives, idPrefix, origin, {isFirstClass = false, optional = false, others = () => []} = {}) {
		const grant = this.decisions.chooseOneOf(alternatives, {id: `${idPrefix}:${kind}:alt`, labelKey: `choice.${kind}.alt`, origin},
			alternative => describeProfObject(alternative, kind));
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
				const def = {id, origin, ...choice, ...(optional ? {optional} : {})};
				if (kind === "language" && choice.options.some(o => o.value === "other")) this.#chooseWithOther(def, others());
				else this.#choose(kind, def);
			} else if (kind === "language" && key === "other" && value) this.#addOtherLanguages(others(), `${idPrefix}:${kind}`, origin);
			else if (kind === "weapon" && key === "all" && value?.fromFilter) this.#addWeapons(value.fromFilter, origin);
			else if (!NO_NAMES.includes(key) && (value === true || typeof value === "number")) {
				this.#addNamed(kind, key, `${idPrefix}:${kind}`, origin, swaps);
			}
		}
	}

	/**
	 * Adds the proficiencies that stand only in the text of a feature. A field of the data counts first. `cls` is the class
	 * of the feature. `fields` is the entry with all fields that count, when more than the data has filled them.
	 */
	addFromText (ent, idPrefix, origin, cls, fields = ent) {
		const {grants, expertise, anyExpertise} = textProficiencies(ent);
		const isMixed = kind => MIXED_KINDS.includes(kind) && fields.skillToolLanguageProficiencies?.length;
		const hasField = kind => isMixed(kind) || PROFICIENCIES.some(([k, field]) => k === kind && fields[field]?.length);
		const isInExpertisePool = EXPERTISE_FEATURES.some(rule => rule.grantsProficiency && lc(rule.feature) === lc(ent.name));
		const idOf = textIds(idPrefix);
		grants.forEach(({kind, grant, instead, isPicked, spoken, expertIfKnown, orExpertise}) => {
			if (kind === "mixed") {
				if (!hasField("skill") && !hasField("tool")) this.#addMixed([{choose: [grant]}], `${idPrefix}:text`, origin);
				return;
			}
			const id = idOf(kind, isPicked);
			if (orExpertise && hasField(kind)) this.#addExpertiseOfSecond(grant.choose.from, idPrefix);
			if (hasField(kind) || (kind === "skill" && isInExpertisePool)) return;
			if (kind === "weaponName") {
				this.#addWeaponNames(grant, origin);
				return;
			}
			if (orExpertise) {
				this.#addSkillOrExpertise(grant.choose.from, id, origin);
				return;
			}
			if (expertIfKnown) this.#addExpertiseIfKnown(kind, grant);
			const known = instead ? Object.keys(grant).filter(name => this.proficiencies.has(kind, name)) : [];
			const isNew = ([name]) => !known.includes(name);
			this.addProficiencies(kind, [this.#usualGrant(kind, Object.fromEntries(Object.entries(grant).filter(isNew)), {cls, spoken})], id, origin);
			known.forEach((_, n) => this.addProficiencies(kind, [this.#usualGrant(kind, instead, {cls})], n ? `${id}:${n}` : id, origin));
		});
		if (fields.expertise?.length) return;
		for (const name of expertise) this.proficiencies.addExpertise(name);
		const about = {name: ent.name, cls: lc(cls?.name), ruleset: this.rules.ruleset, origin: "class", feature: {ref: ent}};
		const isInTable = EXPERTISE_FEATURES.some(rule => matchesRuleOfOwner(rule, about));
		if (anyExpertise && !isInTable) this.proficiencies.expertise.push({count: anyExpertise, origin});
	}

	/** Expertise in what the character is proficient in before this text gives it. */
	#addExpertiseIfKnown (kind, grant) {
		for (const name of Object.keys(grant).filter(one => this.proficiencies.has(kind, one))) this.proficiencies.addExpertise(name);
	}

	/** The data has the pick of the skill, and only the text has the Expertise for a skill that the character has already. */
	#addExpertiseOfSecond (from, idPrefix) {
		const isTwice = name => {
			const sources = this.proficiencies.sources.get(`skill:${name}`) || [];
			return sources.length > 1 && sources.at(-1)?.id?.startsWith(`${idPrefix}:`);
		};
		for (const name of from.filter(isTwice)) this.proficiencies.addExpertise(name);
	}

	/** One skill of a list: the character gets the proficiency, or Expertise when it has the proficiency already. */
	#addSkillOrExpertise (from, id, origin) {
		const known = from.filter(name => this.proficiencies.has("skill", name));
		const options = skillOptions(this.rules, from);
		const picked = this.decisions.choose({id: `${id}:skill:0`, type: "pick", labelKey: "choice.skills", params: {count: 1}, count: 1, options, origin});
		for (const name of picked) {
			if (known.includes(name)) this.proficiencies.addExpertise(name);
			else this.proficiencies.grant("skill", name, {id: `${id}:skill:0`, origin});
		}
	}

	/** The proficiencies from the text of an item. A choice stays text: the character can put the item away. */
	addFromItem (grants, origin) {
		for (const {kind, grant, spoken} of grants.filter(one => !one.grant.choose && !one.grant.ofClass)) {
			if (kind === "weaponName") this.#addWeaponNames(grant, origin);
			else this.addProficiencies(kind, [this.#usualGrant(kind, grant, {spoken})], "item", origin);
		}
	}

	/** Resistances to damage types that the text lets the player choose for good. A field of the data counts first. */
	addResistanceFromText (ent, idPrefix, origin) {
		const choice = fixedValues(ent).resistSomeOf;
		if (choice && !ent.resist?.length) this.#addDefenses("resist", {name: ent.name, resist: [{choose: choice}]}, `${idPrefix}:text`, origin);
	}

	/** The part of a grant of languages that the data knows. "You know Old Oak" can also be about a tree, and `spoken` are no trees. */
	#knownLanguages (grant, spoken = []) {
		const names = new Set([...spoken, ...[...this.rules.idx.languages.values()].flatMap(({name, dialects = []}) => [name, ...dialects].map(lc))]);
		if (grant.choose) return {choose: {...grant.choose, from: grant.choose.from.filter(name => names.has(name))}};
		return Object.fromEntries(Object.entries(grant).filter(([name, value]) => value !== true || names.has(name)));
	}

	/** The grant of a text in the form of the data: with the skills of a class, and without the saving throws that are known. */
	#usualGrant (kind, grant, {cls, spoken}) {
		if (grant.ofClass) return this.#skillsOfClass(grant, cls);
		if (kind === "language") return this.#knownLanguages(grant, spoken);
		if (kind !== "save" || !grant.choose) return grant;
		const from = grant.choose.from.filter(name => !this.proficiencies.has("save", name));
		return from.length ? {choose: {...grant.choose, from}} : {};
	}

	/** "Skills available to Fighters": the list of the class of the feature, or of another class with this name. */
	#skillsOfClass ({ofClass, count, also}, cls) {
		const isNamed = entry => lc(entry?.name) === ofClass;
		const named = isNamed(cls) ? cls : [...this.rules.idx.classes.values()].find(isNamed);
		const from = named?.startingProficiencies?.skills?.[0]?.choose?.from;
		return from ? {choose: {from: [...new Set([...from, ...(also ? [also] : [])])], count}} : {any: count};
	}

	/** The names that are weapons of the data. */
	#addWeaponNames (names, origin) {
		for (const name of Object.keys(names)) {
			const one = name.replace(/s$/, "");
			const isNamed = item => ruleNames(item).some(own => own === name || own === one);
			const isKnown = [...this.rules.idx.baseitems.values()].some(item => isWeapon(item) && isNamed(item));
			// "Advanced weapons" are a group of their own book, and a cannon is an item that is no weapon in the data.
			const isGroup = / weapons$/.test(name) || [...this.rules.idx.items.values()].some(isNamed);
			if (isKnown || isGroup || ["firearms", "cannons"].includes(name)) this.proficiencies.grant("weapon", name, {origin});
		}
	}

	/** Opens a Choice and adds what the player picked. */
	#choose (kind, {id, origin, count, ...def}) {
		const picked = this.decisions.choose({id, type: "pick", params: {count}, count, origin, ...def});
		for (const name of picked) this.proficiencies.grant(kind, name, {id, origin});
		return picked;
	}

	/** The languages of a field "other": their names from the text, else the one that the player writes. */
	#addOtherLanguages (names, idStart, origin) {
		if (!names.length) return this.#addOwnLanguage(`${idStart}:name`, origin);
		for (const name of names) this.proficiencies.grant("language", name, {origin});
	}

	/** A Choice with the option "other": it shows the names from the text, and takes the old Answer "other" for the first. */
	#chooseWithOther ({count, id, origin, options, ...def}, names) {
		const isListed = name => options.some(o => o.value === lc(name));
		const read = names.filter(name => !isListed(name)).map((name, i) => ({value: lc(name), label: name, ...(i ? {} : {was: ["other"]})}));
		const unread = {value: "other", label: "Another language", labelKey: "choice.otherLanguage"};
		const all = options.flatMap(o => (o.value !== "other" ? [o] : read.length ? read : [unread]));
		const picked = this.decisions.choose({...def, id, type: "pick", params: {count}, count, origin, options: all});
		for (const name of picked) {
			if (name === "other") this.#addOwnLanguage(`${id}:name`, origin);
			else this.proficiencies.grant("language", name, {id, origin});
		}
	}

	/** A language without a readable name: the player can write it. */
	#addOwnLanguage (id, origin) {
		const def = {id, type: "name", labelKey: "choice.languageName", origin, maxLength: LANGUAGE_NAME_LENGTH, optional: true};
		const written = String(this.decisions.choose(def) ?? "").replaceAll("|", " ").trim();
		this.proficiencies.grant("language", written || `another language (${origin.name})`, {id, origin});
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
			const isSkillOrTool = (from || []).every(name => !["anySkill", "anyLanguage"].includes(name));
			const labelKey = MIXED_LABELS.get([...(from || [])].sort().join()) || (isSkillOrTool ? "choice.skillTool" : "choice.skillToolLanguage");
			const picked = this.decisions.choose({id, type: "pick", labelKey, params: {count}, count, options, origin});
			for (const value of picked) {
				const [kind, name] = value.split(/:(.+)/);
				this.proficiencies.grant(kind, name, {id, origin});
			}
		});
	}

	/** Expertise: a named skill, or a number of skills that the player chooses among the proficient ones. */
	#addExpertise (alternatives, idPrefix, origin) {
		const def = {id: `${idPrefix}:expertise:alt`, labelKey: "choice.expertise.alt", origin};
		const grant = this.decisions.chooseOneOf(alternatives, def, a => describeProfObject(a) || "\u2014");
		if (!grant) return;
		if (grant.anyProficientSkill) this.proficiencies.expertise.push({count: Number(grant.anyProficientSkill) || 1, origin});
		for (const [name, value] of Object.entries(grant)) if (value === true) this.proficiencies.addExpertise(name);
	}

	/** The defenses of one kind: names, or Choices between names. */
	#addDefenses (kind, {name, [kind]: list}, idPrefix, origin) {
		if (!Array.isArray(list)) return;
		list.forEach((entry, i) => {
			if (typeof entry === "string") this.values.addDefense(kind, entry, name);
			else if (entry?.choose?.from) {
				const count = entry.choose.count || 1;
				const options = entry.choose.from.map(x => ({value: lc(x), label: displayName(x)}));
				const id = `${idPrefix}:resist:${i}`;
				const picked = this.decisions.choose({id, type: "pick", labelKey: "choice.resistance", count, params: {count}, origin, options});
				for (const value of picked) this.values.addDefense(kind, value, name);
			}
		});
	}
}

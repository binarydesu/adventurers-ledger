// The resistances, immunities, senses and speeds that a character always has, and the effects that only a text gives.
import {DEFENSE_KINDS} from "../own-defenses.js";
import {fixedValues} from "../fixed-values.js";
import {moreSpeedFrom} from "../hit-damage.js";
import {naturalArmor} from "../natural-armor.js";
import {lc} from "../../util.js";

const SPEED_KINDS = ["walk", "burrow", "climb", "fly", "swim"];

/** The rules of a species without the bonus to the armor class, which natural-armor.js reads. */
const withoutArmorClass = rules => rules.filter(rule => !rule.ac);

export class LastingValues {
	/** `modes` is the ModePicks of the character. */
	constructor ({modes}) {
		this.modes = modes;
		this.resist = new Set();
		this.immune = new Set();
		this.vulnerable = new Set();
		this.conditionImmune = new Set();
		this.defenseNames = new Map(); // "resist:fire" -> the names of what gives it
		this.senses = new Map(); // name -> feet
		this.speciesDefenses = new Map(); // as defenseNames, with what the species gives
		this.speciesSenses = new Set(); // the names of the senses that the species gives
		this.speed = {walk: 30}; // of the species: feet, or "walk" for one as fast as walking
		this.raising = new Set(); // the names of what makes its resistances immunities for a character that has them already
		this.textSpeeds = []; // {mode, feet} from the text of class features. `feet` null: equal to the walking speed.
		this.textEffects = []; // {name, rules, armorClass?, unarmed?, classKey?, isSpecies?} that a feature has only in its text
		this.readTexts = new Set(); // the entries whose text has given its values
	}

	/** `kind` is one of DEFENSE_KINDS. `from` is the name of what gives it. One from the player by hand has none. */
	addDefense (kind, value, from) {
		this[kind].add(lc(value));
		const key = `${kind}:${lc(value)}`;
		const names = this.defenseNames.get(key) || new Set();
		if (from) names.add(from);
		this.defenseNames.set(key, names);
	}

	/** The names of what gives a defense, without the ones that the player added by hand. */
	sourcesOf (kind, value) {
		return [...(this.defenseNames.get(`${kind}:${lc(value)}`) || [])];
	}

	/** The sources of all defenses: {[kind]: {[value]: names}}. */
	allSources () {
		const ofKind = kind => Object.fromEntries([...this[kind]].map(value => [value, this.sourcesOf(kind, value)]));
		return Object.fromEntries(DEFENSE_KINDS.map(kind => [kind, ofKind(kind)]));
	}

	/** "If you already have this resistance, you gain immunity instead". Call it when all defenses are there. */
	raiseDefenses () {
		for (const name of this.raising) {
			const twice = [...this.resist].filter(value => this.sourcesOf("resist", value).length > 1 && this.sourcesOf("resist", value).includes(name));
			for (const value of twice) this.addDefense("immune", value, name);
		}
	}

	/** A sense that comes several times has its widest range. */
	addSense (name, feet) {
		this.senses.set(name, Math.max(this.senses.get(name) || 0, feet));
	}

	/** The senses in the fields of an entry of the data. */
	addSensesOf ({darkvision, blindsight, senses, bonusSenses}) {
		if (darkvision) this.addSense("darkvision", Number(darkvision) || 0);
		if (blindsight) this.addSense("blindsight", Number(blindsight) || 0);
		const numbersOf = list => (list || []).flatMap(s => Object.entries(s || {})).filter(([, feet]) => typeof feet === "number");
		for (const [name, feet] of numbersOf(senses)) this.addSense(lc(name), feet);
		// "The range of your darkvision increases by 60 feet": a range that the character does not have starts at 0.
		for (const [name, feet] of numbersOf(bonusSenses)) this.senses.set(lc(name), (this.senses.get(lc(name)) || 0) + feet);
	}

	/** Keeps which senses are the ones of the species. The text of a feature can ask for it. */
	closeSpecies () {
		this.speciesSenses = new Set(this.senses.keys());
		this.speciesDefenses = new Map([...this.defenseNames].map(([key, names]) => [key, new Set(names)]));
	}

	/**
	 * The character takes the form of a creature: the senses and the speeds of the body are gone. Without `keepsSpecies`, so is
	 * what the species gives.
	 */
	leaveBody ({keepsSpecies}) {
		this.senses.clear();
		this.speciesSenses = new Set();
		if (keepsSpecies) return;
		this.textEffects = this.textEffects.filter(({isSpecies}) => !isSpecies);
		for (const [key, names] of this.speciesDefenses) {
			const left = new Set([...this.defenseNames.get(key)].filter(name => !names.has(name)));
			this.defenseNames.set(key, left);
			const [kind, value] = key.split(/:(.*)/s);
			if (!left.size) this[kind].delete(value);
		}
	}

	/** The speeds of the form. A walking speed of 0 stays, for example for a fish. */
	setBody (speed) {
		this.speed = {...speed, walk: speed.walk || 0};
	}

	/** The field `speed` of a species: a number, or an object with feet for each kind. */
	setSpeeds (speed) {
		if (typeof speed === "number") this.speed = {walk: speed};
		else if (speed && typeof speed === "object") {
			this.speed = {};
			for (const [kind, value] of Object.entries(speed)) {
				if (!SPEED_KINDS.includes(kind)) continue; // `canHover` is no speed
				if (typeof value === "number") this.speed[kind] = value;
				else if (value === true) this.speed[kind] = "walk";
				else if (value?.number) this.speed[kind] = value.number;
			}
			if (!this.speed.walk) this.speed.walk = 30;
		}
	}

	setWalk (feet) {
		this.speed.walk = feet;
	}

	/** A speed of a kind that is as fast as walking, unless the species gives a number for it. */
	addSpeedLikeWalking (kind) {
		if (typeof this.speed[kind] !== "number") this.speed[kind] = "walk";
	}

	/** What an optional feature gives only in its text: rules like the ones of curated.js, an armor class, unarmed strikes. */
	addTextEffect (name, {rules, armorClass, unarmed}) {
		if (!rules && !armorClass && !unarmed) return;
		this.textEffects.push({name, rules: rules || [], armorClass: armorClass || null, unarmed: unarmed || null});
	}

	/** Resistances, immunities, senses and speeds that stand only in the text of an entry. A field of the data counts first. */
	addFromText (ent, classKey, {isSpecies = false} = {}) {
		if (this.readTexts.has(ent)) return;
		this.readTexts.add(ent);
		// With a pick, the text of a Mode counts without its other options.
		const picked = this.modes.pickedIn(ent, classKey);
		const option = picked?.parts.blocks.get(picked.mode.value);
		if (option) this.addFromText(option, classKey, {isSpecies});
		const source = picked ? picked.parts.common : ent;

		const {senses, speeds, walk, rules, armorClass, isRaised, ...defenses} = fixedValues(source);
		this.#raiseSpeed(moreSpeedFrom(source));
		if (isRaised) this.raising.add(source.name || ent.name);
		for (const kind of DEFENSE_KINDS.filter(field => !source[field]?.length)) {
			for (const value of defenses[kind]) this.addDefense(kind, value, source.name || ent.name);
		}
		if (!source.senses?.length && !source.bonusSenses?.length) {
			for (const sense of senses.filter(s => !source[s.sense])) this.#addTextSense(sense);
		}
		this.textSpeeds.push(...speeds);
		if (isSpecies) this.#addArmor(source, true);
		const all = [...(walk ? [{speed: walk}] : []), ...(isSpecies ? withoutArmorClass(rules) : rules)];
		if (all.length || armorClass) this.textEffects.push({name: source.name, rules: all, armorClass, classKey, ...(isSpecies ? {isSpecies} : {})});
	}

	/** A later feature raises the bonus to the speed that an earlier one gives. */
	#raiseSpeed (faster) {
		if (!faster) return;
		const raised = rule => (Number.isInteger(rule.speed) ? {...rule, speed: Math.max(rule.speed, faster.feet)} : rule);
		this.textEffects = this.textEffects.map(one => (lc(one.name) === faster.of ? {...one, rules: one.rules.map(raised)} : one));
	}

	/** What an active item gives only in its text, see `itemValues`. */
	addFromItem (name, {senses, speeds, rules, armorClass}) {
		for (const sense of senses) this.#addTextSense(sense);
		this.textSpeeds.push(...speeds);
		if (rules.length || armorClass) this.textEffects.push({name, rules, armorClass});
	}

	/** Bonuses and defenses that stand only in the text of a trait of the species. A field of the data counts first. */
	addTraitText (trait, species) {
		this.#addArmor(trait);
		const {rules: all, senses, speeds, ...values} = fixedValues(trait);
		const rules = withoutArmorClass(all);
		for (const kind of DEFENSE_KINDS.filter(field => !species[field]?.length)) {
			for (const type of values[kind]) this.addDefense(kind, type, trait.name);
		}
		if (!species.senses?.length && !species.bonusSenses?.length) {
			for (const sense of senses.filter(one => !species[one.sense])) this.#addTextSense(sense);
		}
		this.textSpeeds.push(...speeds.filter(({mode}) => !species.speed?.[mode]));
		if (rules.length) this.textEffects.push({name: trait.name, rules, isSpecies: true});
	}

	#addArmor (trait, isOption) {
		const {rules, armorClass} = naturalArmor(trait, isOption);
		if (rules.length || armorClass) this.textEffects.push({name: trait.name, rules, armorClass, isSpecies: true});
	}

	/**
	 * `more` makes a sense wider that the character has, or that its species gives (`ofSpecies`). Else `feet` counts. One with
	 * `isRaise` gives nothing to a character without the sense.
	 */
	#addTextSense ({sense, feet, more, ofSpecies, isRaise}) {
		const has = this.senses.get(sense) || 0;
		if (isRaise && !has) return;
		const isWider = more && has && (!ofSpecies || this.speciesSenses.has(sense));
		if (isWider) this.senses.set(sense, has + more);
		else this.addSense(sense, feet);
	}
}

// Optional features: the Pools that offer them, what each one gives, and how often the character has it.
import {isInfusion} from "../infused-items.js";
import {entKey, lc, progressionAt, slug, stripTags} from "../../util.js";
import {optionTimes, picksOf, pickId, pickName} from "../option-picks.js";
import {comesFromOption} from "../origins.js";
import {chosenIncrease, scoreIncreases} from "../score-texts.js";
import {entriesByPick, textGrants} from "../text-grants.js";
import {chooseNamedOptions} from "./trait-choices.js";

/** How many entries the player can add for what the DM gives. */
const EXTRA_LIMIT = 40;
/** The level for the feats that the DM gives. They have no level of their own. */
const EXTRA_LEVEL = 20;

/** The mutagens of the Blood Hunter, in all its versions: the player learns the formula, and the effect starts with a drink. */
const isMutagen = of => (of.featureType || []).some(type => /^(?:mutagen|mtgn|llabh:m)$/i.test(type));

const STAGE_OF = /\bStage (\d) of the (.{3,60}? Transformation)\b/;
/** "Stage 2 of the Seraph Transformation" among the prerequisites of an option, as {transformation: {name, stage}}. */
function transformationOf ({prerequisite}) {
	const needs = Array.isArray(prerequisite) ? prerequisite.map(one => STAGE_OF.exec(stripTags(String(one?.other ?? "")))).find(Boolean) : null;
	return needs ? {transformation: {name: needs[2], stage: Number(needs[1])}} : {};
}

const byLabel = (a, b) => a.label.localeCompare(b.label);

export class OptionalFeatures {
	/** It opens Decisions and Pools, and it fills all other collectors. `featQueue` and `optionPools` are read later. */
	constructor ({rules, notes, decisions, features, spells, increases, grants, favored, values, featQueue, optionPools}) {
		Object.assign(this, {rules, notes, decisions, features, spells, increases, grants, favored, values, featQueue, optionPools});
		this.taken = new Map(); // key of an optional feature -> how often the character has it
		this.firstPicks = new Map(); // key -> the feature of its first pick
		this.pools = []; // {decision, picks}: the Pools of the rules with the entries of the data that the player took
	}

	/** Whether the character can take an optional feature one more time. */
	#canTake (key) {
		return !this.taken.has(key) || this.taken.get(key) < optionTimes(this.rules.idx.optionalfeatures.get(key));
	}

	/**
	 * Counts one more pick of an optional feature: 1 for the first, and more where the text lets the player take it
	 * again. 0 when the character has it already. Then it counts once, and a note names it.
	 */
	#countPick (of, key) {
		const pick = (this.taken.get(key) || 0) + 1;
		if (pick > optionTimes(of)) {
			this.notes.addData(of.name, "twice", "featureType");
			return 0;
		}
		this.taken.set(key, pick);
		return pick;
	}

	/** The optional features that `isWanted` takes and that the sources and the rules year allow. */
	#find (isWanted) {
		const {idx, allowsSource, fits} = this.rules;
		return [...idx.optionalfeatures.values()].filter(of => isWanted(of) && allowsSource(of.source) && fits(of, "optionalfeature"));
	}

	/**
	 * The options of a Pool for one optional feature. `stored` are the values of this Pool. After a pick, the Pool offers
	 * the feature once more, up to `times`: "key*2" is its second pick in this Pool.
	 */
	#offers (of, stored, times) {
		const key = entKey(of.name, of.source);
		const offers = [];
		for (let pick = 1; pick === 1 || (pick <= times && stored.includes(pickId(key, pick - 1))); pick++) {
			offers.push({value: pickId(key, pick), label: pickName(of.name, pick), source: of.source, entity: {kind: "optionalfeature", key}});
		}
		return offers;
	}

	/** The options for the traits of a species. A trait whose text has an effect for a further pick can come again. */
	traitOptions (types, stored) {
		const traits = this.#find(of => (of.featureType || []).some(type => types.includes(String(type).toLowerCase())));
		return traits.flatMap(of => this.#offers(of, stored, textGrants(of).times)).sort(byLabel);
	}

	/** Adds a trait of a species. `key` and `pick` come from `picksOf`. */
	addTrait ({key, pick}, idPrefix, origin) {
		const of = this.rules.idx.optionalfeatures.get(key);
		this.taken.set(key, pick);
		// The Decisions of a trait name the trait, not only the species.
		const own = {...origin, feature: pickName(of.name, pick)};
		this.#gain(of, idPrefix, own, {optionalfeature: true, speciesTrait: true}, pick);
	}

	/** Reads each Pool once. An option that the character has from another Pool stays an Answer, but it counts once. */
	readPools () {
		for (let pool = this.optionPools.next(); pool; pool = this.optionPools.next()) {
			const {id, name, types, limit, origin} = pool;
			const options = this.#poolOptions(pool);
			// A table can name a kind of options that the data does not have.
			if (pool.isFromTable && !options.length) continue;
			const shown = {id, kind: "optionalfeature", labelKey: "pool.optionalfeature", params: {name}, origin, types};
			const value = this.decisions.addPool({...shown, limit, options});
			const picks = this.#picks(options, value);
			this.pools.push({decision: this.decisions.pools.at(-1), picks: picks.map(({of}) => of)});
			for (const {of, key} of picks) {
				const pick = this.#countPick(of, key);
				if (!pick) continue;
				const own = {type: "optionalfeature", name: pickName(of.name, pick), pool: name, from: origin};
				this.#gain(of, `optf:${slug(pickId(key, pick))}`, own, {optionalfeature: true}, pick);
			}
		}
	}

	#poolOptions ({id, types, origin}) {
		const stored = this.decisions.storedPool(id);
		const options = [];
		// Links in a text write the types also in small letters.
		const wanted = types.map(lc);
		for (const of of this.#find(({featureType}) => (featureType || []).some(type => wanted.includes(lc(type))))) {
			const key = entKey(of.name, of.source);
			const isStored = stored.includes(key);
			// A Pool that exists only through an option does not offer this option.
			if (!this.#canTake(key) && comesFromOption(origin, of.name)) {
				if (isStored) this.#countPick(of, key);
				continue;
			}
			options.push(...this.#offers(of, stored, isStored ? optionTimes(of) : 1));
		}
		return options.sort(byLabel);
	}

	/** The picks of a Pool, with the entry of the data in `of`. */
	#picks (options, values) {
		return picksOf(options, values).map(pick => ({...pick, of: this.rules.idx.optionalfeatures.get(pick.key)}));
	}

	/**
	 * What the DM gives outside of the rules for a level: a boon, a transformation, a milestone, a feat. Many
	 * books have option lists that no class opens. The player adds the entry here, and it works like every other one.
	 */
	readExtras () {
		const from = {type: "extra"};
		const extras = this.#openExtras("extra:options", "pool.extraOptions", "optionalfeature", stored => this.#extraOptions(stored));
		for (const {of, key, value} of this.#picks(extras.options, extras.values)) {
			const pick = this.#countPick(of, key);
			const own = {type: "optionalfeature", name: pickName(of.name, pick), from};
			if (pick) this.#gain(of, `extra:${slug(value)}`, own, {optionalfeature: true}, pick);
		}
		const feats = this.#openExtras("extra:feats", "pool.extraFeats", "feat", () => this.featQueue.optionsFor(null, EXTRA_LEVEL));
		for (const key of feats.values) this.featQueue.add({key, originId: `extra:${slug(key)}`, origin: from, level: EXTRA_LEVEL});
	}

	/**
	 * Registers a Pool for the DM and returns its {options, values} at this moment. The list is long, so the Pool makes it
	 * only when somebody reads it. A Pool that comes later can take an option, so the Pool then makes it again.
	 */
	#openExtras (id, labelKey, kind, listOptions) {
		const stored = [...new Set(this.decisions.storedPool(id))].slice(0, EXTRA_LIMIT);
		const options = stored.length ? listOptions(stored) : [];
		const known = new Set(options.map(o => o.value));
		const values = stored.filter(value => known.has(value));
		let later = null;
		this.decisions.pools.push({
			id, kind, labelKey, limit: EXTRA_LIMIT, optional: true, value: values, origin: {type: "extra"},
			get options () {
				later ||= listOptions(stored);
				return later;
			},
		});
		return {options, values};
	}

	#extraOptions (stored) {
		const offers = this.#find(() => true).flatMap(of => {
			const isStored = stored.includes(entKey(of.name, of.source));
			return this.#offers(of, stored, isStored ? optionTimes(of) : 1);
		});
		return offers.filter(o => stored.includes(o.value) || this.#canTake(o.entity.key)).sort(byLabel);
	}

	/** No Pool offers an option that the character has from another one, except where its text allows one more pick. */
	hideTaken () {
		for (const pool of this.decisions.pools) {
			if (pool.kind !== "optionalfeature" || pool.optional) continue;
			const isFree = (value, key) => pool.value.includes(value) || this.#canTake(key);
			pool.options = pool.options.filter(o => isFree(o.value, o.entity.key));
			if (pool.suggested) pool.suggested = pool.suggested.filter(value => isFree(value, value.split("*")[0]));
		}
	}

	/**
	 * Adds an optional feature with all that it gives. `pick` is 1 for the first time, and more for a feature that the player
	 * takes again. The fields of the data count first. The text counts for the fields that the data leaves empty.
	 */
	#gain (of, idPrefix, origin, extra, pick) {
		const text = textGrants(of);
		// The text can have an effect of its own for a further pick. Then the fields of the data do not count again.
		const isOnlyText = pick > 1 && text.times > 1;
		const fromText = isOnlyText ? text.again : text.first;
		const ent = isOnlyText ? fromText : {...fromText, ...of};
		const key = entKey(of.name, of.source);
		const more = {...extra, ...(isMutagen(of) ? {isForATime: true} : {}), ...(isInfusion(of) ? {isInfusion: true} : {}), ...transformationOf(of)};
		const [onFirst, onFurther] = entriesByPick(of);
		if (pick === 1) {
			const feature = this.features.add({...of, entries: onFirst}, origin, more);
			this.firstPicks.set(key, feature);
			this.favored.add(feature, idPrefix, origin);
			if (!isMutagen(of)) chooseNamedOptions(of, feature, {idPrefix}, this);
		} else if (this.firstPicks.has(key)) this.firstPicks.get(key).entries = onFurther;
		this.spells.add(ent.additionalSpells, idPrefix, origin, {entries: of.entries});
		if (fromText.listSpell && !of.additionalSpells) this.spells.addFromClassList(fromText.listSpell, key, idPrefix, origin);
		if (!isOnlyText) this.increases.add(of.ability || chosenIncrease(of), idPrefix, origin);
		this.grants.add(ent, idPrefix, origin);
		for (const kind of fromText.speeds || []) this.values.addSpeedLikeWalking(kind);
		this.values.addTextEffect(of.name, fromText);
		if (!isOnlyText && !isMutagen(of)) this.#addText(of, idPrefix, origin, {pick, fields: ent});
		if (!isOnlyText) this.#openMore(of, pickId(key, pick), idPrefix, origin);
	}

	/** The values and the proficiencies that a text gives for good, as with a feature of a class. `fields` count first. */
	#addText (of, idPrefix, origin, {pick, fields}) {
		this.grants.addFromText(of, idPrefix, origin, null, fields);
		if (!fields.resist) this.grants.addResistanceFromText(of, idPrefix, origin);
		// The collector reads each entry once, so a further pick with the same effect needs an entry of its own.
		this.values.addFromText(pick > 1 ? {...of} : of);
		for (const {amounts, max} of scoreIncreases(of)) this.increases.addEach(amounts, origin, max);
	}

	/** The Decisions about feats and the Pools that an optional feature opens. A later step reads both. `id` is its `pickId`. */
	#openMore (of, id, idPrefix, origin) {
		const {level, totalLevel} = this.rules;
		const countAt = progression => progressionAt(progression, level);
		this.featQueue.chooseByLevel(of, idPrefix, {...origin, charLevel: level}, totalLevel, countAt);
		// The id has the key and not the place in the list, so an Answer stays with its feature.
		this.optionPools.open(of, `optf|${id}`, level, origin);
	}
}

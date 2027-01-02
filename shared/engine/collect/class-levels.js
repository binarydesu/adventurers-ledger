// The class levels of a character: hit points, proficiencies, the features of the class and of its subclass.
import {progressionAt, slug, stripTags, summarizeEntries, lc} from "../../util.js";
import {columnNumber} from "../class-table.js";
import {OPTIONAL_FEATURE_REPLACES} from "../curated.js";
import {classKey, getClassFeature} from "../data-index.js";
import {boundByState, collectRefs, stateOf} from "../feature-refs.js";
import {averageHp} from "../hit-points.js";
import {meleeOnlyMastery} from "../items.js";
import {areMasteriesOff} from "../mastery-rules.js";
import {meetsRequirement, multiclassRequirement} from "../multiclass.js";
import {ClassFeatures} from "./class-features.js";
import {chooseSubclass} from "./subclass-choice.js";
import {SubclassFeatures} from "./subclass-features.js";
import {ruleFor} from "../rule-differences.js";
import {masteriesIn} from "../weapon-mastery.js";

/** Sources whose class features belong to this class: its own, and those of the class it reskins. */
function ownSources (cls) {
	const reskinned = [...(cls.reskinOf || []), ...(cls._copy ? [`${cls._copy.name}|${cls._copy.source}`] : [])];
	return new Set([cls.source, ...reskinned.map(ref => String(ref).split("|")[1]).filter(Boolean)].map(lc));
}

/** TCE optional features start with a line such as "3rd-level barbarian optional feature". */
function withoutOptionalMarker (entries) {
	if (!Array.isArray(entries)) return entries;
	const isMarker = entry => typeof entry === "string" && /^\{@i [^]*optional (class )?feature[^]*\}$/i.test(entry.trim());
	return isMarker(entries[0]) ? entries.slice(1) : entries;
}

/** Names of the standard features that an optional feature replaces (curated, or "This feature replaces the X feature."). */
function replacedFeatures (feat) {
	const curated = OPTIONAL_FEATURE_REPLACES[`${lc(feat.name)}|${lc(feat.source)}`];
	if (curated) return curated;
	const text = stripTags(JSON.stringify(feat.entries || []));
	const m = /(?:This feature replaces|which replaces) (?:the )?(?:[\w' ]+?'s )?([A-Z][\w' :-]{2,60}?) feature/.exec(text);
	return m ? [m[1]] : [];
}

const uidOf = ref => String(typeof ref === "string" ? ref : ref?.classFeature);

/** The features of the class table at a level: {uid, feat, gainsSubclass}. `feat` is null when the data does not have it. */
function featuresAt (cls, level, idx) {
	const rows = (cls.classFeatures || []).map(ref => ({uid: uidOf(ref), gainsSubclass: Boolean(ref?.gainSubclassFeature)}));
	return rows.filter(({uid}) => Number(uid.split("|")[3]) === level).map(row => ({...row, feat: getClassFeature(idx, row.uid)}));
}

/** The "Weapon Mastery" feature that a class has at a level, or null. */
function masteryFeature (cls, level, idx) {
	const uid = (cls.classFeatures || []).map(uidOf).find(ref => lc(ref.split("|")[0]) === "weapon mastery" && Number(ref.split("|")[3]) <= level);
	return uid ? getClassFeature(idx, uid) : null;
}

/**
 * The kinds of weapons for Weapon Mastery at a level: {count, meleeOnly, rangedOnly}. The official classes have the number in a field. Other
 * classes have it only in the class table or in the text.
 */
function masteriesAt (cls, level, idx) {
	const feature = masteryFeature(cls, level, idx);
	const inText = masteriesIn(feature?.entries);
	const count = cls.itemMasteriesProgression ? progressionAt(cls.itemMasteriesProgression, level)
		: feature && (columnNumber(cls, "weapon mastery", level) || inText?.count);
	return {meleeOnly: false, rangedOnly: false, ...inText, ...(meleeOnlyMastery(feature) ? {meleeOnly: true} : {}), count: count || 0};
}

/** The hit points of a level without the modifier: the first level has the maximum, the others a roll or the fixed value. */
function hitPointsOf (rolled, faces, charLevel) {
	if (charLevel === 1) return faces;
	return Number.isInteger(rolled) && rolled >= 1 && rolled <= faces ? rolled : averageHp(faces);
}

export class ClassLevels {
	/** The collectors that it fills, see collectors.js. */
	constructor (collectors) {
		const {rules, notes, decisions, classes, increases, grants, proficiencies, spells, featQueue, optionPools} = collectors;
		Object.assign(this, {rules, notes, decisions, classes, increases, grants, proficiencies, spells, featQueue, optionPools});
		this.gains = new ClassFeatures(collectors);
		this.ofSubclass = {rules, notes, features: collectors.features, modes: collectors.modes, values: collectors.values, featQueue};
		this.askedSubclass = new Set(); // class keys: the classes with a Decision for the subclass
		this.subclasses = new Map(); // class key -> SubclassFeatures
		this.hitPoints = []; // {level, classKey, faces, value, rolled} for each level
		this.masteries = new Map(); // class key -> {count, meleeOnly, rangedOnly}: the kinds of weapons for Weapon Mastery
		this.named = new Set(); // the entries of the data that only the text of another feature of a class names
		this.isMulticlass = false;
	}

	/** Adds all levels of the document. */
	addAll () {
		const {levels, idx} = this.rules;
		if (!levels.length) this.decisions.addOpen("class");
		levels.forEach((entry, i) => {
			const cls = idx.classes.get(lc(entry?.class));
			if (cls) this.#addLevel(cls, i + 1, entry.hp);
			else this.notes.add("warn.unknownClass", {level: i + 1, key: entry?.class});
		});
	}

	#addLevel (cls, charLevel, hp) {
		const {idx} = this.rules;
		const key = classKey(cls);
		const level = this.classes.advance(cls);
		const origin = {type: "class", name: cls.name, level, charLevel, classKey: key};
		const idPrefix = `L${charLevel}`;
		const faces = cls.hd?.faces || 8;
		const rolled = charLevel > 1 && Number.isInteger(hp);
		this.hitPoints.push({level: charLevel, classKey: key, faces, value: hitPointsOf(hp, faces, charLevel), rolled});
		if (level === 1) this.#addFirstLevel(cls, idPrefix, origin);

		const rows = featuresAt(cls, level, idx);
		this.#addFeatures(cls, rows, idPrefix, origin);
		const gainsSubclass = rows.some(row => row.gainsSubclass);
		if (gainsSubclass) this.#chooseSubclass(cls, origin);
		this.subclasses.get(key)?.addLevel(level, charLevel, gainsSubclass);

		// Feat progression (2024: Fighting Style, Epic Boon, ...)
		const newAt = progression => progressionAt(progression, level) - progressionAt(progression, level - 1);
		this.featQueue.chooseByLevel(cls, idPrefix, origin, charLevel, newAt);
		// Optional feature pools (invocations, metamagic, maneuvers, ...)
		this.optionPools.open(cls, key, level, {type: "class", name: cls.name, classKey: key});
		// The number of this class at this level replaces the number at the level before.
		const masteries = masteriesAt(cls, level, idx);
		if (masteries.count) this.masteries.set(key, masteries);
	}

	/** The notes and the proficiencies of a new class. A character that multiclasses gets fewer than a new one. */
	#addFirstLevel (cls, idPrefix, origin) {
		this.notes.addChecked(cls);
		if (origin.charLevel > 1) {
			this.isMulticlass = true;
			this.#addProficiencies(cls.multiclassing?.proficienciesGained || {}, `${idPrefix}:mc`, origin);
			return;
		}
		for (const ability of cls.proficiency || []) this.proficiencies.saves.add(ability);
		this.#addProficiencies(cls.startingProficiencies || {}, `${idPrefix}:class`, origin, true);
	}

	/** The armor, weapons, tools and skills that a class gives. The data has a field with choices, or a list of texts. */
	#addProficiencies (given, idPrefix, origin, isFirstClass = false) {
		const nameOf = x => stripTags(typeof x === "string" ? x : x?.proficiency || "");
		if (given.armorProficiencies) this.grants.addProficiencies("armor", given.armorProficiencies, idPrefix, origin);
		else for (const armor of given.armor || []) this.proficiencies.grant("armor", nameOf(armor));
		if (given.weaponProficiencies) this.grants.addProficiencies("weapon", given.weaponProficiencies, idPrefix, origin);
		else for (const weapon of given.weapons || []) this.proficiencies.grant("weapon", nameOf(weapon));
		if (given.toolProficiencies) this.grants.addProficiencies("tool", given.toolProficiencies, idPrefix, origin);
		else for (const tool of given.tools || []) this.proficiencies.grant("tool", stripTags(String(tool)), {origin});
		if (given.skills) this.grants.addProficiencies("skill", given.skills, idPrefix, origin, {isFirstClass});
	}

	/**
	 * The features of the class at one level. A class that reskins another one (for example the World of Warcraft "Druid",
	 * a copy of the 2024 Druid) has the features of that class as its own.
	 */
	#addFeatures (cls, rows, idPrefix, origin) {
		const {idx, ruleset, variants, allowsSource} = this.rules;
		const isSwitchedOff = feat => lc(feat.name) === "weapon mastery" && areMasteriesOff(ruleset, variants);
		const own = ownSources(cls);
		const isOwn = feat => own.has(lc(feat.source));
		// Optional class features (TCE variants) only apply when chosen. All others that the table names belong to the class,
		// also when they come from another class: a homebrew class can take over most of its features.
		const isOptional = feat => Boolean(feat.isClassFeatureVariant);
		const idOf = feat => `${idPrefix}:ocf:${slug(feat.name)}`;
		// An optional feature that the player uses can replace a standard feature of the same level
		// (Tasha's: Favored Foe replaces Favored Enemy). The standard feature is then left out.
		const used = rows.map(row => row.feat).filter(feat => feat && isOptional(feat) && Number(this.decisions.stored(idOf(feat))) === 1);
		const replaced = new Set(used.flatMap(replacedFeatures).map(lc));

		const add = (feat, isBound = false) => {
			this.gains.add(feat, origin, {classKey: origin.classKey}, idPrefix, isBound);
			if (lc(feat.name) === "ability score improvement") this.#chooseImprovement(feat, `${idPrefix}:asi`, origin);
		};
		for (const {uid, feat} of rows) {
			if (!feat) {
				this.notes.add("warn.missingFeature", {uid});
				continue;
			}
			if (isSwitchedOff(feat)) continue;
			if (isOptional(feat) && !isOwn(feat) && !allowsSource(feat.source)) continue;
			if (!isOptional(feat) && replaced.has(lc(feat.name))) continue;
			if (isOptional(feat) && !this.#wantsOptional(feat, idOf(feat), isOwn(feat), origin)) continue;
			add(feat);
			this.#addNamed(feat, cls, {idPrefix, origin, isOwn, idOf});
			this.gains.chooseOptions(feat, `${idPrefix}:fo`, origin, ref => {
				const picked = getClassFeature(idx, ref);
				if (picked) add(picked, boundByState(feat, ref));
			});
		}
	}

	/**
	 * Adds the features of a class that only the text of `feat` names, and what these name. The player decides about an
	 * optional one. A feature that the text binds to a state or to a choice stays a part of the text.
	 */
	#addNamed (feat, cls, at) {
		const {idx, allowsSource} = this.rules;
		const {idPrefix, origin, isOwn, idOf} = at;
		const inTable = entry => (cls.classFeatures || []).some(uid => getClassFeature(idx, uidOf(uid)) === entry);
		const refs = collectRefs(feat.entries, {skipOptions: true}).filter(({type}) => type === "refClassFeature");
		for (const {ref} of refs) {
			const named = getClassFeature(idx, ref);
			if (!named || this.named.has(named) || inTable(named) || Number(named.level) > origin.level) continue;
			this.named.add(named);
			if (named.isClassFeatureVariant) {
				const isUsed = (isOwn(named) || allowsSource(named.source)) && this.#wantsOptional(named, idOf(named), isOwn(named), origin);
				if (isUsed) this.gains.add(named, origin, {classKey: origin.classKey}, idPrefix, boundByState(feat, ref));
				continue;
			}
			if (stateOf(feat, ref)) continue;
			this.gains.add(named, origin, {classKey: origin.classKey, hiddenInList: true, nested: true}, idPrefix);
			this.gains.chooseOptions(named, `${idPrefix}:fo`, origin, picked => {
				this.gains.add(getClassFeature(idx, picked), origin, {classKey: origin.classKey}, idPrefix, boundByState(named, picked));
			});
			this.#addNamed(named, cls, at);
		}
	}

	/** Asks whether the player uses an optional class feature. */
	#wantsOptional (feat, id, isOwn, origin) {
		const replaces = replacedFeatures(feat);
		const help = {
			name: feat.name,
			text: summarizeEntries(withoutOptionalMarker(feat.entries), 260),
			source: feat.source,
			replaces: replaces.length ? replaces : null,
			adds: !replaces.length && lc(feat.source) === "tce",
			optional: true,
		};
		const options = ["no", "yes"].map((label, value) => ({
			value, label, labelKey: `choice.optionalFeature.${label}`, ...(value ? {gives: {name: feat.name, source: feat.source}} : {}),
		}));
		const params = {name: feat.name};
		return this.decisions.choose({id, type: "alt", labelKey: "choice.optionalFeature", params, origin, optional: true, help, options}) === 1;
	}

	/** The Decision behind the feature "Ability Score Improvement". */
	#chooseImprovement (feat, id, origin) {
		const {ruleset, moreAbilities, freeAbilities} = this.rules;
		const {charLevel: level} = origin;
		const own = {...origin, feature: feat.name};
		if (ruleFor(ruleset, "improvement") === "feat") {
			// This feature then gives any feat that the character qualifies for, not only the one of the same name.
			this.featQueue.choose({id, categories: this.featQueue.anyCategories(level), origin: own, level});
			return;
		}
		const feats = this.featQueue.optionsFor(null, level, this.decisions.stored(id)?.feat);
		const options = [{value: "asi", label: "asi"}, ...feats];
		const from = moreAbilities.length ? {from: freeAbilities} : {};
		const picked = this.decisions.choose({id, type: "asi", labelKey: "choice.asiOrFeat", origin: own, options, level, ...from});
		if (picked?.mode === "asi") this.increases.addEach(picked.bonuses, origin);
		else this.featQueue.add({key: picked?.feat ?? null, originId: id, origin, level});
	}

	/** There is one Decision for each class, even if several levels with features of a subclass have passed. */
	#chooseSubclass (cls, origin) {
		const {classKey: key, level, charLevel} = origin;
		if (this.askedSubclass.has(key)) return;
		this.askedSubclass.add(key);
		const subclass = chooseSubclass(cls, charLevel, origin, {rules: this.rules, decisions: this.decisions});
		if (!subclass) return;
		this.classes.subclasses.set(key, subclass);
		const chosen = {classKey: key, cls, subclass, firstLevel: level};
		this.subclasses.set(key, new SubclassFeatures(chosen, this.gains, this.ofSubclass));
		this.notes.addChecked(subclass);
	}

	/** What classes and subclasses give by the level that the class has in the end. It comes after all levels. */
	addByFinalLevel () {
		// Class-level spell grants (Hunter's Mark, Divine Smite, Magical Secrets, ...).
		for (const key of this.classes.keys) {
			const {cls, level} = this.classes.of(key);
			const origin = {type: "class", name: cls.name, classKey: key};
			const how = {level, classKey: key, inherited: cls.spellcastingAbility, countsAsKnown: true};
			this.spells.add(cls.additionalSpells, `cls:${slug(key)}`, origin, how);
		}
		for (const [key, features] of this.subclasses) {
			features.noteEarly();
			const {cls, subclass, level} = this.classes.of(key);
			const origin = {type: "subclass", name: subclass.name, classKey: key};
			this.optionPools.open(subclass, `${key}|sub`, level, origin);
			const how = {level, classKey: key, inherited: cls.spellcastingAbility};
			this.spells.add(subclass.additionalSpells, `sub:${slug(subclass.shortName)}`, origin, how);
		}
	}

	/** Adds a note for each class whose ability scores the character does not reach. All its classes count, also the first one. */
	checkMulticlass (scores) {
		if (!this.isMulticlass) return;
		for (const cls of this.classes.keys.map(key => this.classes.entryOf(key))) {
			if (!meetsRequirement(multiclassRequirement(cls), scores)) this.notes.add("warn.multiclassPrereq", {cls: cls.name});
		}
	}
}

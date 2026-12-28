// The rules engine: evaluates a character (a list of decisions) against compendium data
// and returns every derived value plus the choices and selection pools the character still owes.
// Pure function of (character, data, options) - no I/O, no framework.

import {multiclassRequirement, meetsRequirement} from "./multiclass.js";
import {ABILITIES, abilityMod, profBonus, entKey, parseUid, progressionAt, stripTags, crToPb, displayName, summarizeEntries, slug} from "../util.js";
import {classKey, subclassKey, getClassFeature, getSubclassFeature, featureRef, getEntity, flexibleAbility, getAnyItem} from "./data-index.js";
import {makeSourceFilter, fitsRuleset, spellFitsRuleset} from "./sources.js";
import {scrollLevel, scrollInfo} from "./scrolls.js";
import {AC_FORMULAS, NATURAL_ARMOR_TRAITS, FLAT_EFFECTS, EXPERTISE_FEATURES, EXTRA_ATTACK_FEATURES, NO_ARMOR_ITEMS, MULTICLASS_SLOTS, FEATURE_PROFICIENCIES, CRITICAL_FEATURES, matchesRule, OPTIONAL_FEATURE_REPLACES} from "./curated.js";
import {resolveItem, isArmor, isShield, isWeapon, itemTypeCode, propertyCodes, itemBonus, itemActive, masteryWeapons, weaponKinds, toolOptionItems, meleeOnlyMastery, isRangedWeapon, attunementLimit, itemLabel} from "./items.js";
import {isBag, isContainerItem, isWeightlessBag, bagWeightLimit} from "./bags.js";
import {pointPool} from "./spell-points.js";
import {allowsSlots, grantUsage, itemSpellNumbers, parseAttachedSpells, prepareRule, ritualRule, spellBlockLabel} from "./spell-list.js";
import {classDice} from "./class-dice.js";
import {settleVariant, speciesTraits, traitOptions, speciesVariants, withoutVariantOptions, variantOfOptions} from "./species.js";
import {abilityMaximum, fixedValues, sentences, textGrants} from "./text-grants.js";
import {actionItems, actionList, rowResources, spellActions, standardActions} from "./actions.js";
import {buildCounters, chargeId, freeUseCounters} from "./counters.js";
import {modeId, modeOptions, modeParts, modeRule, pickedMode} from "./modes.js";
import {packParts} from "./packs.js";
import {healingDice, weaponAmmo} from "./consumables.js";
import {activeEffects, conditionRules, effectValues, rollMods} from "./roll-mods.js";
import {activeSpellEffects} from "./spell-effects.js";
import {plainName} from "./data-check.js";
import {skillsOf} from "./skills.js";
import {ownDefenses} from "./own-defenses.js";
import {MAX_SCORE, MIN_SCORE, RAISED_BY_LEVELS, baseScore, moreAbilities, openAbilities, pointBudget, pointsSpent, scoresFit} from "./more-abilities.js";
import {proficiencyDie, proficiencyRoll} from "./proficiency.js";

const lc = s => String(s ?? "").toLowerCase();

/** Sources whose class features belong to this class: its own, and those of the class it reskins. */
function classOwnSources (cls) {
	const out = new Set([lc(cls.source)]);
	for (const r of [...(cls.reskinOf || []), ...(cls._copy ? [`${cls._copy.name}|${cls._copy.source}`] : [])]) {
		const src = String(r).split("|")[1];
		if (src) out.add(lc(src));
	}
	return out;
}

/** TCE optional features start with a line such as "3rd-level barbarian optional feature". */
function withoutOptionalMarker (entries) {
	if (!Array.isArray(entries)) return entries;
	return entries.filter((e, i) => !(i === 0 && typeof e === "string" && /^\{@i [^]*optional (class )?feature[^]*\}$/i.test(e.trim())));
}

/** Names of the standard features that an optional feature replaces (curated, or "This feature replaces the X feature."). */
function replacedFeatures (feat) {
	const curated = OPTIONAL_FEATURE_REPLACES[`${lc(feat.name)}|${lc(feat.source)}`];
	if (curated) return curated;
	const text = stripTags(JSON.stringify(feat.entries || []));
	const m = /(?:This feature replaces|which replaces) (?:the )?(?:[\w' ]+?'s )?([A-Z][\w' :-]{2,60}?) feature/.exec(text);
	return m ? [m[1]] : [];
}

/** Class keys whose subclasses this class may take. */
function subclassClassKeys (cls) {
	const keys = [classKey(cls)];
	for (const r of cls.includeSubclassesFrom || []) {
		const [name, source] = String(r).split("|");
		if (name) keys.push(`${lc(name)}|${lc(source || "PHB")}`);
	}
	return [...new Set(keys)];
}
// The keys come from the data. `__proto__: null` keeps "constructor" and the like out.
const SIZE_NAMES = {__proto__: null, T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan"};
const SIZE_LOADS = {__proto__: null, T: 0.5, S: 1, M: 1, L: 2, H: 4, G: 8};
const ABILITY_WORDS = {__proto__: null, strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha"};
/** The most names of a fixed spell choice list. The data is untrusted, and each unknown name costs a search. */
const MAX_LISTED_SPELLS = 60;
/** The most feats that one level table gives at once. The data check does not limit its numbers. */
const MAX_FEATS = 20;

/** Choice ids are stable strings; values are stored in character.choices[id]. */
/** Text of a feature that gives a resistance only for a time. */
/** How many entries the player can add for what the game master gives. */
const EXTRA_LIMIT = 40;
/** How many times the engine reads the Pools that late feats open. */
const LATE_ROUNDS = 20;
const SPEED_KINDS = new Set(["walk", "burrow", "climb", "fly", "swim"]);
/** The spellcasting ability that belongs to the spell list of a class. */
const LIST_ABILITY = new Map([["wizard", "int"], ["cleric", "wis"], ["druid", "wis"], ["bard", "cha"], ["sorcerer", "cha"], ["warlock", "cha"]]);
/** A number of the data, also as text such as "+10". Everything else counts as 0. */
const dataNumber = v => (["number", "string"].includes(typeof v) && Number.isFinite(Number(v)) ? Number(v) : 0);
const dieFaces = die => Number(String(die).split("d")[1]) || 0;
const FOR_A_TIME = /\b(while|until|as a reaction|bonus action|for (the next )?(\d+|one|a) (minute|hour|round|turn)s?)\b/i;

/** An option with `was` also takes the answers with its older names. */
function currentName (options) {
	const names = new Map((options || []).flatMap(o => (o.was || []).map(w => [String(w), String(o.value)])));
	return v => names.get(v) ?? v;
}

/** The number of free uses of a spell in the data: "2" or "2e", or what it comes from: "pb" or an ability, such as "cha". */
function useCount (text) {
	const by = lc(text).replace(/e$/, "");
	return by === "pb" || ABILITIES.includes(by) ? {count: 1, by} : {count: parseInt(text, 10) || 1};
}

export class Evaluation {
	constructor (char, idx, opts = {}) {
		this.char = char || {};
		this.idx = idx;
		this.opts = opts;
		this.ruleset = this.char.ruleset === "2014" ? "2014" : "2024";
		this.allowSource = makeSourceFilter(opts.sourcePolicy || this.char.sourcePolicy);
		this.choices = [];
		this.pools = [];
		this.features = [];
		this.warnings = [];
		this.abilityParts = [];
		this.featQueue = [];
		this.openFeats = [];
		this.spellGrants = [];
		this.listSpells = new Map();
		this.prof = {skills: new Map(), saves: new Set(), armor: new Set(), weapons: new Set(), weaponNames: new Set(), weaponFilters: [], tools: new Set(), languages: new Set()};
		this.gained = new Map(); // "language:elvish" -> [{id, origin}], see gain
		this.variants = opts.sourcePolicy?.variants || {}; // of the party, see shared/variants.js
		this.skills = skillsOf(this.char, idx?.skills, this.variants.skills);
		this.more = moreAbilities(this.variants); // Honor and Sanity
		this.abilities = [...ABILITIES, ...this.more];
		this.freeAbilities = this.abilities.filter(ab => ABILITIES.includes(ab) || RAISED_BY_LEVELS.includes(ab)); // where "an ability of your choice" can go
		this.resist = new Set();
		this.immune = new Set();
		this.conditionImmune = new Set();
		this.senses = new Map();
		this.speed = {walk: 30};
		this.size = null;
		this.classLevels = new Map(); // classKey -> level
		this.classOrder = [];
		this.subclassByClass = new Map();
		this.textEffects = []; // {name, rules?, armorClass?, unarmed?, classKey?} that a feature has only in its text
		this.textSpeeds = []; // {mode, feet} from the text of class features. `feet` null: equal to the walking speed.
		this.modes = new Map(); // id -> {id, name, rule, classKey, options, value, feature}: what the player picks during play, see modes.js
		this.idle = []; // the features behind the options of a Mode that are not in use
		this.valuesRead = new Set(); // the class features whose text has given its values
		this.optPools = []; // {id, label, types, limit, origin}
		this.optPoolsRead = 0; // how many of them processOptionalFeatures has read
		this.optionPicks = new Map(); // key of an optional feature -> how often the character has it
		this.expertiseGrants = []; // {count, from?, origin}
		// Weapon Mastery: the kinds of each class, by class key, and those that a feat adds. They add up.
		this.classMasteries = new Map();
		this.featMasteries = 0;
		this.itemSpells = [];
		this.missingSpells = new Map(); // "key|origin" -> row of the sheet
		this.innateResources = [];
		const own = activeEffects(this.char);
		this.spellEffects = activeSpellEffects(this.char.state, idx, own.map(e => e.name));
		this.activeEffects = [...own, ...this.spellEffects];
		this.conditionRules = conditionRules(this.char.state, this.ruleset, key => this.idx.conditions?.get(key)?.name || displayName(String(key).split("|")[0]));
		this.hpLevelRolls = [];
		this.totalLevel = Math.max(0, (this.char.levels || []).length);
		this.pb = profBonus(Math.max(1, this.totalLevel));
	}

	// ---------------------------------------------------------------------------------------------
	// Choice helpers

	stored (id) {
		return this.char.choices?.[id];
	}

	/**
	 * Register a choice and return its validated value (or null when unset/invalid).
	 * def: {id, type, labelKey, params?, origin, count?, options?, spec?, fallback?, fixed?}. The fallback counts while nothing
	 * is stored. `fixed` is the only possible answer: it counts in any case. `given` are options that every character has,
	 * so they are never an answer.
	 */
	choose (def) {
		const {fallback, ...shown} = def;
		const raw = def.fixed ?? this.stored(def.id) ?? fallback;
		let value = null;
		let missing = true;
		const optionValues = def.options ? new Set(def.options.map(o => String(o.value))) : null;
		// Stored values come from documents: only strings and numbers are valid option values.
		const prim = v => (typeof v === "string" || (typeof v === "number" && Number.isFinite(v)) ? String(v) : null);
		switch (def.type) {
			case "pick": {
				const count = def.count ?? 1;
				const now = currentName(def.options);
				const given = def.given || [];
				const arr = Array.isArray(raw) ? [...new Set(raw.map(prim).map(now))].filter(v => v != null && optionValues.has(v) && !given.includes(v)).slice(0, count) : [];
				value = arr;
				missing = arr.length < Math.min(count, def.options.length - given.length);
				break;
			}
			case "alt":
			case "entity": {
				const v = prim(raw);
				if (v != null && optionValues.has(v)) {
					value = def.type === "alt" ? Number(v) : v;
					missing = false;
				}
				break;
			}
			case "ability": {
				const res = validateAbilityValue(def.spec, raw);
				value = res.value;
				missing = !res.complete;
				break;
			}
			case "asi": {
				const res = validateAsiValue(raw, optionValues, this.freeAbilities);
				value = res.value;
				missing = !res.complete;
				break;
			}
			default:
				break;
		}
		if (def.optional) missing = false;
		// A decision without any valid option can never be completed: report it instead of keeping it open.
		if (def.options && !def.options.length && ["pick", "alt", "entity"].includes(def.type) && !def.optional) {
			missing = false;
			this.warn("warn.noOptions", {id: def.id});
		}
		this.choices.push({...shown, value, missing});
		return value;
	}

	warn (key, params) {
		this.warnings.push({key, params});
	}

	/** What the data check found in an entry that the character has: the app could not read or apply it. */
	noteData (ent) {
		for (const {code, field, value} of ent?._check || []) {
			// A spell without an entry has its own warning, with the feature that gives it.
			if (code !== "ref" || field !== "additionalSpells") this.dataNote(ent.name, code, field, value);
		}
	}

	dataNote (name, code, field, value = "") {
		const same = w => w.key === "warn.data" && w.params.name === name && w.params.code === code && w.params.field === field && w.params.value === value;
		if (!this.warnings.some(same)) this.warn("warn.data", {name, code, field, value});
	}

	/** Ruleset fit per entity kind (explicit `edition`, else the edition of the entity's source). */
	fits (ent, kind) {
		if (!ent) return false;
		if (ent.edition === "one") return this.ruleset === "2024";
		if (ent.edition === "classic") return this.ruleset === "2014";
		const srcEd = this.idx.sourceById.get(lc(ent.source))?.edition;
		if (kind === "feat") return this.ruleset === "2024" ? Boolean(ent.category) || srcEd === "2024" : srcEd !== "2024";
		if (kind === "background") return backgroundFits(this.idx, ent, this.ruleset);
		if (kind === "optionalfeature") return this.ruleset === "2024" ? !this.reprinted(ent, kind) : srcEd !== "2024";
		return fitsRuleset(ent, this.ruleset, uid => getEntity(this.idx, kind, parseUid(uid).key));
	}

	reprinted (ent, kind) {
		return (ent.reprintedAs || []).some(r => {
			const uid = typeof r === "string" ? r : r?.uid;
			const hit = uid ? getEntity(this.idx, kind, parseUid(uid).key) : null;
			return Boolean(hit) && (hit.edition === "one" || this.idx.sourceById.get(lc(hit.source))?.edition === "2024");
		});
	}

	/**
	 * The feature behind a reference inside the text of another feature, where nothing else lists it. Optional class
	 * features only count when the player chose them, and a later level only when the class has it.
	 */
	referencedFeature (ref, parent) {
		const bySubclass = ref.type === "refSubclassFeature";
		const uid = String((bySubclass ? ref.subclassFeature : ref.classFeature) || "");
		const found = bySubclass ? getSubclassFeature(this.idx, uid) : getClassFeature(this.idx, uid);
		if (!found || found.isClassFeatureVariant) return null;
		if (parent.classKey && Number(uid.split("|")[bySubclass ? 5 : 3]) > (this.classLevels.get(parent.classKey) || 0)) return null;
		if (lc(found.source) !== lc(parent.source) && !this.allowSource(found.source)) return null;
		return this.features.some(f => !f.nested && lc(f.name) === lc(found.name) && lc(f.source) === lc(found.source)) ? null : found;
	}

	addFeature (ent, origin, extra = {}) {
		if (!ent) return null;
		this.noteData(ent);
		const feature = {name: ent.name, source: ent.source, origin, entries: ent.entries || [], ...(ent.className && ent.level ? {ref: featureRef(ent)} : {}), ...extra};
		this.features.push(feature);
		return feature;
	}

	/**
	 * A feature of a class or a subclass. The books give most of its effects as text (see curated.js), but homebrew
	 * often has them as fields, like a feat. `bound`: another feature gives it only for a time or by a choice, so the
	 * values in its text do not count.
	 */
	gainFeature (ent, origin, extra, idPrefix, bound = false) {
		if (!ent) return null;
		const feature = this.addFeature(ent, origin, extra);
		const id = `${idPrefix}:gain:${slug(ent.name)}`;
		this.applyAbility(ent.ability, id, origin);
		this.applyGrants(this.withLastingDefenses(ent), id, origin);
		if (!bound) this.applyFixedValues(ent, extra.classKey);
		return feature;
	}

	/**
	 * What a feature of a class has to do with a Mode: {mode, parts}, or null. `parts` splits its text into its options. The
	 * feature with the choice comes first and gives the options.
	 */
	modeOf (feat, ck) {
		const rule = feat && ck ? modeRule(feat.name, this.idx.classes.get(ck)?.name) : null;
		if (!rule) return null;
		const id = modeId(rule, ck);
		if (!this.modes.has(id) && lc(feat.name) === lc(rule.feature)) {
			const options = modeOptions(feat.entries);
			if (options.length) this.modes.set(id, {id, name: feat.name, rule, classKey: ck, options, value: pickedMode(this.char.state, id, options), feature: feat});
		}
		const mode = this.modes.get(id);
		return mode ? {mode, parts: modeParts(feat, mode.options)} : null;
	}

	/**
	 * What binds a feature that the text of another one names, see `stateOf`. `play` is "used" for the picked option of
	 * a Mode and "idle" for the others.
	 */
	boundIn (feat, ref, ck) {
		const {mode, parts} = this.modeOf(feat, ck) || {};
		if (!mode) return {state: stateOf(feat, ref), play: null};
		const own = String(ref);
		const inside = block => collectRefs(block.entries).some(r => String(r.ref) === own);
		const values = [...(parts.refs.has(own) ? [parts.refs.get(own)] : []), ...[...parts.blocks].filter(([, block]) => inside(block)).map(([value]) => value)];
		if (!values.length) return {state: stateOf(mode.value ? parts.common : feat, ref), play: null};
		if (!mode.value) return {state: stateOf(feat, ref), play: "idle"};
		if (!values.includes(mode.value)) return {state: "choice", play: "idle"};
		return {state: parts.refs.has(own) ? null : stateOf(parts.blocks.get(mode.value), ref), play: "used"};
	}

	/** Resistances, immunities, senses and speeds that stand only in the text of a class feature. A field of the data counts first. */
	applyFixedValues (ent, ck) {
		if (this.valuesRead.has(ent)) return;
		this.valuesRead.add(ent);
		// With a pick, the text of a Mode counts without its other options.
		const {mode, parts} = this.modeOf(ent, ck) || {};
		if (mode?.value) {
			const block = parts.blocks.get(mode.value);
			if (block) this.applyFixedValues(block, ck);
			ent = parts.common;
		}
		const {senses, speeds, walk, ...defenses} = fixedValues(ent);
		for (const field of ["resist", "immune", "conditionImmune"]) if (!ent[field]?.length) for (const type of defenses[field]) this[field].add(type);
		for (const {sense, feet, more, ofSpecies} of ent.senses?.length || ent.bonusSenses?.length ? [] : senses) {
			if (ent[sense]) continue;
			const has = this.senses.get(sense) || 0;
			const wider = more && has && (!ofSpecies || this.speciesSenses.has(sense));
			this.senses.set(sense, wider ? has + more : Math.max(has, feet));
		}
		this.textSpeeds.push(...speeds);
		if (walk) this.textEffects.push({name: ent.name, rules: [{speed: walk}], classKey: ck});
	}

	/**
	 * Counts one more pick of an optional feature: 1 for the first, and more where the text lets the player take it
	 * again. 0 when the character has it already. Then it counts once, and a note names it.
	 */
	nextPick (of, key) {
		const pick = (this.optionPicks.get(key) || 0) + 1;
		if (pick > optionTimes(of)) {
			this.dataNote(of.name, "twice", "featureType");
			return 0;
		}
		this.optionPicks.set(key, pick);
		return pick;
	}

	/** Whether the character can take an optional feature one more time. */
	canTakeOption (key) {
		return !this.optionPicks.has(key) || this.optionPicks.get(key) < optionTimes(this.idx.optionalfeatures.get(key));
	}

	/**
	 * The options of a Pool for one optional feature. `stored` are the values of this Pool. After a pick, the Pool offers
	 * the feature once more, up to `times`: "key*2" is its second pick in this Pool.
	 */
	optionEntries (of, stored, times) {
		const key = entKey(of.name, of.source);
		const out = [];
		for (let n = 1; n === 1 || (n <= times && stored.has(pickId(key, n - 1))); n++) {
			out.push({value: pickId(key, n), label: pickName(of.name, n), source: of.source, entity: {kind: "optionalfeature", key}});
		}
		return out;
	}

	/** No Pool offers an option that the character has from another one, except where its text allows one more pick. */
	hideTakenOptions () {
		for (const p of this.pools) {
			if (p.kind !== "optionalfeature" || p.optional) continue;
			p.options = p.options.filter(o => p.value.includes(o.value) || this.canTakeOption(o.entity.key));
			if (p.suggested) p.suggested = p.suggested.filter(v => p.value.includes(v) || this.canTakeOption(v.split("*")[0]));
		}
	}

	/**
	 * An optional feature with all that it gives. `pick` is 1 for the first time, and more for a feature that the player
	 * takes again. The fields of the data count first. The text counts for the fields that the data leaves empty.
	 */
	gainOption (of, idPrefix, origin, extra, pick = 1) {
		const text = textGrants(of);
		const own = pick > 1 && text.times > 1; // The text has an effect of its own for a further pick.
		const grants = own ? text.again : text.first;
		const ent = own ? grants : {...grants, ...of};
		if (pick === 1) this.addFeature(of, origin, extra);
		this.applyAdditionalSpells(ent.additionalSpells, idPrefix, origin, {entries: of.entries});
		if (grants.listSpell && !of.additionalSpells) this.chooseListSpell(grants.listSpell, entKey(of.name, of.source), idPrefix, origin);
		if (!own) this.applyAbility(of.ability, idPrefix, origin);
		this.applyGrants(ent, idPrefix, origin);
		for (const mode of grants.speeds || []) if (typeof this.speed[mode] !== "number") this.speed[mode] = "walk";
		if (grants.rules || grants.armorClass || grants.unarmed) this.textEffects.push({name: of.name, rules: grants.rules || [], armorClass: grants.armorClass || null, unarmed: grants.unarmed || null});
		if (!own) this.openFromOption(of, pickId(entKey(of.name, of.source), pick), idPrefix, origin);
	}

	/**
	 * A spell from the list of any class. The list sets the spellcasting ability, so the player decides only for a spell
	 * that stands on lists with different abilities. `feature` is the key of the entry. A further pick of it takes
	 * another cantrip, or a level 1 spell from the list of a cantrip that the player already has through it.
	 */
	chooseListSpell ({levels}, feature, idPrefix, origin) {
		const classesOf = sp => [...new Set([...(sp?._classes || []), ...(sp?._classVariants || [])].map(k => k.split("|")[0]))];
		const before = this.listSpells.get(feature) || [];
		this.listSpells.set(feature, before);
		const lists = new Set(before.filter(sp => sp.level === 0).flatMap(classesOf));
		const options = this.spellChoiceOptions(`level=${levels}`).filter(o => {
			const sp = this.idx.spells.get(o.value);
			return !before.includes(sp) && (sp.level === 0 || classesOf(sp).some(c => lists.has(c)));
		});
		const picked = this.choose({id: `${idPrefix}:spells:known:_:0`, type: "pick", kind: "spell", count: 1, params: {count: 1}, labelKey: "choice.spell", origin, options});
		const sp = this.idx.spells.get(picked?.[0]);
		if (!sp) return;
		before.push(sp);
		const classes = classesOf(sp);
		const known = [...new Set(classes.map(c => LIST_ABILITY.get(c)).filter(Boolean))];
		const abilities = known.length ? ["int", "wis", "cha"].filter(a => known.includes(a)) : ["int", "wis", "cha"];
		const ability = abilities.length === 1 ? abilities[0] : this.choose({id: `${idPrefix}:spells:ability`, type: "pick", count: 1, params: {count: 1}, labelKey: "choice.spellAbility", withSpell: true, spells: [sp.name], origin, options: abilities.map(a => ({value: a, label: a.toUpperCase()}))})?.[0] || null;
		const grant = {key: entKey(sp.name, sp.source), name: sp.name, source: sp.source, ability, origin, minLevel: "_"};
		if (sp.level === 0) this.spellGrants.push({...grant, kind: "known", slots: false});
		// One free use for each long rest. A character of a class with this spell also casts it with spell slots.
		else this.spellGrants.push({...grant, kind: "innate", uses: {per: "long", count: 1}, slots: (this.char.levels || []).some(l => classes.includes(String(l.class).split("|")[0]))});
	}

	/** A resistance that a feature gives only for a time is not on the sheet all the time. The notes name it. */
	withLastingDefenses (ent) {
		const given = ["resist", "immune", "conditionImmune"].filter(f => ent[f]?.length);
		if (!given.length) return ent;
		const sentences = stripTags(JSON.stringify(ent.entries || [])).split(/(?<=[.!])\s|","|"\]/);
		if (sentences.some(s => /\b(resist|immun)/i.test(s) && /\byou\b/i.test(s) && !FOR_A_TIME.test(s))) return ent;
		for (const f of given) this.dataNote(ent.name, "time", f);
		return {...ent, resist: null, immune: null, conditionImmune: null};
	}

	/**
	 * Apply what an entry gives: proficiencies, expertise, resistances and senses. The same fields stand on species,
	 * backgrounds, feats, optional features and class features.
	 */
	applyGrants (ent, idPrefix, origin, {saves = true} = {}) {
		this.applyProficiencies("skill", ent.skillProficiencies, idPrefix, origin);
		this.applyProficiencies("language", ent.languageProficiencies, idPrefix, origin);
		this.applyProficiencies("tool", ent.toolProficiencies, idPrefix, origin);
		this.applyProficiencies("weapon", ent.weaponProficiencies, idPrefix, origin);
		this.applyProficiencies("armor", ent.armorProficiencies, idPrefix, origin);
		if (saves) this.applyProficiencies("save", ent.savingThrowProficiencies, idPrefix, origin);
		this.applySkillToolLanguage(ent.skillToolLanguageProficiencies, idPrefix, origin);
		this.applyExpertise(ent.expertise, idPrefix, origin);
		this.applyResistances(ent.resist, idPrefix, origin);
		this.applyResistances(ent.immune, `${idPrefix}:imm`, origin, this.immune);
		this.applyResistances(ent.conditionImmune, `${idPrefix}:cimm`, origin, this.conditionImmune);
		this.applySenses(ent);
	}

	/** Expertise: a named skill, or a number of skills that the player chooses among the proficient ones. */
	applyExpertise (arr, idPrefix, origin) {
		if (!Array.isArray(arr) || !arr.length) return;
		let obj = arr[0];
		if (arr.length > 1) {
			const i = this.choose({id: `${idPrefix}:expertise:alt`, type: "alt", labelKey: "choice.expertise.alt", origin, options: arr.map((a, ix) => ({value: ix, label: describeProfObject(a) || "\u2014"}))});
			if (i == null) return;
			obj = arr[i];
		}
		if (obj.anyProficientSkill) this.expertiseGrants.push({count: Number(obj.anyProficientSkill) || 1, origin});
		for (const [k, v] of Object.entries(obj)) if (v === true && this.skills.find(k)) this.addSkill(k, 2);
	}

	/**
	 * Feats that an entry gives by level, such as the second Fighting Style of the Champion. `at` tells how many are due.
	 * `numbers` counts the ids of each name, for two calls with one `idPrefix`.
	 */
	chooseProgressionFeats (ent, idPrefix, origin, level, at, numbers = new Map()) {
		for (const fp of ent.featProgression || []) {
			const name = slug(fp.name);
			for (let left = Math.min(at(fp.progression), MAX_FEATS); left > 0; --left) {
				const j = numbers.get(name) || 0;
				numbers.set(name, j + 1);
				// In the 2024 rules, the "Epic Boon" feature of a class also lets the player take another feat.
				const any = this.ruleset === "2024" && origin.type === "class" && isEpicBoon(fp.name);
				const categories = any ? [...new Set([...(Array.isArray(fp.category) ? fp.category : []), ...this.anyFeatCategories(origin.charLevel)])] : fp.category;
				this.chooseFeat({id: `${idPrefix}:fp:${name}:${j}`, categories, origin: {...origin, feature: fp.name}, level});
			}
		}
	}

	/**
	 * The categories of "any feat for which you qualify" in the 2024 rules: epic boons from character level 19, and the
	 * fighting styles that a class of the character gives.
	 */
	anyFeatCategories (charLevel) {
		const categories = [...(charLevel >= 19 ? ["EB"] : []), "G", "O"];
		for (const ck of this.classOrder) {
			const cls = this.idx.classes.get(ck);
			for (const fp of cls?.featProgression || []) {
				if (progressionAt(fp.progression, this.classLevels.get(ck) || 0) <= 0 || !Array.isArray(fp.category)) continue;
				for (const cat of fp.category) if (/^FS/.test(cat) && !categories.includes(cat)) categories.push(cat);
			}
		}
		return categories;
	}

	// ---------------------------------------------------------------------------------------------
	// Grant parsing (5etools proficiency / ability / spell structures)

	skillOption (s) {
		const was = this.skills.was(s);
		return {value: s, label: displayName(s), labelKey: `skill.${s}`, ...(was.length ? {was} : {})};
	}

	skillOptions (from) {
		const list = from ? [...new Set(from.flatMap(s => this.skills.all(s)))] : this.skills.list;
		return list.map(s => this.skillOption(s));
	}

	/** The sources that a character belongs to: its class, species and background, and the skill list of the party. */
	ownSources () {
		const keys = [this.char.species?.key, this.char.background?.key, ...(this.char.levels || []).map(l => l?.class)];
		return new Set([...keys.map(k => lc(String(k ?? "").split("|")[1] ?? "")), lc(this.variants.skills || "")].filter(Boolean));
	}

	/**
	 * The languages of a free choice. `group` is the part of the page where a language stands: the tables of the rules
	 * ("standard", and "exotic" in 2014 or "rare" in 2024), "other" without a table, and "homebrew". `ask` marks the
	 * ones that the rules give only with the permission of the DM. A random choice leaves out the ones with `more`:
	 * those with `ask`, and those of a homebrew world that the character has nothing from.
	 */
	languageOptions (kind) {
		// Several books define the same language with different types (Sylvan is standard in GGR, rare in
		// XPHB). The core book of the ruleset decides; otherwise the first definition counts.
		const core = this.ruleset === "2024" ? "xphb" : "phb";
		// Setting books (Forgotten Realms, Dragonlance, ...) add dozens of languages. Without an allow list,
		// only the core books and homebrew count. A party that allows a book on purpose gets its languages.
		const explicit = (this.opts.sourcePolicy || this.char.sourcePolicy)?.mode === "whitelist";
		const chosen = new Set(Object.values(this.char.choices || {}).flat());
		const own = this.ownSources();
		const near = new Set();
		const byName = new Map();
		for (const l of this.idx.languages.values()) {
			if (!fitsRuleset(l, this.ruleset)) continue;
			if (!this.allowSource(l.source)) continue;
			const group = this.idx.sourceById?.get(lc(l.source))?.group;
			if (!explicit && !["core", "homebrew"].includes(group)) continue;
			const name = lc(l.name);
			// A core language without a type is the tongue of one kind of monster (Blink Dog, Otyugh). The language
			// tables of the rules do not have it. A character that chose one before keeps it.
			if (!l.type && group === "core" && !chosen.has(name) && !chosen.has(`language:${name}`)) continue;
			if (explicit || group === "core" || own.has(lc(l.source))) near.add(name);
			const prev = byName.get(name);
			if (!prev || (lc(l.source) === core && lc(prev.source) !== core)) byName.set(name, l);
		}
		const groupOf = l => {
			if (this.idx.sourceById?.get(lc(l.source))?.group === "homebrew") return "homebrew";
			if (l.type === "standard") return "standard";
			return ["exotic", "rare"].includes(l.type) ? (this.ruleset === "2024" ? "rare" : "exotic") : "other";
		};
		const out = [];
		for (const [name, l] of byName) {
			if (l.type === "secret" || name === "druidic" || name === "thieves' cant") continue;
			const group = groupOf(l);
			const special = ["exotic", "rare"].includes(l.type);
			if (kind === "standard" && group === "other") continue;
			if (kind === "exotic" && !special) continue;
			const ask = group === "exotic" ? kind !== "exotic" : group === "rare" && kind === "standard";
			const more = ask || !near.has(name) || (kind === "standard" && l.type !== "standard");
			out.push({value: name, label: l.name || displayName(name), group, ...(ask ? {ask} : {}), ...(more ? {more} : {}), source: l.source});
		}
		return out.sort((a, b) => (a.value < b.value ? -1 : 1));
	}

	/**
	 * Base weapons matching a 5etools filter such as "type=martial weapon;mundane weapon|miscellaneous=mundane".
	 * `id` is the id of the Choice: a weapon that the player chose there before the app read the properties stays.
	 */
	weaponFilterOptions (filterStr, id) {
		const filter = readWeaponFilter(filterStr);
		const cats = filter.categories;
		const stored = new Set([].concat(this.stored(id) ?? []));
		const byName = new Map();
		for (const w of this.idx.baseitems.values()) {
			if (!isWeapon(w) || !w.weaponCategory) continue;
			if (cats.length && !cats.includes(lc(w.weaponCategory))) continue;
			if (!this.allowSource(w.source)) continue;
			const ed = this.idx.sourceById.get(lc(w.source))?.edition;
			if (this.ruleset === "2014" ? ed === "2024" : false) continue;
			const name = lc(w.name);
			if (!byName.has(name) || (this.ruleset === "2024" && ed === "2024")) byName.set(name, w);
		}
		return [...byName.keys()].filter(n => stored.has(n) || fitsWeaponFilter(byName.get(n), filter)).sort().map(n => ({value: n, label: byName.get(n)?.name || displayName(n)}));
	}

	toolOptionList (category) {
		// Each tool carries a short text of what it does and the key of its item, so the builder can open the full entry.
		return toolOptionItems(this.idx, this.ruleset, category).map(({name, item}) => {
			const summary = summarizeEntries(item.entries, 320);
			return {value: name, label: displayName(name), ...(summary ? {summary} : {}), itemKey: entKey(item.name, item.source)};
		});
	}

	/** Note where a skill, a tool or a language comes from. `from`: {id, origin}, with the id of the Choice, if one gives it. */
	gain (kind, name, from = {}) {
		const key = `${kind}:${name}`;
		if (!this.gained.has(key)) this.gained.set(key, []);
		this.gained.get(key).push(from);
	}

	/**
	 * Mark in each Choice of skills, tools and languages what the character has from somewhere else. `known` has the
	 * options that would give nothing new. `twice` has those that are an answer already. Both: [{value, origin}]. A
	 * Choice with too few other options has no marks, so the player can still answer it.
	 */
	markKnown () {
		const place = new Map(this.choices.map((c, i) => [c.id, i]));
		this.choices.forEach((c, i) => {
			if (c.type !== "pick" || !GAIN_KINDS.has(c.labelKey)) return;
			const elsewhere = new Map();
			for (const {value} of c.options) {
				const from = (this.gained.get(gainKey(c, value)) || []).filter(g => g.id !== c.id);
				if (from.length) elsewhere.set(value, from);
			}
			const enough = c.options.length - elsewhere.size >= (c.count || 1);
			const marks = [...elsewhere].filter(([value]) => enough || c.given?.includes(value));
			const known = marks.filter(([value]) => !c.value.includes(value)).map(([value, from]) => ({value, origin: from[0].origin || null}));
			// Of two Choices with the same answer, the later one is the one to change.
			const twice = marks.filter(([value]) => c.value.includes(value)).flatMap(([value, from]) => {
				const first = from.find(g => !g.id || place.get(g.id) < i);
				return first ? [{value, origin: first.origin || null}] : [];
			});
			if (known.length) c.known = known;
			if (twice.length) c.twice = twice;
		});
	}

	addSkill (name, level = 1) {
		const skill = this.skills.find(name);
		if (!skill) return;
		const cur = this.prof.skills.get(skill) || 0;
		this.prof.skills.set(skill, Math.max(cur, level));
	}

	/**
	 * Apply a 5etools proficiency array (alternatives) of one kind.
	 * kind: skill | language | tool | weapon | armor | save
	 */
	applyProficiencies (kind, arr, idPrefix, origin) {
		if (!Array.isArray(arr) || !arr.length) return;
		let obj = arr[0];
		if (arr.length > 1) {
			const i = this.choose({id: `${idPrefix}:${kind}:alt`, type: "alt", labelKey: `choice.${kind}.alt`, origin, options: arr.map((a, ix) => ({value: ix, label: describeProfObject(a)}))});
			if (i == null) return;
			obj = arr[i];
		}
		if (!obj || typeof obj !== "object") return;
		const grant = v => this.grantProficiency(kind, v, {origin});
		// What the variant of the party adds for a new character: skills of its class, and skills in the place of others.
		const ofClass = kind === "skill" && idPrefix.endsWith(":class");
		const swaps = ofClass || (kind === "skill" && origin?.type === "background") ? this.skills.swaps : [];
		const added = ofClass ? [...swaps, ...this.skills.ofClass(origin.name)] : swaps;
		let n = 0;
		const pick = (labelKey, count, options) => {
			const id = `${idPrefix}:${kind}:${n++}`;
			const val = this.choose({id, type: "pick", labelKey, params: {count}, count, options, origin});
			(val || []).forEach(v => this.grantProficiency(kind, v, {id, origin}));
		};
		for (const [k, v] of Object.entries(obj)) {
			if (k === "choose") {
				const from = (v.from || []).map(x => lc(String(x).split("|")[0]));
				const count = v.count || 1;
				if (kind === "skill") pick("choice.skills", count, this.skillOptions(from.includes("anyskill") ? null : [...from, ...added]));
				else if (kind === "weapon" && v.fromFilter) pick("choice.weapon", count, this.weaponFilterOptions(v.fromFilter, `${idPrefix}:${kind}:${n}`));
				else pick(`choice.${kind}`, count, (kind === "save" ? this.withFree(from) : from).map(x => ({value: x, label: displayName(x)})));
			} else if (k === "any" || k === "anySkill") {
				const count = Number(v) || 1;
				if (kind === "skill") pick("choice.skills", count, this.skillOptions());
				else if (kind === "language") pick("choice.language", count, this.languageOptions());
				else if (kind === "tool") pick("choice.tool", count, this.toolOptionList("any"));
				else if (kind === "save") pick("choice.save", count, this.freeAbilities.map(a => ({value: a, label: a})));
			} else if (k === "all" && kind === "weapon" && v?.fromFilter) {
				const filter = readWeaponFilter(v.fromFilter);
				// A filter without a known category or property fits every weapon, so it gives nothing.
				const {categories, ranges, properties, without} = filter;
				if (!categories.length && !ranges.length && (filter.types.length || !properties.length)) continue;
				if (!ranges.length && !properties.length && !without.length) categories.forEach(grant); // the same as the categories by name
				else this.prof.weaponFilters.push(filter);
			} else if (k === "anyStandard") pick("choice.language", Number(v) || 1, this.languageOptions("standard"));
			else if (k === "anyExotic" || k === "anyRare") pick("choice.language", Number(v) || 1, this.languageOptions("exotic"));
			else if (k === "anyArtisansTool") pick("choice.tool", Number(v) || 1, this.toolOptionList("artisan"));
			else if (k === "anyMusicalInstrument") pick("choice.tool", Number(v) || 1, this.toolOptionList("instrument"));
			else if (k === "anyGamingSet") pick("choice.tool", Number(v) || 1, this.toolOptionList("gaming"));
			else if (k === "anyTool") pick("choice.tool", Number(v) || 1, this.toolOptionList("any"));
			else if (k === "other" || k === "anyLanguage") {
				if (k === "anyLanguage") pick("choice.language", Number(v) || 1, this.languageOptions());
			} else if ((v === true || typeof v === "number") && kind === "skill" && this.skills.all(k).length !== 1 && this.skills.replaces(k)) {
				// The variant of the party has no such skill. The player chooses among the ones in its place, or any other one.
				const instead = this.skills.all(k);
				const id = `${idPrefix}:skill:instead:${slug(k)}`;
				(this.choose({id, type: "pick", labelKey: "choice.skills", params: {count: 1}, count: 1, options: this.skillOptions(instead.length ? instead : null), origin}) || []).forEach(v => this.grantProficiency(kind, v, {id, origin}));
			} else if (v === true || typeof v === "number") {
				const name = lc(k.split("|")[0]);
				const instead = kind === "tool" ? this.skills.forTool(name) : swaps;
				const id = `${idPrefix}:${kind}:swap:${slug(name)}`;
				const [skill] = (instead.length && this.choose({id, type: "pick", labelKey: "choice.skillSwap", params: {name: displayName(name)}, count: 1, options: this.skillOptions(instead), optional: true, origin})) || [];
				if (skill) this.grantProficiency("skill", skill, {id, origin});
				else grant(k);
			}
		}
	}

	grantProficiency (kind, value, from) {
		const v = lc(String(value).split("|")[0]);
		if (["skill", "tool", "language"].includes(kind)) this.gain(kind, (kind === "skill" && this.skills.find(v)) || v, from);
		switch (kind) {
			case "skill": this.addSkill(v); break;
			case "language": this.prof.languages.add(v); break;
			case "tool": this.prof.tools.add(v); break;
			case "armor": this.prof.armor.add(v === "shields" ? "shield" : v); break;
			case "save": if (this.abilities.includes(v)) this.prof.saves.add(v); break;
			case "weapon":
				if (["simple", "martial", "firearms"].includes(v)) this.prof.weapons.add(v);
				else this.prof.weaponNames.add(v.replace(/s$/, ""));
				break;
			default: break;
		}
	}

	/** Combined skill/tool/language picks (e.g. the Skilled feat). */
	applySkillToolLanguage (arr, idPrefix, origin) {
		if (!Array.isArray(arr) || !arr.length) return;
		const obj = arr[0];
		(obj.choose || []).forEach((ch, i) => {
			const options = [];
			for (const f of ch.from || []) {
				if (f === "anySkill") options.push(...this.skillOptions().map(o => ({...o, group: "skill", value: `skill:${o.value}`, ...(o.was ? {was: o.was.map(w => `skill:${w}`)} : {})})));
				else if (f === "anyTool") options.push(...this.toolOptionList("any").map(o => ({value: `tool:${o.value}`, label: o.label, group: "tool"})));
				else if (f === "anyLanguage") options.push(...this.languageOptions().map(o => ({...o, value: `language:${o.value}`})));
			}
			const count = ch.count || 1;
			const id = `${idPrefix}:stl:${i}`;
			const val = this.choose({id, type: "pick", labelKey: "choice.skillToolLanguage", params: {count}, count, options, origin});
			for (const v of val || []) {
				const [kind, name] = v.split(/:(.+)/);
				this.grantProficiency(kind, name, {id, origin});
			}
		});
	}

	/** A list that has all six abilities has Sanity too. */
	withFree (from) {
		return ABILITIES.every(ab => from.includes(ab)) ? [...new Set([...from, ...this.freeAbilities])] : from;
	}

	/** Ability score increases: `ability` is an array of alternatives. */
	applyAbility (arr, idPrefix, origin) {
		if (!Array.isArray(arr) || !arr.length) return;
		let alt = arr[0];
		if (arr.length > 1) {
			const i = this.choose({id: `${idPrefix}:ability:alt`, type: "alt", labelKey: "choice.ability", origin, options: arr.map((a, ix) => ({value: ix, label: describeAbilityAlt(a)}))});
			if (i == null) return;
			alt = arr[i];
		}
		for (const ab of ABILITIES) {
			if (typeof alt[ab] === "number") this.abilityParts.push({ability: ab, amount: alt[ab], origin, max: alt.max});
		}
		if (alt.choose) {
			const spec = normaliseAbilitySpec(alt.choose);
			spec.from = this.withFree(spec.from);
			const val = this.choose({id: `${idPrefix}:ability`, type: "ability", labelKey: "choice.ability", origin, spec, fixed: onlyAbilityValue(spec), params: {summary: describeAbilityAlt({choose: alt.choose})}});
			if (val) for (const [ab, amt] of Object.entries(val)) this.abilityParts.push({ability: ab, amount: amt, origin, max: alt.max || alt.choose.max});
		}
	}

	applyResistances (arr, idPrefix, origin, target = this.resist) {
		if (!Array.isArray(arr)) return;
		arr.forEach((r, i) => {
			if (typeof r === "string") target.add(lc(r));
			else if (r?.choose?.from) {
				const val = this.choose({id: `${idPrefix}:resist:${i}`, type: "pick", labelKey: "choice.resistance", count: r.choose.count || 1, params: {count: r.choose.count || 1}, origin, options: r.choose.from.map(x => ({value: lc(x), label: displayName(x)}))});
				(val || []).forEach(v => target.add(v));
			}
		});
	}

	applySenses (ent) {
		if (ent?.darkvision) this.senses.set("darkvision", Math.max(this.senses.get("darkvision") || 0, Number(ent.darkvision) || 0));
		if (ent?.blindsight) this.senses.set("blindsight", Math.max(this.senses.get("blindsight") || 0, Number(ent.blindsight) || 0));
		for (const s of ent?.senses || []) {
			for (const [k, v] of Object.entries(s || {})) {
				if (typeof v === "number") this.senses.set(lc(k), Math.max(this.senses.get(lc(k)) || 0, v));
			}
		}
		// "The range of your darkvision increases by 60 feet": a range that the character does not have starts at 0.
		for (const s of ent?.bonusSenses || []) {
			for (const [k, v] of Object.entries(s || {})) if (typeof v === "number") this.senses.set(lc(k), (this.senses.get(lc(k)) || 0) + v);
		}
	}

	/** Feats granted by species/backgrounds (`feats` arrays). */
	applyFeatGrants (arr, idPrefix, origin, level) {
		if (!Array.isArray(arr) || !arr.length) return;
		const obj = arr[0];
		let n = 0;
		for (const [k, v] of Object.entries(obj)) {
			if (k === "anyFromCategory") {
				const count = v.count || 1;
				for (let i = 0; i < count; ++i) this.chooseFeat({id: `${idPrefix}:feat:${n++}`, categories: v.category, origin, level});
			} else if (k === "any") {
				for (let i = 0; i < (Number(v) || 1); ++i) this.chooseFeat({id: `${idPrefix}:feat:${n++}`, categories: null, origin, level});
			} else if (v === true) {
				const {key} = parseUid(k, "PHB");
				this.featQueue.push({key, originId: `${idPrefix}:feat:${n++}`, origin, level});
			}
		}
	}

	/** The feats a decision offers. `level` is the character level of the decision, `keep` the stored answer. */
	featOptions (categories, level, keep = null) {
		const out = [];
		for (const f of this.idx.feats.values()) {
			if (entKey(f.name, f.source) !== keep && featLevel(f) > level) continue;
			if (!this.allowSource(f.source)) continue;
			if (f._versionOf) continue;
			if (!this.fits(f, "feat")) continue;
			if (categories && !categories.includes(f.category)) continue;
			out.push({value: entKey(f.name, f.source), label: f.name, source: f.source, entity: {kind: "feat", key: entKey(f.name, f.source)}});
		}
		return out.sort((a, b) => a.label.localeCompare(b.label));
	}

	chooseFeat ({id, categories, origin, level}) {
		const names = [...new Set((categories || []).map(c => FEAT_CATEGORY_NAMES.get(c) || c))].join(", ");
		// Species and backgrounds grant their feats at level 1. A class grants them at the level that reaches the feature.
		const options = this.featOptions(categories, origin?.charLevel ?? 1, this.stored(id));
		const key = this.choose({id, type: "entity", kind: "feat", labelKey: categories ? "choice.featCategory" : "choice.feat", params: {categories: names}, origin, options, level});
		this.featQueue.push({key, originId: id, origin, level});
		return key;
	}

	/**
	 * The spellcasting ability of the class that gives a spell: through a class, a subclass or one of their
	 * optional features (such as invocations). null for every other origin.
	 */
	classSpellAbility (origin) {
		const owner = origin?.type === "optionalfeature" ? origin.from : origin;
		if (owner?.type !== "class" && owner?.type !== "subclass") return null;
		const cls = this.idx.classes.get(owner.classKey);
		const ability = cls?.spellcastingAbility || this.subclassByClass.get(owner.classKey)?.sc?.spellcastingAbility;
		return ABILITIES.includes(ability) ? ability : null;
	}

	/** The alternatives of `additionalSpells`. One without a name says which spells it gives. */
	spellBlockOptions (arr) {
		const labels = arr.map(b => String(b?.name || "") || spellBlockLabel(b, ref => this.findSpell(ref).name));
		// Two blocks can differ in more than the label says.
		return labels.map((label, value) => ({value, label: !label ? `Option ${value + 1}` : labels.indexOf(label) !== labels.lastIndexOf(label) ? `${label} (${value + 1})` : label}));
	}

	/**
	 * additionalSpells: array of alternative blocks. levelBase: "character" | class level getter
	 * `entries` is the text of the origin. It can allow spell slots for a spell with a free use.
	 */
	applyAdditionalSpells (arr, idPrefix, origin, {currentLevel, inheritAbility, alwaysPreparedClass, countsAgainstKnown = false, entries = null} = {}) {
		if (!Array.isArray(arr) || !arr.length) return;
		const withSlots = allowsSlots(entries);
		let block = arr[0];
		if (arr.length > 1) {
			const i = this.choose({id: `${idPrefix}:spells:alt`, type: "alt", labelKey: "choice.spellOption", origin, options: this.spellBlockOptions(arr)});
			if (i == null) return;
			block = arr[i];
		}
		let ability = null;
		const firstGrant = this.spellGrants.length;
		const abilityId = `${idPrefix}:spells:ability`;
		if (typeof block.ability === "string" && block.ability !== "inherit") ability = block.ability;
		else if (block.ability === "inherit") ability = inheritAbility || null;
		else if (block.ability?.choose) {
			const v = this.choose({id: abilityId, type: "pick", count: 1, params: {count: 1}, labelKey: "choice.spellAbility", origin, options: block.ability.choose.map(a => ({value: a, label: a.toUpperCase()}))});
			ability = v?.[0] || null;
		}
		if (!ABILITIES.includes(ability)) ability = null;
		// Most class and subclass data names no ability (or "inherit"): then the spells use the spellcasting ability of the class.
		if (!ability && (block.ability == null || block.ability === "inherit")) ability = this.classSpellAbility(origin);
		const lvl = currentLevel ?? this.totalLevel;
		const counted = countsAgainstKnown && alwaysPreparedClass;
		const slotLevel = alwaysPreparedClass ? this.slotLevelOf(alwaysPreparedClass) : null;
		const handleList = (list, kind, lvlKey, uses) => {
			const limited = kind === "innate" && Boolean(uses?.per) && uses.per !== "resource";
			const slots = withSlots && limited;
			// "1e" gives one use for each spell. With "1", all spells of the list share the use.
			const useList = limited && !uses.each ? `${idPrefix}:${lvlKey}:${uses.per}:${uses.by || uses.count}` : null;
			// A list without class levels: a class has a spell only when its slots reach the level of the spell.
			const inReach = level => !lvlKey.startsWith("_") || !["known", "prepared"].includes(kind) || slotLevel === null || !(level > slotLevel);
			(Array.isArray(list) ? list : []).forEach((sp, i) => {
				if (typeof sp === "string") {
					const {ent, key, name, source} = this.findSpell(sp);
					if (!inReach(ent?.level)) return;
					if (!ent && kind !== "expanded") this.missingSpell({key, name, source, origin, usage: grantUsage({kind, uses})});
					this.spellGrants.push({key, name, source, kind, uses, useList, slots, ability, origin, minLevel: lvlKey, alwaysPreparedClass, cantrip: sp.includes("#c")});
					if (counted && kind === "known") this.reserveKnown(alwaysPreparedClass, 1);
				} else if (sp?.choose != null) {
					// A choice is a filter as text, or a fixed list: {from: [names], count}. Any other form offers nothing,
					// because a filter that the app cannot read would offer every spell.
					const filter = typeof sp.choose === "string" ? sp.choose : null;
					const from = Array.isArray(sp.choose.from) ? sp.choose.from : null;
					if (filter === null && !from) return;
					const count = sp.count || sp.choose.count || 1;
					// Ritual Caster: the spells can only be cast as rituals, so they have no daily uses.
					const ritualOnly = filter !== null && /components & miscellaneous=[^|]*ritual/i.test(filter);
					const options = (from ? this.fixedListOptions(from) : this.spellChoiceOptions(filter)).filter(o => inReach(this.idx.spells.get(o.value)?.level));
					const v = this.choose({id: `${idPrefix}:spells:${kind}:${lvlKey}:${i}`, type: "pick", kind: "spell", count, params: {count}, labelKey: "choice.spell", origin, options});
					for (const key of v || []) {
						const s = this.idx.spells.get(key);
						if (s) this.spellGrants.push({key, name: s.name, source: s.source, kind, uses: ritualOnly ? {ritual: true} : uses, useList, slots: slots && !ritualOnly, ability, origin, minLevel: lvlKey, alwaysPreparedClass});
					}
					if (counted && kind === "known") this.reserveKnown(alwaysPreparedClass, count);
				} else if (sp?.all != null) {
					// Every spell matching the filter (e.g. Divine Soul: all cleric spells join the sorcerer list).
					for (const o of this.spellChoiceOptions(String(sp.all))) if (inReach(this.idx.spells.get(o.value)?.level)) this.spellGrants.push({key: o.value, name: o.label, source: o.source, kind, uses, useList, ability, origin, minLevel: lvlKey, alwaysPreparedClass, viaAll: true});
				}
			});
		};
		// "s1".."s9" keys are spell levels: the spells come when the class has slots of this level. `spellListOptions` limits
		// the expanded lists, because a spell scroll needs the whole list.
		const levelOk = (k, kind) => k === "_" || (/^s\d$/.test(k) ? kind === "expanded" || slotLevel === null || Number(k.slice(1)) <= slotLevel : Number(k) <= lvl);
		for (const kind of ["known", "prepared", "expanded"]) {
			const byLevel = block[kind];
			if (!byLevel) continue;
			for (const [k, list] of Object.entries(byLevel)) {
				if (!levelOk(k, kind)) continue;
				if (Array.isArray(list)) handleList(list, kind, k);
				else if (list && typeof list === "object") {
					for (const [sub, sublist] of Object.entries(list)) handleList(sublist, kind, `${k}${sub === "_" ? "" : `-${sub}`}`);
				}
			}
		}
		if (block.innate) {
			for (const [k, byFreq] of Object.entries(block.innate)) {
				if (!levelOk(k, "innate")) continue;
				if (Array.isArray(byFreq)) {
					handleList(byFreq, "innate", k, {will: true});
					continue;
				}
				for (const [freq, val] of Object.entries(byFreq || {})) {
					if (freq === "will" || freq === "ritual") handleList(val, "innate", k, {[freq]: true});
					else if (val && typeof val === "object") {
						// "resource": the spell costs points of a class resource (ki, focus) instead of daily uses.
						for (const [n, list] of Object.entries(val)) handleList(list, "innate", k, {per: freq, ...useCount(n), each: String(n).endsWith("e"), resourceName: freq === "resource" ? String(block.resourceName || "").slice(0, 40) || null : undefined});
					}
				}
			}
		}
		// The question for the ability names the spells that it is for.
		const asked = this.choices.find(c => c.id === abilityId);
		if (asked) asked.spells = [...new Set(this.spellGrants.slice(firstGrant).filter(g => !g.viaAll).map(g => g.name))];
	}

	/** The class or its subclass, whichever has the spellcasting, or null. */
	casterOf (ck) {
		const cls = this.idx.classes.get(ck);
		const sc = this.subclassByClass.get(ck)?.sc;
		return cls?.casterProgression ? cls : sc?.casterProgression ? sc : null;
	}

	/** The highest level of the spell slots that a class has at its level. 0: no slots yet. null: no spellcasting, or no table of slots. */
	slotLevelOf (ck) {
		const src = this.casterOf(ck);
		if (!src) return null;
		const cl = this.classLevels.get(ck) || 0;
		if (src.casterProgression === "pact") return pactSlotsAt(this.idx.classes.get(ck), cl)?.level ?? null;
		return slotRowAt(src, cl)?.reduce((max, n, i) => (n > 0 ? i + 1 : max), 0) ?? null;
	}

	/**
	 * Spells matching a 5etools filter such as "level=0|class=Wizard", "level=1|school=E;D",
	 * "source=EGW;!XGE" or "level=1|components & miscellaneous=ritual". An empty filter matches every spell.
	 */
	spellChoiceOptions (filterStr) {
		const filter = readFilter(filterStr);
		const [levels, schools, classes] = ["level", "school", "class"].map(k => filter.get(k));
		const sources = filter.get("source") || [];
		const srcYes = sources.filter(x => !x.startsWith("!"));
		const srcNo = sources.filter(x => x.startsWith("!")).map(x => x.slice(1));
		const misc = filter.get("components & miscellaneous") || [];
		const out = [];
		for (const sp of this.idx.spells.values()) {
			if (!this.allowSource(sp.source)) continue;
			if (!this.spellFits(sp)) continue;
			if (levels && !levels.includes(String(sp.level))) continue;
			if (schools && !schools.includes(lc(sp.school))) continue;
			if (srcYes.length && !srcYes.includes(lc(sp.source))) continue;
			if (srcNo.includes(lc(sp.source))) continue;
			if (misc.includes("ritual") && !sp.meta?.ritual) continue;
			if (misc.includes("concentration") && !(sp.duration || []).some(d => d?.concentration)) continue;
			if (classes) {
				const keys = (sp._classes || []).concat(sp._classVariants || []);
				const coreSrc = this.ruleset === "2024" ? "xphb" : "phb";
				const ok = classes.some(c => (this.idx.classes.has(`${c}|${coreSrc}`) ? keys.includes(`${c}|${coreSrc}`) : keys.some(k => k.startsWith(`${c}|`))));
				if (!ok) continue;
			}
			out.push({value: entKey(sp.name, sp.source), label: sp.name, source: sp.source, entity: {kind: "spell", key: entKey(sp.name, sp.source)}});
		}
		return out.sort((a, b) => a.label.localeCompare(b.label));
	}

	/**
	 * The spells of a fixed list, each as "name" or "name|source", with an optional "#c" for a cantrip. A name without
	 * a source means the core book of the ruleset. Where the data has no spell under that key, as for a homebrew list
	 * that names a spell of another book without it, the name alone counts.
	 */
	fixedListOptions (from) {
		const core = this.ruleset === "2024" ? "XPHB" : "PHB";
		const found = new Map();
		for (const uid of from.slice(0, MAX_LISTED_SPELLS)) {
			if (typeof uid !== "string") continue;
			const {name, key} = parseUid(uid, core);
			const exact = this.idx.spells.get(key);
			const sp = exact && this.allowSource(exact.source) ? exact : this.spellByName(name);
			if (sp) found.set(entKey(sp.name, sp.source), sp);
		}
		return [...found].map(([key, sp]) => ({value: key, label: sp.name, source: sp.source, entity: {kind: "spell", key}})).sort((a, b) => a.label.localeCompare(b.label));
	}

	/**
	 * The spell that a reference means: "name", "name|source" or with a "#c" for a cantrip. A name without a source
	 * means the core book of the ruleset. Homebrew often names the wrong book, or a book that this server does not
	 * have. Then the name alone counts. `ent` is null when the data has no such spell. The name is good to show then.
	 */
	findSpell (ref) {
		const uid = parseUid(ref, this.ruleset === "2024" ? "XPHB" : "PHB");
		const ent = this.idx.spells.get(uid.key) || this.spellByName(uid.name);
		return ent ? {ent, key: entKey(ent.name, ent.source), name: ent.name, source: ent.source} : {ent: null, key: uid.key, name: displayName(uid.name), source: uid.source.toUpperCase()};
	}

	/** A spell that the character has by the rules, but that the data does not have. The sheet and the notes name it. */
	missingSpell ({key, name, source, origin, usage}) {
		const known = this.idx.sourceById.get(lc(source));
		const from = {type: origin?.type || "", name: origin?.name || ""};
		const row = this.missingSpells.get(`${key}|${from.name}`);
		if (row) {
			if (!row.usage.some(u => JSON.stringify(u) === JSON.stringify(usage))) row.usage.push(usage);
			return;
		}
		const blocked = Boolean(known?.blocked);
		this.missingSpells.set(`${key}|${from.name}`, {key, name, source: known?.id || source, blocked, from, usage: [usage]});
		this.warn(blocked ? "warn.blockedSpell" : "warn.unknownSpell", {spell: name, source: known?.id || source, from: from.name});
	}

	/**
	 * The spell that a name means when the data does not have it in the named book, or null. The
	 * spell that replaced it (`reprintedAs`) comes first, then a spell with the same name.
	 */
	spellByName (name) {
		const wanted = plainName(name);
		const usable = sp => Boolean(sp) && this.allowSource(sp.source) && this.spellFits(sp);
		const named = [...this.idx.spells.values()].filter(sp => plainName(sp.name) === wanted);
		for (const sp of named) {
			for (const ref of Array.isArray(sp.reprintedAs) ? sp.reprintedAs : []) {
				const next = this.idx.spells.get(parseUid(typeof ref === "string" ? ref : ref?.uid || "").key);
				if (usable(next)) return next;
			}
		}
		return named.find(usable) || null;
	}

	spellFits (sp) {
		return spellFitsRuleset(this.idx, sp, this.ruleset);
	}

	reserveKnown (ck, n) {
		this.knownReserved = this.knownReserved || new Map();
		this.knownReserved.set(ck, (this.knownReserved.get(ck) || 0) + n);
	}

	// ---------------------------------------------------------------------------------------------
	// Species

	processSpecies () {
		const sel = this.char.species || {};
		const base = sel.key ? this.idx.races.get(lc(sel.key)) : null;
		if (!base) {
			this.choices.push({id: "species", type: "species", labelKey: "choice.species", origin: {type: "species"}, missing: true, value: null});
			return;
		}
		let race = base;
		if (base._hasSubraces) {
			// The same subrace can be printed in several books (Eladrin: DMG and MTF): offer the newest print.
			const published = s => this.idx.sourceById.get(lc(s.source))?.published || "";
			const byName = new Map();
			for (const s of (this.idx.subracesByBase.get(entKey(base.name, base.source)) || []).filter(x => this.allowSource(x.source))) {
				const name = lc(s._subraceName || "standard");
				const prev = byName.get(name);
				if (!prev || published(s) > published(prev)) byName.set(name, s);
			}
			const storedSub = this.stored("species:subrace");
			for (const s of this.idx.subracesByBase.get(entKey(base.name, base.source)) || []) {
				if (entKey(s.name, s.source) === storedSub && this.allowSource(s.source)) byName.set(lc(s._subraceName || "standard"), s);
			}
			const subs = [...byName.values()];
			const opts = subs.map(s => ({value: entKey(s.name, s.source), label: s._subraceName || "Standard", source: s.source}));
			const k = this.choose({id: "species:subrace", type: "entity", kind: "subrace", labelKey: "choice.subrace", origin: {type: "species", name: base.name}, options: opts});
			if (k) race = this.idx.subraces.get(k) || base;
		}
		const versions = (this.idx.versionsByBase.get(entKey(base.name, base.source)) || []).map(v => settleVariant(base, v));
		const variants = speciesVariants(base, versions, v => entKey(v.name, v.source));
		if (variants && Math.max(1, this.totalLevel) >= variants.level) {
			const old = variants.required ? variantOfOptions(base, versions, id => this.stored(id)) : null;
			const k = this.choose({
				id: "species:version", type: "entity", kind: "race", labelKey: variants.group ? "choice.speciesGroup" : variants.required ? "choice.speciesKind" : "choice.speciesVariant",
				params: variants.group ? {name: variants.group} : undefined, origin: {type: "species", name: base.name}, options: variants.options, optional: !variants.required,
				fallback: old ? entKey(old.name, old.source) : undefined,
			});
			if (k) race = versions.find(v => entKey(v.name, v.source) === k) || race;
		}
		if (variants?.required && race === base) race = withoutVariantOptions(base, versions);
		this.species = race;
		const origin = {type: "species", name: race.name};
		const P = "species";

		const sizes = (race.size || ["M"]).map(String);
		if (sizes.length > 1) {
			const v = this.choose({id: `${P}:size`, type: "pick", count: 1, params: {count: 1}, labelKey: "choice.size", origin, options: sizes.map(s => ({value: s, label: SIZE_NAMES[s] || s, labelKey: `size.${s}`}))});
			this.size = v?.[0] || sizes[sizes.length - 1];
		} else this.size = sizes[0];

		if (typeof race.speed === "number") this.speed = {walk: race.speed};
		else if (race.speed && typeof race.speed === "object") {
			this.speed = {};
			for (const [k, v] of Object.entries(race.speed)) {
				if (!SPEED_KINDS.has(k)) continue; // `canHover` is no speed
				if (typeof v === "number") this.speed[k] = v;
				else if (v === true) this.speed[k] = "walk";
				else if (v?.number) this.speed[k] = v.number;
			}
			if (!this.speed.walk) this.speed.walk = 30;
		}

		// 2024: ability increases come from the background. Species from older books lose theirs
		// (PHB 2024, "Backgrounds and Species from Older Books").
		if (this.ruleset !== "2024") this.applyAbility(race.ability, P, origin);
		this.noteData(race);
		this.applyGrants(race, P, origin);
		this.applyFeatGrants(race.feats, P, origin, 1);
		this.applyAdditionalSpells(race.additionalSpells, P, origin, {currentLevel: Math.max(1, this.totalLevel), entries: race.entries});

		const traits = speciesTraits(race, this.idx);
		if (traits) this.processSpeciesTraits(race, traits, origin);
		for (const op of race.optionalfeatureProgression || []) this.registerOptPool(op, "species", Math.max(1, this.totalLevel), origin);

		const FLUFF_TRAITS = new Set(["age", "alignment", "size", "languages", "speed", "creature type", "ability score increase", "ability score increases"]);
		for (const ent of race.entries || []) {
			// The list of the usual traits is no trait: the ones that the player chose stand on their own.
			if (traits && /\{@optfeature |\|optionalfeatures\|/.test(JSON.stringify(ent))) continue;
			if (!ent?.name || FLUFF_TRAITS.has(lc(ent.name))) continue;
			this.features.push({name: ent.name, source: race.source, origin, entries: ent.entries || [], speciesTrait: true, ref: {prop: "raceFeature", raceName: race.name, raceSource: race.source}});
			this.chooseTraitOptions(ent, race, origin);
		}
		// A lineage picked as a spell alternative (e.g. 2024 elf "Drow") also has the other effects of the
		// matching version entity ("Elf; Drow Lineage": darkvision 120, Wood Elf speed 35).
		const altC = this.choices.find(c => c.id === `${P}:spells:alt` && !c.missing);
		const altName = altC && Array.isArray(race.additionalSpells) ? race.additionalSpells[altC.value]?.name : null;
		if (altName && race === base && !variants?.required) {
			const ver = versions.find(v => lc(v.name).includes(lc(altName)));
			if (ver) {
				if (ver.darkvision) this.senses.set("darkvision", Math.max(this.senses.get("darkvision") || 0, Number(ver.darkvision) || 0));
				const vs = typeof ver.speed === "number" ? ver.speed : ver.speed?.walk;
				if (typeof vs === "number") this.speed.walk = Math.max(this.speed.walk, vs);
			}
		}
	}

	/** The options that a trait gives for good at a level. Each one is a trait of its own, with the values in its text. */
	chooseTraitOptions (trait, race, origin) {
		const taken = new Set();
		for (const {level, options} of traitOptions(trait)) {
			if (Math.max(1, this.totalLevel) < level) continue;
			const left = new Map(options.map(o => [slug(o.name), o]).filter(([value]) => !taken.has(value)));
			const picked = this.choose({
				id: `species:option:${slug(trait.name)}:${level}`, type: "pick", count: 1, params: {count: 1, name: trait.name, level}, labelKey: level > 1 ? "choice.featureOptionLevel" : "choice.featureOption", origin: {...origin, feature: trait.name},
				options: [...left].map(([value, o]) => ({value, label: o.name, source: race.source, summary: summarizeEntries(o.entries, 200)})),
			});
			for (const value of picked || []) {
				taken.add(value);
				const option = {...left.get(value), source: race.source};
				this.addFeature(option, origin, {speciesTrait: true, traitOption: true});
				this.applyFixedValues(option);
			}
		}
	}

	/** A species that the player builds from a list of traits. The usual traits are only a suggestion (see species.js). */
	processSpeciesTraits (race, traits, origin) {
		let limit = traits.count;
		if (traits.fewer && (!traits.fewer.small || this.size === "S")) {
			const walk = Number(this.speed.walk) || 30;
			const v = this.choose({id: "species:slower", type: "alt", labelKey: "choice.slower", origin, optional: true, fallback: 0, options: [
				{value: 0, label: `${walk} ft.`, labelKey: "choice.slower.option", params: {speed: walk, n: limit}},
				{value: 1, label: `${walk - traits.fewer.feet} ft.`, labelKey: "choice.slower.option", params: {speed: walk - traits.fewer.feet, n: limit + 1}},
			]});
			if (v === 1) {
				this.speed.walk = walk - traits.fewer.feet;
				limit++;
			}
		}
		const id = "species:traits";
		const raw = new Set((Array.isArray(this.char.pools?.[id]) ? this.char.pools[id] : []).map(String));
		const options = [];
		for (const of of this.idx.optionalfeatures.values()) {
			if (!(of.featureType || []).some(x => traits.types.includes(lc(x))) || !this.allowSource(of.source) || !this.fits(of, "optionalfeature")) continue;
			// A trait whose text has an effect for a further pick can stand on the list again.
			options.push(...this.optionEntries(of, raw, textGrants(of).times));
		}
		options.sort((a, b) => a.label.localeCompare(b.label));
		const value = this.poolValue(id, options, limit).slice(0, limit);
		const offered = new Set(options.map(o => o.entity.key));
		const suggested = traits.suggested.filter(k => offered.has(k.split("*")[0]));
		this.pools.push({id, kind: "optionalfeature", labelKey: "pool.speciesTraits", params: {name: race.name}, limit, options, value, origin, types: traits.types, suggested});
		// A further pick of a trait can depend on the first one, so the first picks count first.
		const picks = value.map(v => ({v, key: v.split("*")[0], n: Number(v.split("*")[1]) || 1})).sort((a, b) => a.n - b.n);
		for (const {v, key, n} of picks) {
			const of = this.idx.optionalfeatures.get(key);
			this.optionPicks.set(key, n);
			// The decisions of a trait name the trait, not only the species.
			this.gainOption(of, `species:trait:${slug(v)}`, {...origin, feature: n > 1 ? `${of.name} (×${n})` : of.name}, {optionalfeature: true, speciesTrait: true}, n);
		}
	}

	// ---------------------------------------------------------------------------------------------
	// Background

	/** 2024 rules: every character knows Common plus two standard languages (PHB 2024, step 2). */
	processCreationLanguages () {
		if (this.ruleset !== "2024") return;
		this.grantProficiency("language", "common", {origin: {type: "rules"}});
		const [id, origin, options] = ["origin:languages", {type: "background", name: "Languages"}, this.languageOptions("standard")];
		const given = options.filter(o => o.value === "common").map(o => o.value);
		const v = this.choose({id, type: "pick", count: 2, params: {count: 2}, labelKey: "choice.language", origin, options, given});
		(v || []).forEach(l => this.grantProficiency("language", l, {id, origin}));
	}

	processBackground () {
		const key = this.char.background?.key;
		const bg = key ? this.idx.backgrounds.get(lc(key)) : null;
		if (!bg) {
			this.choices.push({id: "background", type: "background", labelKey: "choice.background", origin: {type: "background"}, missing: true, value: null});
			return;
		}
		this.background = bg;
		const customName = this.char.background?.customName ? String(this.char.background.customName).slice(0, 80) : null;
		const origin = {type: "background", name: customName || bg.name};
		const P = "bg";
		// 2024 rules with a background from an older book: it gives the 2024 ability increases (any three
		// abilities) and an Origin feat (PHB 2024, "Backgrounds and Species from Older Books").
		const older2024 = this.ruleset === "2024" && !bg.ability && !bg._custom;
		this.applyAbility(older2024 ? flexibleAbility(ABILITIES) : bg.ability, P, origin);
		this.noteData(bg);
		// "skillToolLanguageProficiencies" already contains the language and tool options where both exist.
		this.applyGrants(bg.skillToolLanguageProficiencies ? {...bg, languageProficiencies: null, toolProficiencies: null} : bg, P, origin);
		if (older2024 && !bg.feats) this.applyFeatGrants([{anyFromCategory: {category: ["O"], count: 1}}], P, origin, 1);
		else this.applyFeatGrants(bg.feats, P, origin, 1);
		for (const op of bg.optionalfeatureProgression || []) this.registerOptPool(op, P, Math.max(1, this.totalLevel), origin);
		// 2014 custom background: the feature of any background.
		if (bg._custom && this.ruleset === "2014") {
			const options = [...this.idx.backgrounds.values()]
				.filter(b => !b._custom && this.allowSource(b.source) && this.fits(b, "background") && (b.entries || []).some(e => e?.data?.isFeature || /^feature/i.test(e?.name || "")))
				.map(b => ({value: entKey(b.name, b.source), label: b.name, source: b.source, entity: {kind: "background", key: entKey(b.name, b.source)}}))
				.sort((a, b2) => a.label.localeCompare(b2.label));
			const pick = this.choose({id: `${P}:featureFrom`, type: "entity", kind: "background", labelKey: "choice.backgroundFeature", origin, options});
			const src = pick ? this.idx.backgrounds.get(pick) : null;
			for (const ent of src?.entries || []) {
				if (ent?.data?.isFeature || (ent?.name && /^feature/i.test(ent.name))) this.features.push({name: ent.name.replace(/^Feature:\s*/i, ""), source: src.source, origin, entries: ent.entries || []});
			}
		}
		this.applyAdditionalSpells(bg.additionalSpells, P, origin, {currentLevel: Math.max(1, this.totalLevel), entries: bg.entries});
		if (!bg._custom) {
			for (const ent of bg.entries || []) {
				if (ent?.name && /^feature/i.test(ent.name)) this.features.push({name: ent.name.replace(/^Feature:\s*/i, ""), source: bg.source, origin, entries: ent.entries || []});
			}
		}
	}

	// ---------------------------------------------------------------------------------------------
	// Classes and levels

	processLevels () {
		const levels = Array.isArray(this.char.levels) ? this.char.levels : [];
		if (!levels.length) this.choices.push({id: "class", type: "class", labelKey: "choice.class", origin: {type: "class"}, missing: true, value: null});
		const counters = new Map();
		levels.forEach((L, i) => {
			const n = i + 1;
			const cls = this.idx.classes.get(lc(L?.class));
			if (!cls) {
				this.warn("warn.unknownClass", {level: n, key: L?.class});
				return;
			}
			const ck = classKey(cls);
			const cl = (counters.get(ck) || 0) + 1;
			counters.set(ck, cl);
			this.classLevels.set(ck, cl);
			if (!this.classOrder.includes(ck)) this.classOrder.push(ck);
			const origin = {type: "class", name: cls.name, level: cl, charLevel: n, classKey: ck};
			const P = `L${n}`;

			// Hit points
			const faces = cls.hd?.faces || 8;
			let hp;
			if (n === 1) hp = faces;
			else if (Number.isInteger(L.hp) && L.hp >= 1 && L.hp <= faces) hp = L.hp;
			else hp = Math.floor(faces / 2) + 1;
			this.hpLevelRolls.push({level: n, classKey: ck, faces, value: hp, rolled: n > 1 && Number.isInteger(L.hp)});

			if (cl === 1) {
				this.noteData(cls);
				if (n === 1) this.applyStartingProficiencies(cls, P, origin);
				else this.applyMulticlass(cls, P, origin);
			}

			// Class features at this class level. A class that reskins another one (for example the
			// World of Warcraft "Druid", a copy of the 2024 Druid) has the features of that class as its own.
			const ownSources = classOwnSources(cls);
			// An optional feature that the player uses can replace a standard feature of the same level
			// (Tasha's: Favored Foe replaces Favored Enemy). The standard feature is then left out.
			const replacedHere = new Set();
			for (const ref of cls.classFeatures || []) {
				const uid = typeof ref === "string" ? ref : ref.classFeature;
				if (Number(String(uid).split("|")[3]) !== cl) continue;
				const f = getClassFeature(this.idx, uid);
				if (!f || !(f.isClassFeatureVariant || !ownSources.has(lc(f.source)))) continue;
				if (Number(this.stored(`${P}:ocf:${slug(f.name)}`)) !== 1) continue;
				for (const name of replacedFeatures(f)) replacedHere.add(lc(name));
			}
			let gainsSubclass = false;
			for (const ref of cls.classFeatures || []) {
				const uid = typeof ref === "string" ? ref : ref.classFeature;
				const feat = getClassFeature(this.idx, uid);
				const lvl = Number(String(uid).split("|")[3]);
				if (lvl !== cl) continue;
				if (typeof ref === "object" && ref.gainSubclassFeature) gainsSubclass = true;
				if (!feat) {
					this.warn("warn.missingFeature", {uid});
					continue;
				}
				const own = ownSources.has(lc(feat.source));
				if (!own && !this.allowSource(feat.source)) continue;
				if (own && !feat.isClassFeatureVariant && replacedHere.has(lc(feat.name))) continue;
				// Optional class features (TCE variants, additions from other books) only apply when chosen.
				if (feat.isClassFeatureVariant || !own) {
					const replaces = replacedFeatures(feat);
					const help = {name: feat.name, text: summarizeEntries(withoutOptionalMarker(feat.entries), 260), source: feat.source, replaces: replaces.length ? replaces : null, adds: !replaces.length && lc(feat.source) === "tce", optional: true};
					const use = this.choose({id: `${P}:ocf:${slug(feat.name)}`, type: "alt", labelKey: "choice.optionalFeature", params: {name: feat.name}, origin, optional: true, help,
						options: [{value: 0, label: "no", labelKey: "choice.optionalFeature.no"}, {value: 1, label: "yes", labelKey: "choice.optionalFeature.yes"}]});
					if (use !== 1) continue;
				}
				this.gainFeature(feat, origin, {classKey: ck}, P);
				this.handleClassFeature(feat, cls, cl, n, P, origin);
				this.chooseFeatureOptions(feat, `${P}:fo`, origin, ck, ref => {
					const sub = getClassFeature(this.idx, ref);
					if (sub) {
						this.gainFeature(sub, origin, {classKey: ck}, P, boundByState(feat, ref));
						this.handleClassFeature(sub, cls, cl, n, P, origin);
					}
				});
			}
			if (gainsSubclass && !this.subclassByClass.has(ck)) this.chooseSubclass(cls, cl, n, origin);
			// Homebrew can have subclass features at a level where the class has no place for them.
			if (this.subclassByClass.has(ck)) this.processSubclass(cls, cl, n, P, gainsSubclass);

			// Feat progression (2024: Fighting Style, Epic Boon, ...)
			this.chooseProgressionFeats(cls, P, origin, n, progression => progressionAt(progression, cl) - progressionAt(progression, cl - 1));
			// Optional feature pools (invocations, metamagic, maneuvers, ...)
			for (const op of cls.optionalfeatureProgression || []) this.registerOptPool(op, `${ck}`, cl, {type: "class", name: cls.name, classKey: ck});
			// Weapon mastery: the number of this class at this class level replaces the number at the level before.
			if (cls.itemMasteriesProgression) {
				const own = this.classMasteries.get(ck) || {meleeOnly: this.meleeOnlyClass(cls)};
				this.classMasteries.set(ck, {...own, count: progressionAt(cls.itemMasteriesProgression, cl)});
			}
		});
		this.totalLevel = levels.length;
		this.pb = profBonus(Math.max(1, this.totalLevel));
	}

	applyStartingProficiencies (cls, P, origin) {
		const sp = cls.startingProficiencies || {};
		for (const ab of cls.proficiency || []) this.prof.saves.add(ab);
		if (sp.armorProficiencies) this.applyProficiencies("armor", sp.armorProficiencies, `${P}:class`, origin);
		else for (const a of sp.armor || []) this.grantProficiency("armor", stripTags(typeof a === "string" ? a : a?.proficiency || ""));
		if (sp.weaponProficiencies) this.applyProficiencies("weapon", sp.weaponProficiencies, `${P}:class`, origin);
		else for (const w of sp.weapons || []) this.grantProficiency("weapon", stripTags(typeof w === "string" ? w : w?.proficiency || ""));
		if (sp.toolProficiencies) this.applyProficiencies("tool", sp.toolProficiencies, `${P}:class`, origin);
		else for (const t of sp.tools || []) this.grantProficiency("tool", stripTags(String(t)), {origin});
		if (sp.skills) this.applyProficiencies("skill", sp.skills, `${P}:class`, origin);
	}

	applyMulticlass (cls, P, origin) {
		const mc = cls.multiclassing || {};
		if (!this.opts.skipPrereqs) {
			// Evaluated later once ability scores are known. Both the new class and the class the
			// character already has must meet their requirements (PHB, multiclassing).
			this.multiclassChecks = this.multiclassChecks || [];
			const first = this.idx.classes.get(this.classOrder[0]);
			for (const each of first && first !== cls ? [first, cls] : [cls]) {
				const requirement = multiclassRequirement(each);
				if (requirement && !this.multiclassChecks.some(x => x.cls === each)) this.multiclassChecks.push({cls: each, requirement});
			}
		}
		const g = mc.proficienciesGained || {};
		if (g.armorProficiencies) this.applyProficiencies("armor", g.armorProficiencies, `${P}:mc`, origin);
		else for (const a of g.armor || []) this.grantProficiency("armor", stripTags(typeof a === "string" ? a : a?.proficiency || ""));
		if (g.weaponProficiencies) this.applyProficiencies("weapon", g.weaponProficiencies, `${P}:mc`, origin);
		else for (const w of g.weapons || []) this.grantProficiency("weapon", stripTags(typeof w === "string" ? w : w?.proficiency || ""));
		if (g.toolProficiencies) this.applyProficiencies("tool", g.toolProficiencies, `${P}:mc`, origin);
		else for (const t of g.tools || []) this.grantProficiency("tool", stripTags(String(t)), {origin});
		if (g.skills) this.applyProficiencies("skill", g.skills, `${P}:mc`, origin);
	}

	handleClassFeature (feat, cls, cl, n, P, origin) {
		const name = lc(feat.name);
		if (name === "ability score improvement") {
			if (this.ruleset === "2024") {
				// In the 2024 rules, this feature gives any feat that the character qualifies for, not only the one of the same name.
				this.chooseFeat({id: `${P}:asi`, categories: this.anyFeatCategories(n), origin: {...origin, feature: feat.name}, level: n});
			} else {
				const opts = [{value: "asi", label: "asi"}, ...this.featOptions(null, origin.charLevel, this.stored(`${P}:asi`)?.feat)];
				const v = this.choose({id: `${P}:asi`, type: "asi", labelKey: "choice.asiOrFeat", origin: {...origin, feature: feat.name}, options: opts, level: n, ...(this.more.length ? {from: this.freeAbilities} : {})});
				if (v?.mode === "asi") for (const [ab, amt] of Object.entries(v.bonuses)) this.abilityParts.push({ability: ab, amount: amt, origin});
				else if (v?.mode === "feat") this.featQueue.push({key: v.feat, originId: `${P}:asi`, origin, level: n});
				else if (!v) this.featQueue.push({key: null, originId: `${P}:asi`, origin, level: n});
			}
		}
	}

	/** The Decision for the subclass, at the first level where the class has a place for it. */
	chooseSubclass (cls, cl, n, origin) {
		const ck = classKey(cls);
		// The same subclass can exist in a 2014 and a 2024 book: offer the version of the ruleset.
		// A reskinned class also offers the subclasses of its base class (includeSubclassesFrom).
		const byName = new Map();
		const classKeys = subclassClassKeys(cls);
		for (const sc of classKeys.flatMap(k => this.idx.subclassesByClass.get(k) || [])) {
			if (!this.allowSource(sc.source)) continue;
			const name = lc(sc.name);
			const ed = this.idx.sourceById.get(lc(sc.source))?.edition;
			const prev = byName.get(name);
			const better = prev && (this.ruleset === "2024" ? ed === "2024" : ed !== "2024") && this.idx.sourceById.get(lc(prev.source))?.edition !== ed;
			if (!prev || better) byName.set(name, sc);
		}
		const options = [...byName.values()]
			.map(sc => ({value: subclassKey(sc), label: sc.name, source: sc.source, entity: {kind: "subclass", key: subclassKey(sc)}}))
			.sort((a, b) => a.label.localeCompare(b.label));
		// A stored subclass stays valid even if it was hidden above as a duplicate: it takes the place of its twin.
		const storedKey = this.char.subclasses?.[ck];
		if (storedKey && !options.some(o => o.value === storedKey)) {
			const sc = this.idx.subclasses.get(storedKey);
			if (sc && classKeys.includes(`${lc(sc.className)}|${lc(sc.classSource || "PHB")}`) && this.allowSource(sc.source)) {
				const opt = {value: storedKey, label: sc.name, source: sc.source, entity: {kind: "subclass", key: storedKey}};
				const twin = options.findIndex(o => lc(o.label) === lc(sc.name));
				if (twin >= 0) options[twin] = opt;
				else options.push(opt);
			}
		}
		// Only one open decision per class, even if several subclass levels have passed.
		this.subclassAsked = this.subclassAsked || new Set();
		if (this.subclassAsked.has(ck)) return;
		this.subclassAsked.add(ck);
		const firstLevel = cl;
		const stored = this.char.subclasses?.[ck];
		const valid = options.some(o => o.value === stored);
		this.choices.push({id: `subclass:${ck}`, type: "entity", kind: "subclass", labelKey: "choice.subclass", params: {cls: cls.name, title: cls.subclassTitle || "Subclass"}, origin, options, value: valid ? stored : null, missing: !valid, level: n, storage: "subclasses"});
		if (!valid) return;
		const sc = this.idx.subclasses.get(stored);
		this.subclassByClass.set(ck, {sc, firstLevel, given: new Set(), nested: new Map(), later: []});
		this.noteData(sc);
	}

	/** What the chosen subclass gives at one level. `expected` tells if the class has a place for subclass features there. */
	processSubclass (cls, cl, n, P, expected) {
		const ck = classKey(cls);
		const {sc, firstLevel, given, nested, later} = this.subclassByClass.get(ck);
		const scOrigin = {type: "subclass", name: sc.name, className: cls.name, level: cl, charLevel: n, classKey: ck};
		const give = (feat, extra, bound) => {
			given.add(feat);
			return this.gainFeature(feat, scOrigin, {classKey: ck, subclass: true, ...extra}, P, bound);
		};
		// A feature between the places of the class can come through the text of an earlier one.
		const again = feat => !expected && given.has(feat);
		const open = []; // {feat, state}: the features whose references are still to follow
		const options = feat => this.chooseFeatureOptions(feat, `${P}:sfo`, scOrigin, ck, ref => {
			const sf = getSubclassFeature(this.idx, ref) || getClassFeature(this.idx, ref);
			const bound = boundByState(feat, ref);
			give(sf, {}, bound);
			open.push({feat: sf, state: bound ? "time" : null});
		});
		// True when a nested feature is new, or when it had a state before and now has none.
		const isNew = (feat, state) => {
			const before = nested.get(feat);
			if (!before) return true;
			if (state || !before.state) return false;
			this.features = this.features.filter(f => f !== before.feature);
			nested.delete(feat);
			given.delete(feat);
			return true;
		};
		for (const ref of sc.subclassFeatures || []) {
			const lvl = Number(String(ref).split("|")[5]);
			if (lvl !== cl) continue;
			const f = getSubclassFeature(this.idx, ref);
			if (!f) {
				this.warn("warn.missingFeature", {uid: ref});
				continue;
			}
			if (again(f)) continue;
			give(f);
			options(f);
			const header = this.introducesSubclass(f, sc);
			for (const {ref: subRef, feat: sf} of this.featuresIn(f)) {
				if (again(sf) || !isNew(sf, null)) continue;
				const {mode} = this.modeOf(f, ck) || {};
				if (mode?.value && this.boundIn(f, subRef, ck).play === "idle") {
					later.push({feat: sf, state: "choice", play: "idle"});
					continue;
				}
				give(sf, {hiddenInList: true}, !header && fixedValues(f).bound.has(subRef));
				options(sf);
				open.push({feat: sf, state: header ? null : this.boundIn(f, subRef, ck).state});
			}
		}
		// What these features name, to the end. A feature with a state is only text: it has no value and no Decision.
		// The picked option of a Mode gives the values of its text, but no Decision: a pick during play never opens one.
		const reach = (feat, state, play) => {
			if (!isNew(feat, state) || given.has(feat)) return;
			if (Number(feat.level) > cl) {
				if (!(sc.subclassFeatures || []).some(ref => getSubclassFeature(this.idx, ref) === feat)) later.push({feat, state, play});
				return;
			}
			const extra = {hiddenInList: true, nested: true};
			const plain = Boolean(state || play);
			if (plain) given.add(feat);
			const feature = plain ? this.addFeature(feat, scOrigin, {classKey: ck, subclass: true, ...extra, ...(state ? {state} : {})}) : give(feat, extra);
			nested.set(feat, {state, feature});
			if (play === "idle") this.idle.push(feature);
			if (!state) {
				if (play) this.applyFixedValues(feat, ck);
				else options(feat);
			}
			open.push({feat, state, play});
		};
		for (const {feat, state, play} of later.splice(0)) reach(feat, state, play);
		for (const {feat, state, play} of open) {
			const header = this.introducesSubclass(feat, sc);
			for (const {ref, feat: sf} of this.featuresIn(feat)) {
				const bound = header ? {state: null, play: null} : this.boundIn(feat, ref, ck);
				reach(sf, strongerState(state, bound.state), play === "idle" ? play : bound.play || play);
			}
		}
		const numbers = new Map();
		this.chooseProgressionFeats(sc, `${P}:sub`, scOrigin, n, progression => progressionAt(progression, cl) - progressionAt(progression, cl - 1), numbers);
		// The feats of the levels before the choice of the subclass. They come last, so the ids of the others stay.
		if (cl === firstLevel) this.chooseProgressionFeats(sc, `${P}:sub`, scOrigin, n, progression => progressionAt(progression, cl - 1), numbers);
	}

	/** The features that the text of a feature names, as {ref, feat}, without those of a "choose one" block. */
	featuresIn ({entries}) {
		return collectRefs(entries, {skipOptions: true})
			.map(({type, ref}) => ({ref, feat: type === "refSubclassFeature" ? getSubclassFeature(this.idx, ref) : getClassFeature(this.idx, ref)}))
			.filter(r => r.feat);
	}

	/** The feature with the name of the subclass only introduces it and lists the first features. */
	introducesSubclass (feat, sc) {
		const own = feat.subclassShortName ? this.idx.subclasses.get(subclassKey({...feat, shortName: feat.subclassShortName, source: feat.subclassSource || "PHB"})) : null;
		return [sc, own].some(s => s && lc(feat.name) === lc(s.name));
	}

	/**
	 * "Choose one of these features" blocks (5etools `options` entries with feature references,
	 * e.g. 2024 Divine Order, Totem Spirit, Hunter's Prey) become decisions. Option lists of optional
	 * features (maneuvers, invocations) are handled by their pools instead.
	 */
	chooseFeatureOptions (feat, idPrefix, origin, ck, onChosen) {
		const blocks = [];
		collectOptionBlocks(feat.entries, blocks);
		blocks.forEach((b, bi) => {
			const refs = b.entries.filter(e => e?.type === "refClassFeature" || e?.type === "refSubclassFeature");
			if (!refs.length || refs.length !== b.entries.length || !(b.count >= 1)) return;
			const options = refs.map(r => {
				const ref = r.classFeature || r.subclassFeature;
				const ent = r.type === "refClassFeature" ? getClassFeature(this.idx, ref) : getSubclassFeature(this.idx, ref);
				return ent && this.allowSource(ent.source) ? {value: String(ref), label: ent.name, source: ent.source, summary: summarizeEntries(ent.entries, 200)} : null;
			}).filter(Boolean);
			const id = `${idPrefix}:${slug(feat.name)}${bi ? `:${bi}` : ""}`;
			const count = Math.min(b.count, options.length);
			const help = {name: feat.name, text: summarizeEntries(feat.entries, 220)};
			const picked = this.choose({id, type: "pick", count, params: {count, name: feat.name}, labelKey: "choice.featureOption", origin: {...origin, feature: feat.name}, options, help});
			for (const ref of picked || []) onChosen(ref);
		});
	}

	/** Called after all levels: subclass-wide data that depends on class level. */
	processSubclassExtras () {
		// Class-level spell grants (Hunter's Mark, Divine Smite, Magical Secrets, ...).
		for (const ck of this.classOrder) {
			const cls = this.idx.classes.get(ck);
			if (cls?.additionalSpells) this.applyAdditionalSpells(cls.additionalSpells, `cls:${slug(ck)}`, {type: "class", name: cls.name, classKey: ck}, {currentLevel: this.classLevels.get(ck) || 0, alwaysPreparedClass: ck, inheritAbility: cls.spellcastingAbility, countsAgainstKnown: true});
		}
		// Proficiencies that subclasses grant only in their text.
		for (const [ck, {sc}] of this.subclassByClass) {
			const clsName = lc(this.idx.classes.get(ck)?.name);
			const cl = this.classLevels.get(ck) || 0;
			for (const rule of FEATURE_PROFICIENCIES) {
				if (!rule.subclass || rule.cls !== clsName || (rule.ruleset && rule.ruleset !== this.ruleset) || cl < (rule.level || 1)) continue;
				if (lc(rule.subclass) !== lc(sc.name) && lc(rule.subclass) !== lc(sc.shortName)) continue;
				this.grantRuleProficiencies(rule);
			}
		}
		for (const [ck, {sc, firstLevel, given}] of this.subclassByClass) {
			const cl = this.classLevels.get(ck) || 0;
			const cls = this.idx.classes.get(ck);
			// The character had no subclass at these levels, so the player decides what to do with the feature.
			for (const ref of sc.subclassFeatures || []) {
				const level = Number(String(ref).split("|")[5]);
				const f = level < firstLevel ? getSubclassFeature(this.idx, ref) : null;
				if (f && !given.has(f)) this.dataNote(f.name, "early", "subclassFeatures", level);
			}
			for (const op of sc.optionalfeatureProgression || []) this.registerOptPool(op, `${ck}|sub`, cl, {type: "subclass", name: sc.name, classKey: ck});
			if (sc.additionalSpells) this.applyAdditionalSpells(sc.additionalSpells, `sub:${slug(sc.shortName)}`, {type: "subclass", name: sc.name, classKey: ck}, {currentLevel: cl, alwaysPreparedClass: ck, inheritAbility: cls?.spellcastingAbility});
		}
	}

	registerOptPool (op, ownerKey, level, origin) {
		const limit = progressionAt(op.progression, level);
		if (!limit) return;
		const id = `opt:${ownerKey}:${slug(op.name)}`;
		const existing = this.optPools.find(p => p.id === id);
		if (existing) existing.limit = Math.max(existing.limit, limit);
		else this.optPools.push({id, name: op.name, types: op.featureType || [], limit, origin});
	}

	// ---------------------------------------------------------------------------------------------
	// Feats

	/** The queue also has the open Decisions about a feat. They only keep their place among the increases. */
	processFeatQueue () {
		let guard = 0;
		while (this.featQueue.length && guard < 100) {
			const q = this.featQueue.shift();
			q.partsBefore = q.partsAfter = this.abilityParts.length;
			if (q.key == null) {
				this.openFeats.push(q);
				continue;
			}
			guard++;
			const feat = this.idx.feats.get(lc(q.key));
			if (!feat) {
				this.warn("warn.unknownFeat", {key: q.key});
				continue;
			}
			const origin = {type: "feat", name: feat.name, from: q.origin, level: q.level};
			this.addFeature(feat, origin, {feat: true});
			const P = `feat:${q.originId}`;
			this.applyAbility(feat.ability, P, origin);
			q.partsAfter = this.abilityParts.length;
			const abilityChoice = this.choices.find(c => c.id === `${P}:ability` && !c.missing);
			const chosenAbility = abilityChoice ? Object.keys(abilityChoice.value || {}).find(a => this.abilities.includes(a)) || null : null;
			// Resilient: the saving throw belongs to the ability that increases (one decision, not two).
			const resilient = lc(feat.name) === "resilient";
			if (resilient && chosenAbility) this.prof.saves.add(chosenAbility);
			this.applyGrants(feat, P, origin, {saves: !resilient});
			this.chooseProgressionFeats(feat, P, origin, q.level, progression => progressionAt(progression, Math.max(1, this.totalLevel)));
			this.applyAdditionalSpells(feat.additionalSpells, P, origin, {inheritAbility: chosenAbility, entries: feat.entries});
			for (const op of feat.optionalfeatureProgression || []) this.registerOptPool(op, `feat|${slug(q.originId)}`, Math.max(1, this.totalLevel), origin);
			if (lc(feat.name) === "weapon master" && this.ruleset === "2024") this.featMasteries += 1;
			if (feat.prerequisite) this.checkFeatPrereq(feat, q);
		}
	}

	checkFeatPrereq (feat, q) {
		this.featPrereqChecks = this.featPrereqChecks || [];
		this.featPrereqChecks.push({feat, q});
	}

	// ---------------------------------------------------------------------------------------------
	// Optional features (pools)

	/** Reads each Pool once. An option that the character has from another Pool stays an Answer, but it counts once. */
	processOptionalFeatures () {
		while (this.optPoolsRead < this.optPools.length) {
			const pool = this.optPools[this.optPoolsRead++];
			const stored = new Set([].concat(this.char.pools?.[pool.id] ?? []).map(String));
			const options = [];
			for (const of of this.idx.optionalfeatures.values()) {
				if (!(of.featureType || []).some(t => pool.types.includes(t))) continue;
				if (!this.allowSource(of.source)) continue;
				if (!this.fits(of, "optionalfeature")) continue;
				const key = entKey(of.name, of.source);
				// A Pool that exists only through an option does not offer this option.
				if (!this.canTakeOption(key) && comesFromOption(pool.origin, of.name)) {
					if (stored.has(key)) this.nextPick(of, key);
					continue;
				}
				options.push(...this.optionEntries(of, stored, stored.has(key) ? optionTimes(of) : 1));
			}
			options.sort((a, b) => a.label.localeCompare(b.label));
			const selected = this.poolValue(pool.id, options, pool.limit);
			this.pools.push({id: pool.id, kind: "optionalfeature", labelKey: "pool.optionalfeature", params: {name: pool.name}, limit: pool.limit, options, value: selected, origin: pool.origin, types: pool.types});
			for (const {of, key} of this.picksOf(options, selected)) {
				const pick = this.nextPick(of, key);
				if (!pick) continue;
				const origin = {type: "optionalfeature", name: pickName(of.name, pick), pool: pool.name, from: pool.origin};
				this.gainOption(of, `optf:${slug(pickId(key, pick))}`, origin, {optionalfeature: true}, pick);
			}
		}
	}

	/** The optional features behind the values of a Pool. The first picks come first, because a further pick can depend on them. */
	picksOf (options, values) {
		const byValue = new Map(options.map(o => [o.value, o.entity.key]));
		return values.map(value => ({value, key: byValue.get(value), of: this.idx.optionalfeatures.get(byValue.get(value))}))
			.map(p => ({...p, n: p.value === p.key ? 1 : Number(p.value.slice(p.key.length + 1))}))
			.sort((a, b) => a.n - b.n);
	}

	/** The feat choices and the Pools that an optional feature opens. A later step reads both. `key` is its `pickId`. */
	openFromOption (of, key, idPrefix, origin) {
		const level = Math.max(1, this.totalLevel);
		this.chooseProgressionFeats(of, idPrefix, {...origin, charLevel: level}, this.totalLevel, progression => progressionAt(progression, level));
		// The id has the key and not the place in the list, so an Answer stays with its feature.
		for (const op of of.optionalfeatureProgression || []) this.registerOptPool(op, `optf|${key}`, level, origin);
	}

	/**
	 * What the game master gives outside of the rules for a level: a boon, a transformation, a milestone, a feat. Many
	 * books have option lists that no class opens. The player adds the entry here, and it works like every other one.
	 */
	processExtras () {
		const open = (id, labelKey, kind, list) => {
			const raw = Array.isArray(this.char.pools?.[id]) ? [...new Set(this.char.pools[id].map(String))].slice(0, EXTRA_LIMIT) : [];
			let options = null;
			const engine = this;
			const pool = {id, kind, labelKey, limit: EXTRA_LIMIT, optional: true, value: [], origin: {type: "extra"}, get options () {
				return (options ||= list(engine, raw));
			}};
			let picks = [];
			if (raw.length) {
				const known = new Set(pool.options.map(o => o.value));
				pool.value = raw.filter(v => known.has(v));
				picks = kind === "optionalfeature" ? this.picksOf(pool.options, pool.value) : pool.value;
				options = null; // A Pool that comes later can take an option.
			}
			this.pools.push(pool);
			return picks;
		};
		const from = {type: "extra"};
		const options = open("extra:options", "pool.extraOptions", "optionalfeature", (e, stored) => [...e.idx.optionalfeatures.values()]
			.filter(of => e.allowSource(of.source) && e.fits(of, "optionalfeature"))
			.flatMap(of => e.optionEntries(of, new Set(stored), stored.includes(entKey(of.name, of.source)) ? optionTimes(of) : 1))
			.filter(o => stored.includes(o.value) || e.canTakeOption(o.entity.key))
			.sort((a, b) => a.label.localeCompare(b.label)));
		for (const {of, key, value} of options) {
			const pick = this.nextPick(of, key);
			if (pick) this.gainOption(of, `extra:${slug(value)}`, {type: "optionalfeature", name: pickName(of.name, pick), from}, {optionalfeature: true}, pick);
		}
		for (const key of open("extra:feats", "pool.extraFeats", "feat", e => e.featOptions(null, 20))) this.featQueue.push({key, originId: `extra:${slug(key)}`, origin: from, level: 20});
	}

	/** Validated pool selection from character.pools[id]. */
	/** Whether the "Weapon Mastery" feature of a class allows melee weapons only. */
	meleeOnlyClass (cls) {
		const ref = (cls.classFeatures || []).map(r => String(typeof r === "string" ? r : r?.classFeature)).find(uid => lc(uid.split("|")[0]) === "weapon mastery");
		return Boolean(ref) && meleeOnlyMastery(getClassFeature(this.idx, ref));
	}

	poolValue (id, options, limit) {
		const raw = this.char.pools?.[id];
		const allowed = new Set(options.map(o => String(o.value)));
		const arr = Array.isArray(raw) ? [...new Set(raw.map(String).map(currentName(options)))].filter(v => allowed.has(v)) : [];
		if (arr.length > limit) this.warn("warn.poolOver", {pool: id, limit});
		return arr;
	}

	// ---------------------------------------------------------------------------------------------
	// Derived values

	run () {
		this.processSpecies();
		this.speciesSenses = new Set(this.senses.keys());
		this.processBackground();
		this.processCreationLanguages();
		this.processLevels();
		this.processSubclassExtras();
		this.processFeatQueue();
		this.processOptionalFeatures();
		this.processExtras();
		this.processFeatQueue();
		// The feats of the last two steps can open Pools, and an option of such a Pool can give a feat again.
		for (let round = 0; round < LATE_ROUNDS && this.optPoolsRead < this.optPools.length; ++round) {
			this.processOptionalFeatures();
			this.processFeatQueue();
		}
		this.hideTakenOptions();
		this.processInventory();
		for (const {kind, value} of ownDefenses(this.char)) this[kind].add(value);
		this.computeAbilities();
		this.checkBaseScores();
		this.collectNamedEffects();
		this.addTextEffects();
		this.computeProficiencyPools();
		const sheet = this.computeSheet();
		this.markKnown();
		this.checkPrereqs(sheet);
		// A Pool is open when it holds fewer values than its limit allows. Same flag as a Choice.
		for (const p of this.pools) p.missing = !p.optional && p.value.length < Math.min(p.limit, p.options.length);
		const pending = this.choices.filter(c => c.missing).length + this.pools.filter(p => p.missing).length;
		return {
			ruleset: this.ruleset,
			sheet,
			choices: this.choices,
			pools: this.pools,
			features: this.features,
			warnings: this.warnings,
			pendingChoices: this.choices.filter(c => c.missing).length,
			pendingPools: this.pools.filter(p => p.missing).length,
			pending,
		};
	}

	processInventory () {
		this.inventory = [];
		for (const entry of Array.isArray(this.char.inventory) ? this.char.inventory : []) {
			const item = resolveItem(this.idx, entry);
			if (!item) {
				// An item from a base item and a magic variant: the base item counts first.
				const madeOf = entry?.variant && entry.base ? (getAnyItem(this.idx, entry.base) ? entry.variant : entry.base) : null;
				this.warn("warn.unknownItem", {ref: madeOf || entry?.ref || entry?.base});
				continue;
			}
			this.noteData(item);
			this.inventory.push({entry, item, active: itemActive(entry, item), bag: isBag(entry, item), container: null});
		}
		// A reference counts only from something that is no bag to a bag. A bag changes nothing but the weight.
		const bagIds = new Set(this.inventory.filter(i => i.bag).map(i => i.entry.id));
		for (const i of this.inventory) if (!i.bag && bagIds.has(i.entry.container)) i.container = i.entry.container;
		this.attunedCount = this.inventory.filter(i => i.entry.attuned && i.item.reqAttune).length;
		for (const {entry, item, active} of this.inventory) {
			if (!active) continue;
			for (const f of ["resist", "immune", "conditionImmune"]) if (Array.isArray(item[f])) item[f].forEach(v => typeof v === "string" && this[f].add(lc(v)));
			if (item.attachedSpells) this.itemSpells.push({item: itemLabel(item), entryId: entry.id, numbers: itemSpellNumbers(item.entries), ...parseAttachedSpells(item.attachedSpells)});
		}
	}

	computeAbilities () {
		this.scores = this.scoresWith(this.abilityParts);
		this.mod = Object.fromEntries(this.abilities.map(ab => [ab, abilityMod(this.scores[ab])]));
		// The grants come before the scores, so their numbers of uses can wait for them.
		for (const g of this.spellGrants) if (g.uses?.by) g.uses = {...g.uses, count: Math.max(1, (g.uses.by === "pb" ? this.pb : this.mod[g.uses.by]) || 0)};
	}

	/** The ability scores with these increases. `lasting` leaves out what can end: the items and the active effects. `items` keeps the items. */
	scoresWith (parts, {lasting = false, items: withItems = !lasting} = {}) {
		const scores = {};
		for (const ab of this.abilities) {
			let s = baseScore(this.char.abilities, ab);
			// What the DM gave or took during play counts first, so that a later increase of a level is not lost at the maximum.
			if (this.more.includes(ab)) s = Math.max(MIN_SCORE, s + clampInt(this.char.state?.scoreChange?.[ab], -29, 29, 0));
			for (const part of parts) {
				if (part.ability !== ab) continue;
				const cap = Math.max(part.max || 20, 20);
				s = Math.min(s + part.amount, Math.max(cap, s));
			}
			for (const m of this.customMods(`ability.${ab}`, {lasting})) s += m;
			// The order of the inventory must not matter: first all bonuses, then the highest fixed score.
			const items = (withItems ? this.inventory : []).filter(i => i.active && i.item.ability).map(i => i.item);
			// A penalty counts first, and a bonus with a low maximum before one with a higher maximum.
			const bonuses = items.filter(i => typeof i.ability[ab] === "number").map(i => ({amount: i.ability[ab], max: abilityMaximum(i.entries, ab, i.ability[ab])}));
			bonuses.sort((a, b) => (a.amount > 0) - (b.amount > 0) || (a.max > b.max) - (a.max < b.max));
			for (const {amount, max} of bonuses) s = amount > 0 ? Math.max(s, Math.min(s + amount, max)) : s + amount;
			for (const item of items) s = Math.max(s, dataNumber(item.ability.static?.[ab]));
			// Honor never leaves its limits. Another score can go over 20, for example with an epic boon.
			scores[ab] = !this.more.includes(ab) ? s : Math.max(MIN_SCORE, this.freeAbilities.includes(ab) ? s : Math.min(MAX_SCORE, s));
		}
		return scores;
	}

	/**
	 * The ability scores that the character has before a feat (an entry of the feat queue). Increases of the same level
	 * count in the order of the queue. An increase without a known level counts. For a feat without a known level, all
	 * increases but its own count. A feat from the DM can come at any time, so there the scores of the sheet count.
	 * With `items`, the active items count too.
	 */
	scoresBefore (q, {items = false} = {}) {
		if (fromExtra(q.origin)) return this.scores;
		const at = originLevel(q.origin);
		return this.scoresWith(this.abilityParts.filter((part, i) => {
			if (i >= q.partsBefore && i < q.partsAfter) return false;
			const level = originLevel(part.origin);
			return at === null || level === null || level < at || (level === at && i < q.partsBefore);
		}), {lasting: true, items});
	}

	/** Base scores must match the chosen generation method; otherwise the step stays open. */
	checkBaseScores () {
		const ab = this.char.abilities || {};
		if (ab.method === "pointbuy") {
			const base = this.abilities.map(a => baseScore(ab, a));
			const [cost, budget] = [pointsSpent(ab, this.more), pointBudget(this.more)];
			if (cost > budget || base.some(v => v < 8 || v > 15)) this.warn("warn.pointBuy", {cost: Math.min(cost, 999), budget});
		}
		if (scoresFit(ab, this.more)) return;
		// A character from before the variant needs only the additional score. The six stay as they are.
		const open = openAbilities(ab, this.more);
		const onlyMore = open.length && scoresFit(ab, this.more.filter(a => !open.includes(a)));
		this.choices.push({id: "abilities", type: "abilities", labelKey: onlyMore ? "choice.moreAbilities" : "choice.abilities", origin: {type: "abilities"}, missing: true, value: null});
	}

	checkPrereqs (sheet) {
		for (const {cls, requirement} of this.multiclassChecks || []) {
			if (!meetsRequirement(requirement, this.scores)) this.warn("warn.multiclassPrereq", {cls: cls.name});
		}
		for (const {feat, q} of this.featPrereqChecks || []) {
			const fits = scores => prereqMetBySheet(feat.prerequisite, sheet, q.level || this.totalLevel, scores);
			if (fits(this.scoresBefore(q))) continue;
			// With `item`, the warning says why the score of the sheet is not enough.
			const item = fits(this.scores) && fits(this.scoresBefore(q, {items: true}));
			this.warn("warn.featPrereq", {feat: feat.name, ...(item ? {item} : {})});
		}
		// The random character checks the feats of an open Decision with the same scores.
		for (const q of this.openFeats) {
			const choice = this.choices.find(c => c.id === q.originId);
			if (choice) choice.scoresBefore = this.scoresBefore(q);
		}
	}

	/** The numbers of the custom modifiers and of the active effects for a target. `lasting` leaves out the effects. */
	customMods (target, {lasting = false} = {}) {
		const fixed = (this.char.customModifiers || []).filter(m => m && m.target === target).map(m => clampInt(m.value, -99, 99, 0));
		return lasting ? fixed : [...fixed, ...effectValues(this.activeEffects, target)];
	}

	grantRuleProficiencies (rule) {
		for (const a of rule.armor || []) this.grantProficiency("armor", a);
		for (const w of rule.weapons || []) this.grantProficiency("weapon", w);
		for (const w of rule.weaponNames || []) this.prof.weaponNames.add(lc(w));
		for (const t of rule.tools || []) this.grantProficiency("tool", t);
		for (const sk of rule.skills || []) this.grantProficiency("skill", sk);
		for (const sk of rule.expertise || []) this.addSkill(sk, 2);
	}

	/**
	 * Collect names of all features (class/subclass/species/feat/optional) for curated effect matching. A nested feature
	 * that counts only in a state has no lasting effect, but its uses can have a counter: `withUses` has it too. One of
	 * several features that the player picks at the table is in neither list.
	 */
	collectNamedEffects () {
		this.withUses = [];
		for (const f of this.features) {
			if (f.state === "choice") continue;
			const o = f.origin || {};
			let origin = "class";
			if (o.type === "species") origin = "species";
			else if (o.type === "feat") origin = "feat";
			else if (o.type === "optionalfeature") origin = "optionalfeature";
			else if (o.type === "background") origin = "background";
			const ck = f.classKey || o.classKey || null;
			const cls = ck ? lc(this.idx.classes.get(ck)?.name) : null;
			const {mode, parts} = (origin === "class" && this.modeOf(f, ck)) || {};
			this.withUses.push({name: f.name, origin, cls, classKey: ck, entries: mode?.value ? parts.common.entries : f.entries, feature: f});
			if (mode?.value && parts.blocks.has(mode.value)) this.withUses.push(this.modeBlock(f, parts.blocks.get(mode.value), cls, ck));
		}
		this.named = this.withUses.filter(n => !n.feature.state);
		for (const rule of FEATURE_PROFICIENCIES) {
			if (!rule.feature || (rule.ruleset && rule.ruleset !== this.ruleset)) continue;
			if (this.named.some(n => lc(n.name) === lc(rule.feature) && n.origin === "class" && (!rule.cls || rule.cls === n.cls))) this.grantRuleProficiencies(rule);
		}
		this.effects = [];
		for (const rule of FLAT_EFFECTS) {
			for (const n of this.named) {
				const originForMatch = n.origin === "optionalfeature" ? "any-opt" : n.origin;
				if (rule.feature.toLowerCase() !== lc(n.name)) continue;
				if (rule.ruleset && rule.ruleset !== this.ruleset) continue;
				const ro = rule.origin || "class";
				if (ro !== "any" && ro !== n.origin && !(ro === "feat" && originForMatch === "any-opt")) continue;
				if (rule.cls && rule.cls !== n.cls) continue;
				this.effects.push({rule, named: n});
				break;
			}
		}
	}

	/** The part of a feature for one option of a Mode, as an entry of `withUses`. */
	modeBlock (f, block, cls, ck) {
		const name = `${f.name}: ${block.name}`;
		return {name, of: f.name, part: block.name, origin: "class", cls, classKey: ck, entries: block.entries, feature: {...f, name, entries: block.entries}};
	}

	/** What the options of a Mode that are not in use have, as entries of `withUses`. A rest gives their uses back too. */
	idleParts () {
		const out = this.idle.map(f => ({name: f.name, origin: "class", cls: lc(this.idx.classes.get(f.classKey)?.name), classKey: f.classKey, entries: f.entries, feature: f}));
		for (const f of this.features) {
			const {mode, parts} = (f.classKey && !f.state && this.modeOf(f, f.classKey)) || {};
			if (mode) for (const [value, block] of parts.blocks) if (value !== mode.value) out.push(this.modeBlock(f, block, lc(mode.rule.cls), f.classKey));
		}
		return out;
	}

	/** The features and the lookup of references for the action list: with a pick, the other options of a Mode are not in it. */
	actionSources () {
		const expand = (ref, parent) => this.referencedFeature(ref, parent);
		if (![...this.modes.values()].some(m => m.value)) return {features: this.features, expand};
		const shown = (f, ck) => {
			const {mode, parts} = (f && ck && this.modeOf(f, ck)) || {};
			return mode?.value ? {...f, entries: parts.shown(mode.value)} : f;
		};
		// The features of a class without a pick keep their rows.
		const off = new Set(this.idle.filter(f => [...this.modes.values()].some(m => m.value && m.classKey === f.classKey)));
		return {features: this.features.filter(f => !off.has(f)).map(f => shown(f, f.classKey)), expand: (ref, parent) => shown(expand(ref, parent), parent.classKey)};
	}

	/** The effects that stand only in the text of a feature work like the ones of curated.js. */
	addTextEffects () {
		const curated = new Set(this.effects.filter(e => e.rule.speed && e.named.origin === "class").map(e => lc(e.named.name)));
		for (const {name, rules, classKey: ck} of this.textEffects) {
			// A speed that curated.js or the class table has already does not count again.
			if (ck && (curated.has(lc(name)) || (/^unarmored movement/i.test(name) && this.unarmoredMovement(ck)))) continue;
			for (const rule of rules) this.effects.push({rule, named: {name, origin: ck ? "class" : "optionalfeature", cls: null, classKey: ck || null}});
		}
	}

	/** The bonus to the speed in the class table, such as that of the Monk. */
	unarmoredMovement (ck) {
		const v = tableValue(this.idx.classes.get(ck), "unarmored movement", this.classLevels.get(ck));
		return v?.type === "bonusSpeed" ? Number(v.value) || 0 : 0;
	}

	computeProficiencyPools () {
		// Expertise
		let expertiseCount = 0;
		const restricted = [];
		for (const n of this.named) {
			for (const rule of EXPERTISE_FEATURES) {
				if (rule.feature.toLowerCase() !== lc(n.name) || n.origin !== "class") continue;
				if (rule.ruleset && rule.ruleset !== this.ruleset) continue;
				if (rule.cls && rule.cls !== n.cls) continue;
				if (rule.from) restricted.push(rule);
				else expertiseCount += rule.count;
				break;
			}
		}
		for (const g of this.expertiseGrants) expertiseCount += g.count;
		const proficientSkills = [...this.prof.skills.keys()];
		const makePool = (id, limit, from, anySkill = false) => {
			const opts = (anySkill && from ? from : proficientSkills.filter(s => !from || from.includes(s))).map(s => this.skillOption(s));
			const value = this.poolValue(id, opts, limit);
			this.pools.push({id, kind: "expertise", labelKey: "pool.expertise", limit, options: opts, value});
			value.forEach(s => this.addSkill(s, 2));
		};
		if (expertiseCount) makePool("expertise", expertiseCount, null);
		restricted.forEach((r, i) => makePool(`expertise:${slug(r.feature)}:${i}`, r.count, r.from, r.grantsProficiency));

		// Weapon mastery
		const shares = [...this.classMasteries.values()];
		const limit = shares.reduce((sum, s) => sum + s.count, 0) + this.featMasteries;
		// The share of a class that allows melee weapons only cannot go to a ranged weapon.
		const rangedMost = limit - shares.reduce((sum, s) => sum + (s.meleeOnly ? s.count : 0), 0);
		if (limit > 0) {
			const weapons = masteryWeapons(this.idx, this.ruleset);
			// Mastery goes to a kind of weapon: a silvered copy is no choice of its own. An answer from before stays.
			const stored = new Set([].concat(this.char.pools?.mastery || []));
			const copies = weaponKinds(weapons.filter(w => this.allowSource(w.source)));
			const opts = weapons
				.filter(w => stored.has(entKey(w.name, w.source)) || (this.allowSource(w.source) && !copies.has(entKey(w.name, w.source))))
				.filter(w => this.isProficientWeapon(w))
				.filter(w => rangedMost > 0 || !isRangedWeapon(w) || stored.has(entKey(w.name, w.source)))
				.map(w => ({value: entKey(w.name, w.source), label: w.name, source: w.source, hint: (w.mastery || []).map(m => String(m).split("|")[0]).join(", ")}));
			const value = this.poolValue("mastery", opts, limit);
			const ranged = new Set(weapons.filter(isRangedWeapon).map(w => entKey(w.name, w.source)));
			if (value.filter(v => ranged.has(v)).length > rangedMost) this.warn("warn.masteryRanged", {limit: rangedMost});
			// A cap holds a group of options to a smaller number than the limit of the Pool.
			const caps = rangedMost > 0 && rangedMost < limit ? [{values: opts.map(o => o.value).filter(v => ranged.has(v)), limit: rangedMost}] : [];
			this.pools.push({id: "mastery", kind: "mastery", labelKey: "pool.mastery", limit, options: opts, value, caps, meleeOnly: rangedMost === 0});
			const kinds = weaponKinds(weapons);
			this.weaponKindName = w => lc((kinds.get(entKey(w.name, w.source)) || w).name);
			this.masteries = new Set(value.map(v => this.idx.baseitems.get(v)).filter(Boolean).flatMap(w => [lc(w.name), this.weaponKindName(w)]));
		} else this.masteries = new Set();
	}

	isProficientWeapon (w) {
		if (!w) return false;
		if (w.weaponCategory && this.prof.weapons.has(lc(w.weaponCategory))) return true;
		const name = lc(w.name);
		if (this.prof.weaponNames.has(name) || this.prof.weaponNames.has(name.replace(/s$/, ""))) return true;
		if (w.firearm && this.prof.weapons.has("firearms")) return true;
		return this.prof.weaponFilters.some(f => fitsWeaponFilter(w, f));
	}

	hasEffect (pred) {
		return this.effects.filter(e => pred(e.rule));
	}

	/** With proficiency dice, the roll for a number that has these parts of the bonus in it: {[key]: "+3+1d4"}. */
	withDie (key, total, ...parts) {
		const text = this.variants.proficiency === "dice" ? proficiencyRoll(this.pb, total, parts) : null;
		return text ? {[key]: text} : {};
	}

	computeSheet () {
		const pb = this.pb;
		const ruleset = this.ruleset;
		const state = this.char.state || {};
		const exhaustion = clampInt(state.exhaustion, 0, 10, 0);
		const d20Penalty = ruleset === "2024" ? -2 * exhaustion : 0;
		const ctx = {mod: this.mod, pb, totalLevel: this.totalLevel};

		const jack = this.hasEffect(r => r.jackOfAllTrades).length > 0;
		const remarkable = this.hasEffect(r => r.remarkableAthlete).length > 0;
		const itemCheckBonus = this.sumActiveItems("bonusAbilityCheck");

		// Saving throws
		const saveBonusFlat = this.sumActiveItems("bonusSavingThrow") + this.hasEffect(r => r.saveBonus).reduce((a, e) => a + e.rule.saveBonus(ctx), 0);
		const saves = {};
		for (const ab of this.abilities) {
			const prof = this.prof.saves.has(ab);
			const total = this.mod[ab] + (prof ? pb : 0) + saveBonusFlat + sumArr(this.customMods(`save.${ab}`)) + sumArr(this.customMods("save")) + d20Penalty;
			saves[ab] = {prof, total, ...this.withDie("dice", total, {bonus: prof ? pb : 0, times: 1})};
		}

		// Skills
		const skills = {};
		// Another skill shows only with a proficiency, or with a custom modifier or an effect.
		const changed = [...(this.char.customModifiers || []), ...(this.char.effects || []).flatMap(e => e?.changes || [])]
			.map(c => (String(c?.target).startsWith("skill.") ? this.skills.find(c.target.slice(6)) : null)).filter(Boolean);
		const more = [...new Set([...this.prof.skills.keys(), ...changed])].filter(sk => !this.skills.list.includes(sk));
		for (const sk of more.length ? [...this.skills.list, ...more].sort() : this.skills.list) {
			const ab = this.skills.abilityOf(sk);
			const level = this.prof.skills.get(sk) || 0;
			let bonus = level === 2 ? 2 * pb : level === 1 ? pb : 0;
			if (!level) {
				if (remarkable && ["str", "dex", "con"].includes(ab)) bonus = Math.ceil(pb / 2);
				else if (jack) bonus = Math.floor(pb / 2);
			}
			const total = this.mod[ab] + bonus + itemCheckBonus + sumArr([sk, ...this.skills.was(sk)].flatMap(name => this.customMods(`skill.${name}`))) + sumArr(this.customMods("check")) + d20Penalty;
			skills[sk] = {ability: ab, prof: level, total, ...this.withDie("dice", total, {bonus, times: level || 0.5})};
		}
		const passiveBonus = this.hasEffect(r => r.passive).reduce((a, e) => a + e.rule.passive, 0);
		const passives = {
			perception: 10 + skills.perception.total + passiveBonus + sumArr(this.customMods("passive.perception")),
			investigation: 10 + skills.investigation.total + passiveBonus,
			insight: 10 + skills.insight.total,
		};

		// Armor class
		const ac = this.computeAc(ctx);

		// Initiative
		const initiativeOf = c => this.hasEffect(r => r.initiative).reduce((a, e) => a + e.rule.initiative(c), 0);
		const fromFeatures = initiativeOf(ctx);
		let initiative = this.mod.dex + fromFeatures + sumArr(this.customMods("initiative")) + d20Penalty;
		// Initiative is a Dexterity check, so an effect and an item bonus on checks count too.
		initiative += sumArr(effectValues(this.activeEffects, "check")) + itemCheckBonus;
		// 2024 Jack of All Trades only applies to checks that use a skill, so not to initiative.
		const halfBonus = remarkable ? Math.ceil(pb / 2) : jack && ruleset === "2014" ? Math.floor(pb / 2) : 0;
		initiative += halfBonus;
		// What the features add less without a proficiency bonus is the bonus that they give, for example with Alert.
		const fromProficiency = fromFeatures - initiativeOf({...ctx, pb: 0});
		const initiativeRoll = this.withDie("initiativeDice", initiative, {bonus: fromProficiency, times: fromProficiency / pb}, {bonus: halfBonus, times: 0.5});

		// Hit points
		const conMod = this.mod.con;
		let hpMax = 0;
		for (const r of this.hpLevelRolls) hpMax += Math.max(1, r.value + conMod);
		for (const e of this.effects) {
			if (e.rule.hpPerLevel) hpMax += e.rule.hpPerLevel * this.totalLevel;
			if (e.rule.hpPerClassLevel && e.named.classKey) hpMax += e.rule.hpPerClassLevel * (this.classLevels.get(e.named.classKey) || 0);
			if (e.rule.hpFlat) hpMax += e.rule.hpFlat;
		}
		hpMax += sumArr(this.customMods("hp"));
		// `hpWhole` is the maximum without exhaustion, which a long rest can lower.
		const atLeastOne = n => Math.max(this.totalLevel ? 1 : 0, n);
		const hpWhole = atLeastOne(hpMax);
		hpMax = atLeastOne(ruleset === "2014" && exhaustion >= 4 ? Math.floor(hpMax / 2) : hpMax);

		// Speed
		this.stillFrom = this.conditionRules.find(c => c.rule.still)?.name || null;
		const speed = this.computeSpeed(ac, exhaustion);

		// Hit dice
		const hitDice = {};
		for (const r of this.hpLevelRolls) hitDice[`d${r.faces}`] = (hitDice[`d${r.faces}`] || 0) + 1;

		const spellcasting = this.computeSpellcasting(ctx, d20Penalty);
		const scrolls = this.scrollInfos(spellcasting, {jack, itemCheckBonus, d20Penalty, arcana: skills.arcana?.total ?? this.mod.int, arcanaDice: skills.arcana?.dice});
		const attacks = this.computeAttacks(ctx, d20Penalty);
		const ofClasses = {
			ruleset, mod: this.mod, pb, totalLevel: this.totalLevel,
			classes: this.classOrder.map(ck => ({key: ck, level: this.classLevels.get(ck), cls: this.idx.classes.get(ck), subclass: this.subclassByClass.get(ck)?.sc})),
		};
		const resources = buildCounters({...ofClasses, features: this.withUses, granted: this.spellGrants, inventory: this.inventory, own: this.char.customResources || []});
		// Only a character with a Mode has these two fields.
		const modes = [...this.modes.values()].map(({id, name, rule, classKey: ck, options, value, feature}) => ({id, name, value, options, rests: rule.rests, origin: {type: "subclass", name: this.subclassByClass.get(ck)?.sc.name}, feature: {name: feature.name, source: feature.source, entries: feature.entries}}));
		const idleCounters = modes.length ? buildCounters({...ofClasses, features: [...this.withUses, ...this.idleParts()]}).filter(c => !resources.some(r => r.id === c.id)) : [];

		const classes = this.classOrder.map(ck => {
			const cls = this.idx.classes.get(ck);
			const sub = this.subclassByClass.get(ck)?.sc;
			return {key: ck, name: cls?.name, source: cls?.source, level: this.classLevels.get(ck), subclass: sub ? {key: subclassKey(sub), name: sub.name, shortName: sub.shortName} : null, hitDie: cls?.hd?.faces || 8};
		});

		const round = n => Math.round(n * 100) / 100;
		const weightOf = ({entry, item}) => (Number(item.weight) || 0) * clampInt(entry.qty, 0, 9999, 1);
		const inBags = new Map(); // bag id -> weight of its contents
		for (const i of this.inventory) if (i.container) inBags.set(i.container, (inBags.get(i.container) || 0) + weightOf(i));
		// The contents of a Bag of Holding and the like add nothing. A bag with quantity 0 is not there.
		const weightless = new Set(this.inventory.filter(i => i.bag && isWeightlessBag(i.item) && clampInt(i.entry.qty, 0, 9999, 1) > 0).map(i => i.entry.id));
		const carry = (() => {
			const sizeMult = SIZE_LOADS[this.size || "M"] || 1;
			const weight = this.inventory.reduce((a, i) => a + (weightless.has(i.container) ? 0 : weightOf(i)), 0);
			return {capacity: this.scores.str * 15 * sizeMult, weight: round(weight)};
		})();

		// A bag has its load and the limit that the data names. Over the limit is a mark only.
		const bagFields = (entry, item) => {
			const contentWeight = round(inBags.get(entry.id) || 0);
			const weightLimit = bagWeightLimit(item, clampInt(entry.qty, 0, 9999, 1));
			return {contentWeight, weightLimit, overLimit: weightLimit !== null && contentWeight > weightLimit, weightless: isWeightlessBag(item), dataBag: isContainerItem(item)};
		};

		const extraAttacks = this.named.reduce((m, n) => Math.max(m, EXTRA_ATTACK_FEATURES[lc(n.name)] || 1), 1);

		const attunementMax = attunementLimit(this.named.map(n => n.feature));
		if (this.attunedCount > attunementMax) this.warn("warn.attunement", {count: this.attunedCount, max: attunementMax});

		const inventory = this.inventory.map(({entry, item, active, bag, container}) => ({id: entry.id, name: itemLabel(item), dataName: item.displayName ? item.name : null, note: entry.custom ? null : entry.notes || null, packSize: (entry.qty ?? 1) > 0 ? packParts(this.idx, item)?.length || 0 : 0, source: item.source, qty: clampInt(entry.qty, 0, 9999, 1), equipped: Boolean(entry.equipped), attuned: Boolean(entry.attuned), reqAttune: Boolean(item.reqAttune), active, weight: item.weight || 0, type: itemTypeCode(item), entries: item.entries || [], custom: Boolean(item.custom), bag, container, chargeId: resources.some(r => r.id === chargeId(entry.id)) ? chargeId(entry.id) : null, healing: healingDice(item), ...(isWeapon(item) ? {proficient: this.isProficientWeapon(item)} : {}), ...(bag ? bagFields(entry, item) : {}), ...(scrolls.has(entry.id) ? {scroll: scrolls.get(entry.id)} : {})}));

		// The action list: features and items by their texts, spells by their casting time. Each row names its counters.
		const byText = this.actionSources();
		const own = actionList([...byText.features, ...actionItems(inventory, ruleset)], this.char.actionList, byText.expand, spellActions({sheet: {spellcasting}, pools: this.pools}, this.idx));
		const actions = {rows: own.rows.map(row => ({...row, uses: rowResources(row, resources)})), hidden: own.hidden};

		return {
			name: this.char.name || "",
			ruleset,
			totalLevel: this.totalLevel,
			pb,
			...(this.variants.proficiency === "dice" ? {pbDie: proficiencyDie(pb)} : {}),
			species: this.species ? {name: this.species.name, source: this.species.source, size: this.size, countsAs: [this.species.creatureTypeTags].flat().filter(x => typeof x === "string")} : null,
			background: this.background ? {name: (this.char.background?.customName && String(this.char.background.customName).slice(0, 80)) || this.background.name, source: this.background.source, custom: Boolean(this.background._custom)} : null,
			classes,
			scores: this.scores,
			mod: this.mod,
			saves,
			skills,
			passives,
			ac,
			initiative,
			...initiativeRoll,
			hp: {max: hpMax, whole: hpWhole, levels: this.hpLevelRolls},
			hitDice,
			speed,
			speedWhole: this.speedWhole,
			speedZero: this.stillFrom,
			effects: (Array.isArray(this.char.effects) ? this.char.effects : []).map(e => ({...e, on: this.activeEffects.includes(e)})),
			spellEffects: this.spellEffects,
			// The own values have these numbers already. A beast form has its own values, and the effects count there too.
			effectBonus: Object.fromEntries(["ac", "speed", "attack", "save", "save.con"].map(target => [target, sumArr(effectValues(this.activeEffects, target))])),
			rollMods: rollMods(this.activeEffects, this.conditionRules),
			criticalFrom: this.named.reduce((n, f) => Math.min(n, CRITICAL_FEATURES[lc(f.name)] || 20), 20),
			senses: Object.fromEntries(this.senses),
			resist: [...this.resist].sort(),
			immune: [...this.immune].sort(),
			conditionImmune: [...this.conditionImmune].sort(),
			proficiencies: {
				armor: [...this.prof.armor].sort(),
				weapons: [...this.prof.weapons].sort(),
				weaponNames: [...new Set([...[...this.prof.weaponNames].sort(), ...this.prof.weaponFilters.map(describeWeaponFilter)])],
				tools: [...this.prof.tools].sort(),
				languages: [...this.prof.languages].sort(),
			},
			attacks,
			attacksPerAction: extraAttacks,
			spellcasting,
			resources,
			...(modes.length ? {modes, idleCounters} : {}),
			classDice: classDice(this.classOrder.map(ck => ({key: ck, cls: this.idx.classes.get(ck), level: this.classLevels.get(ck)}))),
			actions,
			standardActions: standardActions(this.idx.actions, ruleset),
			inventory,
			attunement: {count: this.attunedCount, max: attunementMax},
			carry,
			exhaustion,
			masteries: [...(this.masteries || [])],
		};
	}

	sumActiveItems (prop) {
		let total = 0;
		for (const {item, active} of this.inventory) if (active) total += itemBonus(item, prop);
		return total;
	}

	computeAc (ctx) {
		const equipped = this.inventory.filter(i => i.entry.equipped);
		const armor = equipped.find(i => isArmor(i.item));
		const shield = equipped.find(i => isShield(i.item));
		const otherBonus = equipped
			.filter(i => i !== armor && i !== shield && i.active && itemBonus(i.item, "bonusAc"))
			.filter(i => !(NO_ARMOR_ITEMS.has(lc(i.item.name)) && (armor || shield)))
			.reduce((a, i) => a + itemBonus(i.item, "bonusAc"), 0);
		const shieldBonus = shield ? (Number(shield.item.ac) || 2) + (shield.active ? itemBonus(shield.item, "bonusAc") : 0) : 0;
		const natural = this.named.filter(n => n.origin === "species" && (n.feature.traitOption || NATURAL_ARMOR_TRAITS.includes(lc(n.name))));
		const heavy = armor && itemTypeCode(armor.item) === "HA";
		const naturalBonus = sumArr(natural.map(n => naturalArmorBonus(n.feature.entries)).filter(b => b && !(armor && b.noArmor) && !(heavy && b.noHeavy)).map(b => b.bonus));
		const flatWith = worn => this.effects.reduce((a, e) => a + (e.rule.ac && (!e.rule.requiresArmor || worn) ? e.rule.ac : 0), 0) + sumArr(this.customMods("ac")) + naturalBonus;
		const flat = flatWith(armor);
		const shells = natural.map(n => ({name: n.name, ...parseNaturalArmor(n.feature.entries)})).filter(n => n.base);
		// The text of a shell can leave worn armor without a benefit. Then only the shell counts.
		const instead = armor ? shells.find(n => n.wornArmor) : null;
		if (instead?.wornArmor === "forbidden") this.warn("warn.armorForbidden", {name: instead.name, item: armor.item.name});
		const candidates = [];
		const medCap = Math.max(2, ...this.effects.filter(e => e.rule.mediumArmorDexCap).map(e => e.rule.mediumArmorDexCap));
		if (armor) {
			const t = itemTypeCode(armor.item);
			const dex = t === "LA" ? this.mod.dex : t === "MA" ? Math.min(this.mod.dex, medCap) : 0;
			const base = (Number(armor.item.ac) || 10) + (armor.active ? itemBonus(armor.item, "bonusAc") : 0);
			if (!instead) candidates.push({label: armor.item.name, value: base + dex + shieldBonus + otherBonus + flat});
			if (!this.prof.armor.has({LA: "light", MA: "medium", HA: "heavy"}[t]) && !armor.item.grantsProficiency) this.warn("warn.armorProficiency", {item: armor.item.name});
		} else {
			candidates.push({label: "unarmored", value: 10 + this.mod.dex + shieldBonus + otherBonus + flat});
			// Nobody gets "Unarmored Defense" again from another class. The features stand in the order of the levels.
			const isDefense = n => lc(n.name) === "unarmored defense";
			const named = this.withUses.filter(n => !n.feature.state || n.feature.state === "unarmored");
			const firstDefense = named.find(n => n.origin === "class" && isDefense(n));
			for (const rule of AC_FORMULAS) {
				const hit = named.find(n => matchesRule(rule, {name: n.name, cls: n.cls, ruleset: this.ruleset, origin: n.origin}));
				if (!hit || (isDefense(hit) && hit !== firstDefense)) continue;
				if (!rule.shield && shield) continue;
				const v = rule.base + rule.abilities.reduce((a, ab) => a + this.mod[ab], 0) + (rule.shield ? shieldBonus : 0) + otherBonus + flat;
				candidates.push({label: rule.feature, value: v});
			}
		}
		// Some natural armor also counts beside worn armor. An effect that needs armor does not raise it.
		const naturalFlat = flatWith(null);
		for (const n of shells) {
			if (armor && !n.overArmor && !n.wornArmor) continue;
			const v = n.base + (n.ability ? this.mod[n.ability] : 0) + shieldBonus + otherBonus + naturalFlat;
			candidates.push({label: n.name, value: v});
		}
		if (!armor) {
			for (const {name, armorClass} of this.textEffects) {
				if (armorClass) candidates.push({label: name, value: armorClass.base + this.mod[armorClass.ability] + shieldBonus + otherBonus + flat});
			}
		}
		if (shield && !this.prof.armor.has("shield")) this.warn("warn.shieldProficiency", {});
		candidates.sort((a, b) => b.value - a.value);
		return {value: candidates[0].value, label: candidates[0].label, candidates, armor: armor?.item.name || null, shield: Boolean(shield)};
	}

	computeSpeed (ac, exhaustion) {
		const out = {};
		const heavy = this.inventory.find(i => i.entry.equipped && itemTypeCode(i.item) === "HA");
		const anyArmor = this.inventory.find(i => i.entry.equipped && isArmor(i.item));
		const shield = this.inventory.find(i => i.entry.equipped && isShield(i.item));
		let bonus = 0;
		for (const e of this.effects) {
			if (!e.rule.speed) continue;
			if (e.rule.noHeavyArmor && heavy) continue;
			bonus += e.rule.speed;
		}
		// Monk-style unarmored movement from class table columns
		for (const ck of this.classOrder) {
			if (!anyArmor && !shield) bonus += this.unarmoredMovement(ck);
		}
		// The speeds that items change: `static` sets one, `equal` gives one as fast as walking, and `bonus` adds to one or
		// to all ("*"). `multiply` stays out: such an item often works only after an action, and the player has effects.
		const byItems = this.inventory.filter(i => i.active && i.item.modifySpeed).map(i => i.item.modifySpeed);
		const itemPlus = kind => sumArr(byItems.map(m => dataNumber(m.bonus?.[kind])));
		const itemFixed = kind => Math.max(0, ...byItems.map(m => dataNumber(m.static?.[kind])));
		bonus += itemPlus("*") + itemPlus("walk");
		let penalty = 0;
		const dwarfExempt = this.ruleset === "2014" && lc(this.species?.name).includes("dwarf");
		if (heavy && Number(heavy.item.strength) > (this.scores.str || 0) && !dwarfExempt) penalty = 10;
		let walk = (Number(this.speed.walk) || 30) + bonus - penalty;
		if (itemFixed("walk")) walk = Math.max(walk, itemFixed("walk"));
		walk = Math.max(0, walk + sumArr(this.customMods("speed")));
		for (const [k, v] of Object.entries(this.speed)) out[k] = v === "walk" ? walk : k === "walk" ? walk : v;
		out.walk = walk;
		// The text of a class feature: the higher speed counts.
		for (const {mode, feet} of this.textSpeeds) out[mode] = Math.max(dataNumber(out[mode]), feet ?? walk);
		if (byItems.length) {
			for (const k of ["burrow", "climb", "fly", "swim"]) {
				const own = Math.max(dataNumber(this.speed[k]), itemFixed(k), ...this.textSpeeds.map(s => (s.mode === k ? s.feet || 0 : 0)));
				const asWalk = this.speed[k] === "walk" || this.textSpeeds.some(s => s.mode === k && s.feet == null) || byItems.some(m => m.equal?.[k] === "walk");
				// `walk` has the bonus on all speeds already.
				if (own || asWalk) out[k] = Math.max(0, Math.max(own && own + itemPlus("*"), asWalk ? walk : 0) + itemPlus(k));
			}
		}
		// The speeds without exhaustion and without a condition that stops the character.
		this.speedWhole = {...out};
		if (this.ruleset === "2024" && exhaustion) for (const k of Object.keys(out)) out[k] = Math.max(0, out[k] - 5 * exhaustion);
		if (this.ruleset === "2014") {
			if (exhaustion >= 5) for (const k of Object.keys(out)) out[k] = 0;
			else if (exhaustion >= 2) for (const k of Object.keys(out)) out[k] = Math.floor(out[k] / 2);
		}
		if (this.stillFrom) for (const k of Object.keys(out)) if (typeof out[k] === "number") out[k] = 0;
		return out;
	}

	computeSpellcasting (ctx, d20Penalty) {
		const blocks = [];
		const casters = [];
		let pact = null;
		const itemDc = this.sumActiveItems("bonusSpellSaveDc");
		const itemAtk = this.sumActiveItems("bonusSpellAttack");
		const dcBonus = itemDc + sumArr(this.customMods("spellDc"));
		const atkBonus = itemAtk + sumArr(this.customMods("spellAttack")) + d20Penalty;
		const attackDie = attack => this.withDie("attackDice", attack, {bonus: this.pb, times: 1});
		/** Save DC and spell attack with an ability. No numbers when the ability is not known. */
		const spellStats = ab => (ABILITIES.includes(ab)
			? {ability: ab, dc: 8 + this.pb + this.mod[ab] + dcBonus, attack: this.pb + this.mod[ab] + atkBonus, ...attackDie(this.pb + this.mod[ab] + atkBonus)}
			: {ability: null, dc: null, attack: null});

		for (const ck of this.classOrder) {
			const cls = this.idx.classes.get(ck);
			const cl = this.classLevels.get(ck);
			const sc = this.subclassByClass.get(ck)?.sc;
			const src = this.casterOf(ck);
			if (!src) continue;
			const progression = src.casterProgression;
			// An empty text is an ability that the data check did not know. It gives no numbers.
			const stats = spellStats(src.spellcastingAbility ?? cls.spellcastingAbility ?? "int");
			const {ability} = stats;
			let cantrips = src.cantripProgression ? progressionAt(src.cantripProgression, cl) : 0;
			cantrips += this.effects.filter(e => e.rule.bonusCantrips && e.named.classKey === ck).reduce((a, e) => a + e.rule.bonusCantrips, 0);
			let prepared = 0;
			let known = 0;
			if (src.preparedSpellsProgression) prepared = progressionAt(src.preparedSpellsProgression, cl);
			else if (src.preparedSpells) prepared = Math.max(1, evalPreparedFormula(src.preparedSpells, cl, this.mod));
			if (src.spellsKnownProgression) known = progressionAt(src.spellsKnownProgression, cl);
			// Spells chosen through class features such as 2014 Magical Secrets count against spells known.
			known = Math.max(0, known - (this.knownReserved?.get(ck) || 0));
			let book = 0;
			if (Array.isArray(src.spellsKnownProgressionFixed)) book = src.spellsKnownProgressionFixed.slice(0, cl).reduce((a, b) => a + (Number(b) || 0), 0);

			const ownSlots = slotRowAt(src, cl);
			const slotLevel = this.slotLevelOf(ck);
			const maxLevel = slotLevel || 0;
			if (progression === "pact") pact = pactSlotsAt(cls, cl) || pact;
			else casters.push({ck, progression, cl, ownSlots, slotLevel});
			// No spellcasting yet at this class level (2014 paladin and ranger at level 1).
			if (!maxLevel && !cantrips) continue;
			if (!maxLevel) {
				prepared = 0;
				known = 0;
				book = 0;
			}

			const listKey = src === sc ? subclassKey(sc) : ck;
			const listOptions = this.spellListOptions(src === sc ? null : ck, src === sc ? subclassKey(sc) : null, maxLevel, ck);
			const cantripOptions = listOptions.filter(o => o.level === 0);
			const spellOptions = listOptions.filter(o => o.level > 0);

			const pools = [];
			let alwaysListed = []; // the always prepared spells that are also on the list of the class
			const mk = (suffix, limit, options, labelKey) => {
				if (!limit) return null;
				const id = `spells:${ck}:${suffix}`;
				const value = this.poolValue(id, options, limit);
				const pool = {id, kind: "spell", labelKey, params: {cls: cls.name}, limit, options, value, classKey: ck};
				this.pools.push(pool);
				pools.push(pool);
				return pool;
			};
			mk("cantrips", cantrips, cantripOptions, "pool.cantrips");
			// A spell that was copied into the book, for example from a scroll, uses no pick of the book.
			const copied = book ? this.copiedSpells(ck, () => this.spellListOptions(src === sc ? null : ck, src === sc ? subclassKey(sc) : null, 9, ck)) : [];
			let bookPool = null;
			if (book) bookPool = mk("book", book, spellOptions.filter(o => !copied.includes(o.value)), "pool.spellbook");
			if (known) mk("known", known, spellOptions, "pool.spellsKnown");
			if (prepared) {
				const prepOptions = bookPool ? spellOptions.filter(o => bookPool.value.includes(o.value) || copied.includes(o.value)) : spellOptions;
				// An always prepared spell takes no place. An old Answer with it stays stored, and it counts again without the grant.
				// A grant of another class is a spell of that class only.
				const granted = new Set(this.spellGrants.filter(g => g.kind === "prepared" && (!g.alwaysPreparedClass || g.alwaysPreparedClass === ck)).map(g => g.key));
				alwaysListed = prepOptions.map(o => o.value).filter(key => granted.has(key));
				mk("prepared", prepared, prepOptions.filter(o => !granted.has(o.value)), "pool.spellsPrepared");
			}

			// Mystic Arcanum: one spell of each high level, cast once per long rest without a slot.
			for (const [lvlKey, bySpellLevel] of Object.entries(src.spellsKnownProgressionFixedByLevel || {})) {
				if (Number(lvlKey) > cl) continue;
				for (const [spellLevel, count] of Object.entries(bySpellLevel || {})) {
					const n = Number(count) || 0;
					if (!n) continue;
					const fullList = this.spellListOptions(src === sc ? null : ck, src === sc ? subclassKey(sc) : null, 9, ck).filter(o => o.level === Number(spellLevel));
					const picked = this.choose({id: `spells:${ck}:arcanum:${spellLevel}`, type: "pick", kind: "spell", count: n, params: {count: n, level: spellLevel}, labelKey: "choice.arcanum", origin: {type: "class", name: cls.name, classKey: ck}, options: fullList});
					for (const key of picked || []) {
						const spEnt = this.idx.spells.get(key);
						if (spEnt) this.spellGrants.push({key, name: spEnt.name, source: spEnt.source, kind: "innate", uses: {per: "long", count: 1}, ability, origin: {type: "class", name: cls.name, classKey: ck}, minLevel: lvlKey});
					}
				}
			}

			const own = this.spellGrants.filter(g => g.alwaysPreparedClass === ck && (g.kind === "prepared" || g.kind === "known"));
			const always = own.filter(g => g.kind === "prepared").map(g => g.key);
			const bonusKnown = own.filter(g => g.kind === "known").map(g => g.key);
			// These spells count as spells of the class. A grant can still name another ability.
			const grants = dedupeBy(own, g => `${g.key}|${g.kind}|${g.origin?.name}`).map(g => ({key: g.key, kind: g.kind, uses: g.uses || null, origin: g.origin, ...spellStats(g.ability || ability)}));
			const featureRefs = src === sc ? (sc.subclassFeatures || []).map(ref => getSubclassFeature(this.idx, String(ref))) : (cls.classFeatures || []).map(ref => getClassFeature(this.idx, String(ref?.classFeature || ref)));
			const prepareChange = prepareRule(src, featureRefs.filter(Boolean));
			const ritual = ritualRule(this.ruleset, featureRefs.filter(Boolean));
			const spellbook = book ? [...(bookPool?.value || []), ...copied] : [];
			blocks.push({classKey: ck, className: cls.name, ...stats, cantrips, prepared, known, book, spellbook, maxLevel, progression, alwaysPrepared: [...new Set(always)], alwaysListed, bonusKnown: [...new Set(bonusKnown)], grants, prepareChange, ritual, listKey, pools: pools.map(p => p.id)});
		}

		let slots = [0, 0, 0, 0, 0, 0, 0, 0, 0];
		// Only classes with slots at their level count. Without a table in the data (null), a class counts too.
		const counted = casters.filter(c => c.slotLevel !== 0);
		if (counted.length === 1 && (counted[0].ownSlots || casters.length === 1)) slots = (counted[0].ownSlots || slots).slice(0, 9);
		else if (counted.length) {
			let lvl = 0;
			for (const c of counted) {
				const isArtificer = lc(this.idx.classes.get(c.ck)?.name) === "artificer" || c.progression === "artificer";
				if (c.progression === "full") lvl += c.cl;
				else if (c.progression === "1/2") lvl += isArtificer || this.ruleset === "2024" ? Math.ceil(c.cl / 2) : Math.floor(c.cl / 2);
				else if (c.progression === "artificer") lvl += Math.ceil(c.cl / 2);
				else if (c.progression === "1/3") lvl += Math.floor(c.cl / 3);
			}
			if (lvl > 0) slots = MULTICLASS_SLOTS[Math.min(20, lvl) - 1].slice();
		}
		while (slots.length < 9) slots.push(0);

		// Every granted spell that no class box has. This includes the spells that a class without spellcasting gets.
		const boxed = new Set(blocks.map(b => b.classKey));
		const hasSlots = Boolean(pact) || slots.some(n => n > 0);
		const counterIds = freeUseCounters(this.spellGrants);
		const other = this.spellGrants.filter(g => g.kind !== "expanded" && !(boxed.has(g.alwaysPreparedClass) && (g.kind === "prepared" || g.kind === "known")))
			.map(g => ({key: g.key, name: g.name, source: g.source, kind: g.kind, uses: g.uses || null, origin: g.origin, minLevel: g.minLevel, ...(g.slots && hasSlots ? {slots: true} : {}), ...(counterIds.has(g) ? {counterId: counterIds.get(g)} : {}), ...spellStats(g.ability)}));
		// An item can use the numbers of its caster. With two caster classes, the text does not say which one.
		const statsOf = ({ability, numbers: {own, ...fixed}}) => ({...spellStats(ability || (own && blocks.length === 1 ? blocks[0].ability : null)), ...(ability ? {} : fixed)});
		const itemSpells = this.itemSpells.flatMap(({item, entryId, spells, ...by}) => spells.map(spell => {
			const {ent, key, name, source} = this.findSpell(spell.uid);
			if (!ent) this.missingSpell({key, name, source, origin: {type: "item", name: item}, usage: spell.usage});
			return ent ? {key, name, source, usage: spell.usage, castLevel: spell.castLevel, origin: {type: "item", name: item, entryId}, ...statsOf(by)} : null;
		}).filter(Boolean));
		return {
			classes: blocks, slots, pact,
			// The pool of the variant "spell points". `slots` stays, because it has the levels that the caster reaches.
			...(this.variants.spells === "points" && pointPool(slots) ? {points: pointPool(slots)} : {}),
			other: dedupeBy(other, g => `${g.key}|${g.kind}|${g.origin?.name}`),
			itemSpells: dedupeBy(itemSpells, g => `${g.key}|${g.origin.name}|${g.origin.entryId}|${JSON.stringify(g.usage)}|${g.castLevel}`),
			missing: [...this.missingSpells.values()],
		};
	}

	/** The copied spells of a class that are on its list. A spell above the level of the class stays in the book. */
	copiedSpells (ck, listOf) {
		const stored = this.char.copiedSpells && Object.hasOwn(this.char.copiedSpells, ck) ? this.char.copiedSpells[ck] : null;
		if (!Array.isArray(stored) || !stored.length) return [];
		const listed = new Set(listOf().filter(o => o.level > 0).map(o => o.value));
		return [...new Set(stored.map(String))].filter(key => listed.has(key));
	}

	rawSpellList (classKeyForList, subclassKeyForList) {
		const list = classKeyForList ? (this.idx.spellsByClass.get(classKeyForList) || []) : (this.idx.spellsBySubclass.get(subclassKeyForList) || []);
		// Subclass casters (Eldritch Knight, Arcane Trickster) without their own list use the wizard list of the ruleset.
		if (!list.length && !classKeyForList) return this.idx.spellsByClass.get(this.ruleset === "2024" ? "wizard|xphb" : "wizard|phb") || [];
		return list;
	}

	/**
	 * The classes with a spell list, for spell scrolls: the whole list at every level, with the spells that count as
	 * spells of the class. A class without spellcasting at its level (2014 paladin 1) has its list too.
	 */
	scrollCasters (spellcasting) {
		const out = [];
		for (const ck of this.classOrder) {
			const cls = this.idx.classes.get(ck);
			const block = spellcasting.classes.find(b => b.classKey === ck);
			const ability = block?.ability || cls?.spellcastingAbility;
			if (!ability) continue;
			const own = block && block.listKey !== ck ? this.rawSpellList(null, block.listKey) : this.rawSpellList(ck, null);
			const spells = new Set(own.map(sp => entKey(sp.name, sp.source)));
			for (const g of this.spellGrants) if (g.alwaysPreparedClass === ck && ["expanded", "prepared", "known"].includes(g.kind)) spells.add(g.key);
			out.push({classKey: ck, className: cls.name, ability, maxLevel: block?.maxLevel || 0, spells, book: block?.book ? new Set(block.spellbook) : null});
		}
		return out;
	}

	/** What the sheet shows for each spell scroll: inventory id -> info. */
	scrollInfos (spellcasting, {jack, itemCheckBonus, d20Penalty, arcana, arcanaDice}) {
		const held = this.inventory.filter(i => scrollLevel(i.item) !== null);
		if (!held.length) return new Map();
		// A check with the spellcasting ability uses no skill, so only the 2014 Jack of All Trades adds to it.
		const half = jack && this.ruleset === "2014" ? Math.floor(this.pb / 2) : 0;
		const flat = half + itemCheckBonus + sumArr(this.customMods("check")) + d20Penalty;
		const context = {
			casters: this.scrollCasters(spellcasting), ruleset: this.ruleset, features: this.features, arcana: {bonus: arcana, ...(arcanaDice ? {dice: arcanaDice} : {})},
			checkBonus: ab => {
				const bonus = (this.mod[ab] || 0) + flat;
				return {bonus, ...this.withDie("dice", bonus, {bonus: half, times: 0.5})};
			},
			usable: sp => this.allowSource(sp.source) && this.spellFits(sp),
		};
		return new Map(held.map(({entry, item}) => [entry.id, scrollInfo(this.idx, {...context, entry, item})]));
	}

	spellListOptions (classKeyForList, subclassKeyForList, maxLevel, ownerClassKey) {
		const list = this.rawSpellList(classKeyForList, subclassKeyForList);
		const seen = new Set();
		const out = [];
		const push = sp => {
			if (!sp) return;
			const k = entKey(sp.name, sp.source);
			if (seen.has(k)) return;
			if (!this.allowSource(sp.source)) return;
			if (!this.spellFits(sp)) return;
			if (sp.level > maxLevel && sp.level !== 0) return;
			seen.add(k);
			out.push({value: k, label: sp.name, level: sp.level, source: sp.source, entity: {kind: "spell", key: k}});
		};
		list.forEach(push);
		// Expanded spell lists (warlock patrons, Divine Soul, 2024 Magical Secrets) of this class.
		for (const g of this.spellGrants) {
			if (g.kind !== "expanded" || g.alwaysPreparedClass !== ownerClassKey) continue;
			push(this.idx.spells.get(g.key));
		}
		return out.sort((a, b) => a.level - b.level || a.label.localeCompare(b.label));
	}

	computeAttacks (ctx, d20Penalty) {
		const out = [];
		const archery = this.effects.some(e => e.rule.rangedAttack);
		const thrownBonus = this.effects.reduce((a, e) => a + (e.rule.thrownDamage || 0), 0);
		const armored = this.inventory.some(i => i.entry.equipped && (isArmor(i.item) || isShield(i.item)));
		const dueling = this.effects.some(e => e.rule.note === "dueling");
		const martialArts = armored ? null : this.martialArtsDie();
		const customAtk = sumArr(this.customMods("attack")) + d20Penalty;
		const customDmg = sumArr(this.customMods("damage"));
		const lightWeapons = this.inventory.filter(i => i.entry.equipped && isWeapon(i.item) && propertyCodes(i.item).includes("L") && (this.ruleset === "2024" || itemTypeCode(i.item) === "M"));
		const twoWeaponFighting = this.named.some(n => lc(n.name) === "two-weapon fighting");
		const longLimbs = this.named.some(n => lc(n.name) === "long-limbed") ? 5 : 0;
		const weapons = this.inventory.filter(i => isWeapon(i.item) && (i.entry.equipped || !this.inventory.some(x => x.entry.equipped && isWeapon(x.item))));
		for (const {entry, item, active} of weapons) {
			const props = propertyCodes(item);
			const ranged = itemTypeCode(item) === "R";
			const finesse = props.includes("F");
			const isMonkWeapon = martialArts && this.isMonkWeapon(item, props);
			let ab = ranged ? "dex" : "str";
			if (finesse || isMonkWeapon) ab = this.mod.dex > this.mod.str ? "dex" : "str";
			const prof = this.isProficientWeapon(item);
			const magic = active ? itemBonus(item, "bonusWeapon") : 0;
			const toHit = this.mod[ab] + (prof ? this.pb : 0) + magic + (active ? itemBonus(item, "bonusWeaponAttack") : 0) + (archery && ranged ? 2 : 0) + customAtk;
			// A monk weapon uses the martial arts die when it is better, in one hand and in two hands.
			const betterDie = d => (isMonkWeapon && d && dieAverage(martialArts) > dieAverage(d) ? martialArts : d || null);
			const die = betterDie(item.dmg1);
			const twoHanded = betterDie(item.dmg2);
			const thrown = props.includes("T");
			const dmgBonus = this.mod[ab] + magic + (active ? itemBonus(item, "bonusWeaponDamage") : 0) + customDmg + (thrown && ranged ? thrownBonus : 0);
			// The chosen kind counts for each of its weapons, also for a magic weapon made from one of them.
			const ofKind = w => Boolean(w) && this.masteries.size > 0 && (this.masteries.has(lc(w.name)) || this.masteries.has(this.weaponKindName(w)));
			const mastery = ofKind(item) || ofKind(item._baseKey ? this.idx.baseitems.get(item._baseKey) : null) ? (item.mastery || []).map(m => String(m).split("|")[0]) : [];
			out.push({
				id: entry.id,
				name: itemLabel(item),
				ability: ab,
				proficient: prof,
				toHit,
				...this.withDie("toHitDice", toHit, {bonus: prof ? this.pb : 0, times: 1}),
				damage: die ? withMod(die, dmgBonus) : null,
				versatile: twoHanded ? withMod(twoHanded, dmgBonus) : null,
				// A melee weapon with the Thrown property gets Thrown Weapon Fighting only when thrown.
				thrownDamage: die && thrown && !ranged && thrownBonus ? withMod(die, dmgBonus + thrownBonus) : null,
				// A second light weapon in the other hand: its damage gets no ability bonus without the fighting style.
				offhand: die && lightWeapons.some(i => i.entry === entry) && (lightWeapons.length > 1 || clampInt(entry.qty, 0, 9999, 1) > 1)
					? withMod(die, dmgBonus - (twoWeaponFighting ? 0 : Math.max(0, this.mod[ab]))) : null,
				damageType: item.dmgType || null,
				range: item.range || null,
				reach: ranged ? null : (props.includes("R") ? 10 : 5) + longLimbs,
				properties: props,
				mastery,
				duelingApplies: dueling && !ranged && !props.includes("2H"),
				// The item key, so the sheet can open the item details.
				ref: entry.ref || null,
				ammo: weaponAmmo(entry, item, this.inventory),
			});
		}
		// Unarmed strike
		const natural = this.textEffects.find(e => e.unarmed)?.unarmed || null;
		const uab = (martialArts || natural?.dex) && this.mod.dex > this.mod.str ? "dex" : "str";
		const udie = [martialArts, natural?.die].filter(Boolean).sort((a, b) => dieFaces(b) - dieFaces(a))[0] || null;
		const unarmedHit = this.mod[uab] + this.pb + customAtk;
		out.push({id: "unarmed", name: "Unarmed Strike", ability: uab, proficient: true, toHit: unarmedHit, ...this.withDie("toHitDice", unarmedHit, {bonus: this.pb, times: 1}), damage: udie ? withMod(udie, this.mod[uab] + customDmg) : String(Math.max(1, 1 + this.mod.str + customDmg)), damageType: "B", reach: 5 + longLimbs, properties: [], mastery: [], unarmed: true});
		return out;
	}

	martialArtsDie () {
		for (const ck of this.classOrder) {
			const v = tableValue(this.idx.classes.get(ck), "martial arts", this.classLevels.get(ck));
			if (v?.type === "dice" && v.toRoll?.[0]) return `${v.toRoll[0].number || 1}d${v.toRoll[0].faces}`;
		}
		return null;
	}

	isMonkWeapon (item, props) {
		const t = itemTypeCode(item);
		if (t !== "M") return false;
		if (this.ruleset === "2024") return item.weaponCategory === "simple" || (item.weaponCategory === "martial" && props.includes("L"));
		return (item.weaponCategory === "simple" && !props.includes("2H") && !props.includes("H")) || lc(item.name) === "shortsword";
	}
}

// -------------------------------------------------------------------------------------------------
// Helpers

/** "You can gain this invocation more than once. Each time ..." A further pick then gives the same as the first. */
const TAKE_AGAIN = /\byou (?:can|may) (?:gain|learn|take|choose|select|pick) this (?:[a-z]+ ){1,3}(?:(twice)|more than once|multiple times)\b/i;

/** How often a character can take an optional feature. */
function optionTimes (of) {
	const {times} = textGrants(of);
	const m = times > 1 ? null : TAKE_AGAIN.exec(stripTags(JSON.stringify(of.entries || [])));
	return m ? (m[1] ? 2 : 8) : times;
}

/** The first pick of an option has its key as the id, so the ids of Pools and Choices stay the same. */
const pickId = (key, pick) => (pick > 1 ? `${key}*${pick}` : key);
const pickName = (name, pick) => (pick > 1 ? `${name} (×${pick})` : name);

function clampInt (v, min, max, dflt) {
	const n = Math.trunc(Number(v));
	if (!Number.isFinite(n)) return dflt;
	return Math.max(min, Math.min(max, n));
}

function sumArr (a) {
	return a.reduce((x, y) => x + y, 0);
}

function dedupeBy (arr, fn) {
	const seen = new Set();
	return arr.filter(x => {
		const k = fn(x);
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
}

function withMod (die, mod) {
	if (!mod) return die;
	return `${die}${mod > 0 ? "+" : "-"}${Math.abs(mod)}`;
}

function dieAverage (d) {
	const m = /^(\d*)d(\d+)$/.exec(String(d));
	if (!m) return 0;
	return (Number(m[1] || 1) * (Number(m[2]) + 1)) / 2;
}

export function normaliseAbilitySpec (choose) {
	if (choose.weighted) return {kind: "weighted", from: choose.weighted.from || ABILITIES, weights: choose.weighted.weights || [1]};
	return {kind: "choose", from: choose.from || ABILITIES, count: choose.count || 1, amount: choose.amount || 1};
}

/** The increases when each ability of the list gets the same one, as with "+1/+1/+1" on three abilities. Otherwise null. */
function onlyAbilityValue ({kind, from, weights, count, amount}) {
	const each = kind === "weighted" ? weights : Array(count).fill(amount);
	return from.length === each.length && each.every(w => w === each[0]) ? Object.fromEntries(from.map(ab => [ab, each[0]])) : null;
}

export function validateAbilityValue (spec, raw) {
	if (!spec || !raw || typeof raw !== "object") return {value: null, complete: false};
	const entries = Object.entries(raw).filter(([ab, v]) => spec.from.includes(ab) && Number.isInteger(v) && v > 0);
	if (spec.kind === "weighted") {
		const remaining = [...spec.weights].sort((a, b) => b - a);
		const value = {};
		for (const [ab, v] of entries) {
			const ix = remaining.indexOf(v);
			if (ix < 0) continue;
			remaining.splice(ix, 1);
			value[ab] = v;
		}
		return {value: Object.keys(value).length ? value : null, complete: remaining.length === 0};
	}
	const value = {};
	for (const [ab, v] of entries.slice(0, spec.count)) if (v === spec.amount) value[ab] = v;
	return {value: Object.keys(value).length ? value : null, complete: Object.keys(value).length === spec.count};
}

/** 2014 ASI: {mode: "asi", bonuses: {str: 2}} | {mode: "asi", bonuses: {str: 1, dex: 1}} | {mode: "feat", feat: key} */
export function validateAsiValue (raw, optionValues, abilities = ABILITIES) {
	if (!raw || typeof raw !== "object") return {value: null, complete: false};
	if (raw.mode === "feat") {
		if (typeof raw.feat === "string" && optionValues.has(raw.feat)) return {value: {mode: "feat", feat: raw.feat}, complete: true};
		return {value: {mode: "feat", feat: null}, complete: false};
	}
	if (raw.mode === "asi") {
		const bonuses = {};
		let total = 0;
		for (const [ab, v] of Object.entries(raw.bonuses || {})) {
			if (!abilities.includes(ab) || !Number.isInteger(v) || v < 1 || v > 2) continue;
			if (total + v > 2) continue;
			bonuses[ab] = v;
			total += v;
		}
		return {value: {mode: "asi", bonuses}, complete: total === 2};
	}
	return {value: null, complete: false};
}

/** Evaluate 5etools preparedSpells formulas such as "<$level$> + <$wis_mod$>" or "<$level$> / 2 + <$cha_mod$>". */
export function evalPreparedFormula (formula, level, mod) {
	const expr = String(formula).replace(/<\$([a-z_]+)\$>/g, (m, v) => {
		if (v === "level") return String(level);
		const ab = v.replace(/_mod$/, "");
		return ABILITIES.includes(ab) ? `(${mod[ab]})` : "0";
	});
	if (!/^[0-9+\-*/() ]+$/.test(expr)) return 0;
	return Math.floor(safeArith(expr));
}

/** Tiny arithmetic evaluator (no eval): + - * / with parentheses; division floors like 5e rounding. */
function safeArith (expr) {
	const tokens = expr.match(/\d+|[+\-*/()]/g) || [];
	let i = 0;
	const parseExpr = () => {
		let v = parseTerm();
		while (tokens[i] === "+" || tokens[i] === "-") {
			const op = tokens[i++];
			const r = parseTerm();
			v = op === "+" ? v + r : v - r;
		}
		return v;
	};
	const parseTerm = () => {
		let v = parseFactor();
		while (tokens[i] === "*" || tokens[i] === "/") {
			const op = tokens[i++];
			const r = parseFactor();
			v = op === "*" ? v * r : (r ? Math.floor(v / r) : 0);
		}
		return v;
	};
	const parseFactor = () => {
		const t = tokens[i++];
		if (t === "(") {
			const v = parseExpr();
			i++;
			return v;
		}
		if (t === "-") return -parseFactor();
		return Number(t) || 0;
	};
	try {
		return parseExpr();
	} catch {
		return 0;
	}
}

function slotRowAt (src, level) {
	const groups = [...(src.classTableGroups || []), ...(src.subclassTableGroups || [])];
	for (const g of groups) if (Array.isArray(g.rowsSpellProgression)) return (g.rowsSpellProgression[level - 1] || []).map(n => Number(n) || 0);
	return null;
}

function pactSlotsAt (cls, level) {
	for (const g of cls.classTableGroups || []) {
		const labels = (g.colLabels || []).map(l => lc(stripTags(l)));
		const ixSlots = labels.indexOf("spell slots");
		const ixLevel = labels.indexOf("slot level");
		if (ixSlots < 0 || ixLevel < 0) continue;
		const row = g.rows?.[level - 1];
		if (!row) return null;
		const count = Number(row[ixSlots]) || 0;
		const lvlCell = row[ixLevel];
		const lvl = typeof lvlCell === "number" ? lvlCell : parseInt(stripTags(String(lvlCell)), 10) || 0;
		return {count, level: lvl};
	}
	return null;
}

export function tableValue (cls, label, level) {
	if (!cls) return null;
	for (const g of cls.classTableGroups || []) {
		const ix = (g.colLabels || []).findIndex(l => lc(stripTags(l)) === label);
		if (ix < 0) continue;
		return g.rows?.[level - 1]?.[ix] ?? null;
	}
	return null;
}

/** The full sentence that lets natural armor count beside worn armor. Another form does not count. */
const OVER_ARMOR = /(?:"|[.!?]\s+)you can use your natural armor to determine your ac if the armor you wear would leave you with a lower ac\./i;
/** The full sentences that leave worn armor without a benefit, or that forbid it. A shield can follow, but no other condition. */
const USELESS_ARMOR = /(?:"|[.!?]\s+)you gain no benefit from wearing armor(?:\.|, but if you are using a shield\b)/i;
const NO_WORN_ARMOR = /(?:"|[.!?]\s+)you can['’]t wear (?:light, medium, or heavy )?armor(?:\.|, but if you are using a shield\b)/i;

/** The armor class in the text of a natural armor: {base, ability, overArmor, wornArmor}, or null. `wornArmor`: "useless", "forbidden" or null. */
function parseNaturalArmor (entries) {
	// The books write "AC" and "Armor Class" for the same thing.
	const text = stripTags(JSON.stringify(entries || [])).replace(/\barmor class\b/gi, "AC");
	const overArmor = OVER_ARMOR.test(text);
	const wornArmor = NO_WORN_ARMOR.test(text) ? "forbidden" : USELESS_ARMOR.test(text) ? "useless" : null;
	let m = /AC (?:of|(?:is )?equal to|is)?\s*(\d+)\s*\+\s*(?:your )?(\w+) modifier/i.exec(text);
	if (m) {
		const ab = ABILITY_WORDS[lc(m[2])];
		return {base: Number(m[1]), ability: ab || null, overArmor, wornArmor};
	}
	m = /base AC of (\d+)/i.exec(text) || /AC (?:of|is) (\d+)/i.exec(text);
	if (m) return {base: Number(m[1]), ability: null, overArmor, wornArmor};
	return null;
}

/** What binds a feature behind a reference, from weak to strong: see `fixedValues`. "choice" says that the player picks only some. */
const STATES = [null, "unarmored", "time", "choice"];
const strongerState = (a, b) => STATES[Math.max(STATES.indexOf(a), STATES.indexOf(b))];

function stateOf (feat, ref) {
	const {bound, picks} = fixedValues(feat);
	if (picks.has(String(ref))) return "choice";
	const state = bound.get(String(ref));
	return state === "unarmored" ? state : state ? "time" : null;
}

/** True when a feature that the player chose counts only in a state. The choice itself does not bind it. */
const boundByState = (feat, ref) => ["time", "unarmored"].includes(fixedValues(feat).bound.get(String(ref)));

/** "Your hide grants you a +1 bonus to AC." No condition may stand in the trait, except that the character wears no armor, or no heavy armor. */
const AC_BONUS = /\b(?:you (?:gain|have)|(?:grants?|granting|gives?|giving) you) an? \+(\d+) bonus to (?:your )?AC(?: and resistance to [a-z]+ damage)?\s*\.?$/i;
const NO_ARMOR = /(?:^|\s)(?:while|when|as long as) you(?:(?: are|['’]re) not| aren['’]t) wearing (?:any )?(heavy )?armor\b,?/i;
/** This sentence is about the other options of a lineage. It is no condition for a bonus. */
const LINEAGE_DC = /^if your lineage grants you an ability that allows a saving throw, the DC equals\b/i;
const CONDITION = /\b(?:while|when(?:ever)?|if|until|unless|during|once|as long as|(?:re)?actions?|(?:minute|hour|round|turn)s?|only|except|against|choose|one of)\b/i;

/** The bonus to the armor class in the text of a trait: {bonus, noArmor, noHeavy}, or null. */
function naturalArmorBonus (entries) {
	if (!Array.isArray(entries) || !entries.every(e => typeof e === "string")) return null;
	const lines = entries.flatMap(sentences).filter(line => !LINEAGE_DC.test(line)).map(line => line.replace(/\barmor class\b/gi, "AC"));
	if (lines.some(line => CONDITION.test(line.replace(NO_ARMOR, "")))) return null;
	for (const line of lines) {
		const m = AC_BONUS.exec(line.replace(NO_ARMOR, ""));
		const worn = NO_ARMOR.exec(line);
		if (m) return {bonus: Number(m[1]), noArmor: Boolean(worn && !worn[1]), noHeavy: Boolean(worn?.[1])};
	}
	return null;
}

/** Feature references in entries. With skipOptions, "choose N of these" blocks are left out (they are decisions). */
function collectRefs (entries, {skipOptions = false} = {}, out = []) {
	if (Array.isArray(entries)) entries.forEach(e => collectRefs(e, {skipOptions}, out));
	else if (entries && typeof entries === "object") {
		if (skipOptions && isChoiceBlock(entries)) return out;
		if (entries.type === "refSubclassFeature" && entries.subclassFeature) out.push({type: entries.type, ref: entries.subclassFeature});
		else if (entries.type === "refClassFeature" && entries.classFeature) out.push({type: entries.type, ref: entries.classFeature});
		if (entries.entries) collectRefs(entries.entries, {skipOptions}, out);
		if (entries.items) collectRefs(entries.items, {skipOptions}, out);
	}
	return out;
}

/** An `options` block that asks for a choice between referenced class or subclass features. */
function isChoiceBlock (e) {
	return e?.type === "options" && Number(e.count) >= 1 && Array.isArray(e.entries) && e.entries.length > 0
		&& e.entries.every(x => x?.type === "refClassFeature" || x?.type === "refSubclassFeature");
}

function collectOptionBlocks (entries, out) {
	if (Array.isArray(entries)) entries.forEach(e => collectOptionBlocks(e, out));
	else if (entries && typeof entries === "object") {
		if (isChoiceBlock(entries)) out.push({count: Number(entries.count), entries: entries.entries});
		else if (entries.entries) collectOptionBlocks(entries.entries, out);
	}
	return out;
}

function describeAbilityAlt (a) {
	const parts = [];
	for (const ab of ABILITIES) if (typeof a?.[ab] === "number") parts.push(`${ab.toUpperCase()} +${a[ab]}`);
	if (a?.choose?.weighted) parts.push(a.choose.weighted.weights.map(w => `+${w}`).join("/"));
	else if (a?.choose) parts.push(`${a.choose.count || 1}× +${a.choose.amount || 1}`);
	return parts.join(", ");
}

// The 5etools keys of "any ..." proficiency options and their words (singular, plural). A Map, because the keys come from data.
const PROF_WORDS = new Map([
	["anyArtisansTool", ["artisan's tool", "artisan's tools"]],
	["anyMusicalInstrument", ["musical instrument", "musical instruments"]],
	["anyGamingSet", ["gaming set", "gaming sets"]],
	["anyStandard", ["standard language", "standard languages"]],
	["anyExotic", ["exotic language", "exotic languages"]],
	["anyRare", ["rare language", "rare languages"]],
	["anyLanguage", ["language", "languages"]],
	["any", ["skill", "skills"]],
	["anyProficientSkill", ["skill that you are proficient in", "skills that you are proficient in"]],
]);

// The names of the weapon properties in a filter, by the code that a weapon has.
const WEAPON_PROPERTIES = new Map([["A", "ammunition"], ["AF", "ammunition"], ["BF", "burst fire"], ["F", "finesse"], ["H", "heavy"], ["L", "light"], ["LD", "loading"],
	["R", "reach"], ["RLD", "reload"], ["S", "special"], ["T", "thrown"], ["2H", "two-handed"], ["V", "versatile"]]);

/** The parts of a 5etools filter such as "level=1|school=E;D": each name with its values, in lower case. */
function readFilter (text) {
	const parts = new Map(); // The names come from data.
	for (const part of (typeof text === "string" ? text : "").split("|")) {
		const ix = part.indexOf("=");
		if (ix > 0) parts.set(lc(part.slice(0, ix)).trim(), part.slice(ix + 1).split(";").map(x => lc(x).trim()).filter(Boolean));
	}
	return parts;
}

/**
 * Reads a 5etools weapon filter such as "type=simple weapon;martial weapon|property=finesse;!heavy". `ranges` has "melee"
 * or "ranged", and `without` has the properties with "!" (not).
 */
function readWeaponFilter (text) {
	const parts = readFilter(text);
	const types = parts.get("type") || [];
	const categories = types.map(t => (/martial/.test(t) ? "martial" : /simple/.test(t) ? "simple" : null)).filter(Boolean);
	const ranges = ["melee", "ranged"].filter(r => types.includes(`${r} weapon`));
	const properties = parts.get("property") || [];
	return {types, categories, ranges, properties: properties.filter(p => !p.startsWith("!")), without: properties.filter(p => p.startsWith("!")).map(p => p.slice(1).trim())};
}

/** Whether a weapon is in a filter: its category, melee or ranged, one of the properties, and none of those with "!". */
function fitsWeaponFilter (w, {categories, ranges, properties, without}) {
	const props = propertyCodes(w).flatMap(code => [lc(code), WEAPON_PROPERTIES.get(code)]);
	return (!categories.length || categories.includes(lc(w.weaponCategory)))
		&& (!ranges.length || ranges.includes(isRangedWeapon(w) ? "ranged" : "melee"))
		&& (!properties.length || properties.some(p => props.includes(p)))
		&& !without.some(p => props.includes(p));
}

/** The weapons of a filter in words, such as "Martial weapons (Finesse or Light, not Heavy)". */
function describeWeaponFilter ({categories, ranges, properties, without}) {
	const kinds = [["simple", "martial"].filter(c => categories.includes(c)).join(" and "), ranges.length === 1 ? ranges[0] : "", "weapons"].filter(Boolean).join(" ");
	const names = list => [...new Set(list)].sort().map(displayName).join(" or ");
	const limits = [names(properties), without.length ? `not ${names(without)}` : ""].filter(Boolean).join(", ");
	return `${kinds[0].toUpperCase()}${kinds.slice(1)}${limits ? ` (${limits})` : ""}`;
}

/** A short text for one option of an either-or proficiency grant, such as {anyArtisansTool: 1}. */
export function describeProfObject (o) {
	return Object.entries(o && typeof o === "object" ? o : {}).map(([k, v]) => {
		const words = PROF_WORDS.get(k);
		if (words) {
			const n = Number(v) || 1;
			return n === 1 ? `one ${words[0]}` : `${n} ${words[1]}`;
		}
		if (k === "choose" && v && typeof v === "object") {
			const from = (Array.isArray(v.from) ? v.from : []).map(x => displayName(String(x)));
			const n = Number(v.count) || 1;
			return from.length ? `${n} of: ${from.join(", ")}` : `${n} of your choice`;
		}
		if (k === "all" && v?.fromFilter) return describeWeaponFilter(readWeaponFilter(v.fromFilter));
		return displayName(k);
	}).join(", ");
}

/** The Choices that give a skill, a tool or a language, and which of them. null: each value names its kind. */
const GAIN_KINDS = new Map([["choice.skills", "skill"], ["choice.skillSwap", "skill"], ["choice.tool", "tool"], ["choice.language", "language"], ["choice.skillToolLanguage", null]]);

/** What a value of such a Choice gives, such as "language:elvish". null for another Choice. */
export function gainKey (choice, value) {
	if (!GAIN_KINDS.has(choice.labelKey)) return null;
	const kind = GAIN_KINDS.get(choice.labelKey);
	return kind ? `${kind}:${value}` : String(value);
}

/** Convenience wrapper. */
export function evaluate (char, idx, opts) {
	return new Evaluation(char, idx, opts).run();
}

export {crToPb};

const FEAT_CATEGORY_NAMES = new Map([["G", "General"], ["O", "Origin"], ["FS", "Fighting Style"], ["FS:P", "Fighting Style"], ["FS:R", "Fighting Style"], ["EB", "Epic Boon"], ["D", "Dragonmark"]]);

/** Whether a class feature is the "Epic Boon" of the 2024 rules: an epic boon or another feat. */
export const isEpicBoon = name => lc(name) === "epic boon";

/**
 * The lowest character level at which a feat can be taken: the lowest level among its alternative
 * prerequisites. An Epic Boon without a level in the data needs level 19.
 */
export function featLevel (feat) {
	const alternatives = Array.isArray(feat.prerequisite) && feat.prerequisite.length ? feat.prerequisite : [{}];
	const needs = alternatives.map(p => (typeof p.level === "number" ? p.level : p.level?.level) || (feat.category === "EB" ? 19 : 1));
	return Math.min(...needs);
}

/**
 * Whether a species is of the kind that a prerequisite names. "Elf (High)" and "Sea Elf" are elves, a "Half-Elf" is not.
 * `countsAs` has the kinds that stand only in the data. "small race" means the size.
 */
function speciesIs (species, wanted) {
	const name = lc(wanted).trim();
	if (!name) return true;
	if (name === "small race") return species.size === "S";
	const words = text => ` ${lc(text).split(/[^\p{L}\p{N}'’-]+/u).join(" ")} `;
	return [species.name, ...species.countsAs].some(n => words(n).includes(words(name)));
}

/**
 * The character level at which something was gained, or null when the character does not tell it: an optional feature
 * can come at any level of its Pool, and so can what it gives. A feat has the level of what gave the feat.
 */
function originLevel (origin) {
	let o = origin;
	while (o?.type === "feat") o = o.from;
	if (o?.type === "species" || o?.type === "background") return 1;
	return o?.type === "class" || o?.type === "subclass" ? o.charLevel ?? null : null;
}

/** Whether something comes from an optional feature with this name, also through a feat or another option. */
function comesFromOption (origin, name) {
	let o = origin;
	while (o && !(o.type === "optionalfeature" && o.name === name)) o = o.from;
	return Boolean(o);
}

/** Whether the DM gave a feat, or the feat that gave it. */
function fromExtra (origin) {
	let o = origin;
	while (o?.from) o = o.from;
	return o?.type === "extra";
}

/**
 * Check 5etools feat/optional-feature prerequisites against a computed sheet. Unknown prerequisite types pass.
 * `scores` are the ability scores that count: those before the feat (see `scoresBefore`), or those of the sheet.
 */
export function prereqMetBySheet (prereqs, sheet, level, scores = sheet.scores) {
	if (!Array.isArray(prereqs) || !prereqs.length) return true;
	return prereqs.some(p => {
		if (p.level) {
			const need = typeof p.level === "number" ? p.level : p.level.level;
			if (need && (level ?? sheet.totalLevel) < need) return false;
		}
		if (p.ability && !p.ability.some(a => Object.entries(a).every(([ab, v]) => (scores?.[ab] ?? 0) >= v))) return false;
		if (p.spellcasting || p.spellcasting2020 || p.spellcastingFeature) {
			// 2014 "the ability to cast at least one spell" is also met by species or feat spells.
			const anySpell = p.spellcasting && sheet.ruleset === "2014" && sheet.spellcasting?.other?.length > 0;
			if (!sheet.spellcasting?.classes?.length && !anySpell) return false;
		}
		if (p.proficiency && !p.proficiency.some(pr => Object.entries(pr).every(([k, v]) => (k === "armor" ? sheet.proficiencies?.armor?.includes(String(v).toLowerCase()) : k === "weapon" ? sheet.proficiencies?.weapons?.includes(String(v).toLowerCase()) : true)))) return false;
		if (p.race && sheet.species && !p.race.some(r => speciesIs(sheet.species, r.name))) return false;
		return true;
	});
}

/**
 * Backgrounds per ruleset. 2014: everything outside 2024 books. 2024: 2024 backgrounds, and older ones
 * that have no 2024 reprint (they get the 2024 ability increases and an Origin feat, see processBackground).
 * Each edition has its own custom background.
 */
export function backgroundFits (idx, ent, ruleset) {
	if (ent.edition === "one") return ruleset === "2024";
	if (ent.edition === "classic") return ruleset === "2014";
	if (ent._custom) return ruleset === "2014";
	const srcEd = idx.sourceById.get(lc(ent.source))?.edition;
	if (ruleset === "2014") return srcEd !== "2024";
	if (Array.isArray(ent.ability)) return true;
	return !(ent.reprintedAs || []).some(r => {
		const uid = typeof r === "string" ? r : r?.uid;
		const hit = uid ? getEntity(idx, "background", parseUid(uid).key) : null;
		return Boolean(hit) && (hit.edition === "one" || idx.sourceById.get(lc(hit.source))?.edition === "2024");
	});
}

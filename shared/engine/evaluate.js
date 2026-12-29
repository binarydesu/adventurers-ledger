// The rules engine: evaluates a character (a list of decisions) against compendium data
// and returns every derived value plus the choices and selection pools the character still owes.
// Pure function of (character, data, options) - no I/O, no framework.
// This file collects what species, background, class levels, feats and items give. `sheet/sheet.js` computes the values.

import {abilityMod, displayName, progressionAt, slug, stripTags, summarizeEntries} from "../util.js";
import {exhaustionLoss, OPTIONAL_FEATURE_REPLACES} from "./curated.js";
import {classKey, getClassFeature, getSubclassFeature, subclassKey} from "./data-index.js";
import {AbilityScores, checkBaseScores, customModifiers} from "./collect/ability-scores.js";
import {actionSources} from "./collect/action-sources.js";
import {addBackground, addCreationLanguages} from "./collect/background.js";
import {createCollectors} from "./collect/collectors.js";
import {rulesOfFeatures, rulesOfSubclass} from "./collect/curated-proficiencies.js";
import {readInventory} from "./collect/inventory.js";
import {featureEffects, idleParts, namedFeatures} from "./collect/named-features.js";
import {skillOption} from "./collect/proficiency-options.js";
import {rulesOf} from "./collect/rules.js";
import {addSpecies} from "./collect/species.js";
import {findSpell} from "./collect/spell-search.js";
import {pickExpertise} from "./expertise.js";
import {boundByState, collectOptionBlocks, collectRefs, strongerState} from "./feature-refs.js";
import {averageHp} from "./hit-points.js";
import {meleeOnlyMastery} from "./items.js";
import {meetsRequirement, multiclassRequirement} from "./multiclass.js";
import {clampInt, sum} from "./numbers.js";
import {ownDefenses} from "./own-defenses.js";
import {activeEffects, conditionRules, effectValues} from "./roll-mods.js";
import {buildSheet} from "./sheet/sheet.js";
import {activeSpellEffects} from "./spell-effects.js";
import {fixedValues} from "./text-grants.js";
import {pickMasteries} from "./weapon-mastery.js";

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

/** How many times the engine reads the Pools that late feats open. */
const LATE_ROUNDS = 20;
const FOR_A_TIME = /\b(while|until|as a reaction|bonus action|for (the next )?(\d+|one|a) (minute|hour|round|turn)s?)\b/i;

export class Evaluation {
	constructor (char, idx, opts = {}) {
		this.char = char || {};
		this.idx = idx;
		this.opts = opts;
		this.rules = rulesOf(this.char, idx, opts);
		const {ruleset, variants, skills, moreAbilities, abilities, freeAbilities, totalLevel, pb} = this.rules;
		Object.assign(this, {ruleset, variants, skills, more: moreAbilities, abilities, freeAbilities, totalLevel, pb});
		Object.assign(this, createCollectors(this.rules));
		this.subclassByClass = new Map();
		// Weapon Mastery: the kinds of each class, by class key, and those that a feat adds. They add up.
		this.classMasteries = new Map();
		const own = activeEffects(this.char);
		this.spellEffects = activeSpellEffects(this.char.state, idx, own.map(e => e.name));
		this.activeEffects = [...own, ...this.spellEffects];
		this.conditionRules = conditionRules(this.char.state, this.ruleset, key => this.idx.conditions?.get(key)?.name || displayName(String(key).split("|")[0]));
		this.hpLevelRolls = [];
	}

	// ---------------------------------------------------------------------------------------------
	// Choice helpers

	/**
	 * A feature of a class or a subclass. The books give most of its effects as text (see curated.js), but homebrew
	 * often has them as fields, like a feat. `bound`: another feature gives it only for a time or by a choice, so the
	 * values in its text do not count.
	 */
	gainFeature (ent, origin, extra, idPrefix, bound = false) {
		if (!ent) return null;
		const feature = this.features.add(ent, origin, extra);
		const id = `${idPrefix}:gain:${slug(ent.name)}`;
		this.increases.add(ent.ability, id, origin);
		this.grants.add(this.withLastingDefenses(ent), id, origin);
		if (!bound) this.values.addFromText(ent, extra.classKey);
		return feature;
	}

	/** A resistance that a feature gives only for a time is not on the sheet all the time. The notes name it. */
	withLastingDefenses (ent) {
		const given = ["resist", "immune", "conditionImmune"].filter(f => ent[f]?.length);
		if (!given.length) return ent;
		const sentences = stripTags(JSON.stringify(ent.entries || [])).split(/(?<=[.!])\s|","|"\]/);
		if (sentences.some(s => /\b(resist|immun)/i.test(s) && /\byou\b/i.test(s) && !FOR_A_TIME.test(s))) return ent;
		for (const f of given) this.notes.addData(ent.name, "time", f);
		return {...ent, resist: null, immune: null, conditionImmune: null};
	}

	// ---------------------------------------------------------------------------------------------
	// Grant parsing (5etools proficiency / ability / spell structures)

	// ---------------------------------------------------------------------------------------------
	// Classes and levels

	processLevels () {
		const levels = Array.isArray(this.char.levels) ? this.char.levels : [];
		if (!levels.length) this.decisions.addOpen("class");
		levels.forEach((L, i) => {
			const n = i + 1;
			const cls = this.idx.classes.get(lc(L?.class));
			if (!cls) {
				this.notes.add("warn.unknownClass", {level: n, key: L?.class});
				return;
			}
			const ck = classKey(cls);
			const cl = this.classes.advance(cls);
			const origin = {type: "class", name: cls.name, level: cl, charLevel: n, classKey: ck};
			const P = `L${n}`;

			// Hit points
			const faces = cls.hd?.faces || 8;
			let hp;
			if (n === 1) hp = faces;
			else if (Number.isInteger(L.hp) && L.hp >= 1 && L.hp <= faces) hp = L.hp;
			else hp = averageHp(faces);
			this.hpLevelRolls.push({level: n, classKey: ck, faces, value: hp, rolled: n > 1 && Number.isInteger(L.hp)});

			if (cl === 1) {
				this.notes.addChecked(cls);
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
				if (Number(this.decisions.stored(`${P}:ocf:${slug(f.name)}`)) !== 1) continue;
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
					this.notes.add("warn.missingFeature", {uid});
					continue;
				}
				const own = ownSources.has(lc(feat.source));
				if (!own && !this.rules.allowsSource(feat.source)) continue;
				if (own && !feat.isClassFeatureVariant && replacedHere.has(lc(feat.name))) continue;
				// Optional class features (TCE variants, additions from other books) only apply when chosen.
				if (feat.isClassFeatureVariant || !own) {
					const replaces = replacedFeatures(feat);
					const help = {name: feat.name, text: summarizeEntries(withoutOptionalMarker(feat.entries), 260), source: feat.source, replaces: replaces.length ? replaces : null, adds: !replaces.length && lc(feat.source) === "tce", optional: true};
					const use = this.decisions.choose({id: `${P}:ocf:${slug(feat.name)}`, type: "alt", labelKey: "choice.optionalFeature", params: {name: feat.name}, origin, optional: true, help,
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
			this.featQueue.chooseByLevel(cls, P, origin, n, progression => progressionAt(progression, cl) - progressionAt(progression, cl - 1));
			// Optional feature pools (invocations, metamagic, maneuvers, ...)
			this.optionPools.open(cls, `${ck}`, cl, {type: "class", name: cls.name, classKey: ck});
			// Weapon mastery: the number of this class at this class level replaces the number at the level before.
			if (cls.itemMasteriesProgression) {
				const own = this.classMasteries.get(ck) || {meleeOnly: this.meleeOnlyClass(cls)};
				this.classMasteries.set(ck, {...own, count: progressionAt(cls.itemMasteriesProgression, cl)});
			}
		});
	}

	applyStartingProficiencies (cls, P, origin) {
		for (const ab of cls.proficiency || []) this.proficiencies.saves.add(ab);
		this.applyClassProficiencies(cls.startingProficiencies || {}, `${P}:class`, origin, true);
	}

	/** The armor, weapons, tools and skills that a class gives. The data has a field with choices, or a list of texts. */
	applyClassProficiencies (given, id, origin, isFirstClass = false) {
		const nameOf = x => stripTags(typeof x === "string" ? x : x?.proficiency || "");
		if (given.armorProficiencies) this.grants.addProficiencies("armor", given.armorProficiencies, id, origin);
		else for (const a of given.armor || []) this.proficiencies.grant("armor", nameOf(a));
		if (given.weaponProficiencies) this.grants.addProficiencies("weapon", given.weaponProficiencies, id, origin);
		else for (const w of given.weapons || []) this.proficiencies.grant("weapon", nameOf(w));
		if (given.toolProficiencies) this.grants.addProficiencies("tool", given.toolProficiencies, id, origin);
		else for (const t of given.tools || []) this.proficiencies.grant("tool", stripTags(String(t)), {origin});
		if (given.skills) this.grants.addProficiencies("skill", given.skills, id, origin, {isFirstClass});
	}

	applyMulticlass (cls, P, origin) {
		const mc = cls.multiclassing || {};
		if (!this.opts.skipPrereqs) {
			// Evaluated later once ability scores are known. Both the new class and the class the
			// character already has must meet their requirements (PHB, multiclassing).
			this.multiclassChecks = this.multiclassChecks || [];
			const first = this.idx.classes.get(this.classes.keys[0]);
			for (const each of first && first !== cls ? [first, cls] : [cls]) {
				const requirement = multiclassRequirement(each);
				if (requirement && !this.multiclassChecks.some(x => x.cls === each)) this.multiclassChecks.push({cls: each, requirement});
			}
		}
		this.applyClassProficiencies(mc.proficienciesGained || {}, `${P}:mc`, origin);
	}

	handleClassFeature (feat, cls, cl, n, P, origin) {
		const name = lc(feat.name);
		if (name === "ability score improvement") {
			if (this.ruleset === "2024") {
				// In the 2024 rules, this feature gives any feat that the character qualifies for, not only the one of the same name.
				this.featQueue.choose({id: `${P}:asi`, categories: this.featQueue.anyCategories(n), origin: {...origin, feature: feat.name}, level: n});
			} else {
				const opts = [{value: "asi", label: "asi"}, ...this.featQueue.optionsFor(null, origin.charLevel, this.decisions.stored(`${P}:asi`)?.feat)];
				const v = this.decisions.choose({id: `${P}:asi`, type: "asi", labelKey: "choice.asiOrFeat", origin: {...origin, feature: feat.name}, options: opts, level: n, ...(this.more.length ? {from: this.freeAbilities} : {})});
				if (v?.mode === "asi") this.increases.addEach(v.bonuses, origin);
				else if (v?.mode === "feat") this.featQueue.add({key: v.feat, originId: `${P}:asi`, origin, level: n});
				else if (!v) this.featQueue.add({key: null, originId: `${P}:asi`, origin, level: n});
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
			if (!this.rules.allowsSource(sc.source)) continue;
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
			if (sc && classKeys.includes(`${lc(sc.className)}|${lc(sc.classSource || "PHB")}`) && this.rules.allowsSource(sc.source)) {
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
		this.decisions.choices.push({id: `subclass:${ck}`, type: "entity", kind: "subclass", labelKey: "choice.subclass", params: {cls: cls.name, title: cls.subclassTitle || "Subclass"}, origin, options, value: valid ? stored : null, missing: !valid, level: n, storage: "subclasses"});
		if (!valid) return;
		const sc = this.idx.subclasses.get(stored);
		this.classes.subclasses.set(ck, sc);
		this.subclassByClass.set(ck, {sc, firstLevel, given: new Set(), nested: new Map(), later: []});
		this.notes.addChecked(sc);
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
			this.features.remove(before.feature);
			nested.delete(feat);
			given.delete(feat);
			return true;
		};
		for (const ref of sc.subclassFeatures || []) {
			const lvl = Number(String(ref).split("|")[5]);
			if (lvl !== cl) continue;
			const f = getSubclassFeature(this.idx, ref);
			if (!f) {
				this.notes.add("warn.missingFeature", {uid: ref});
				continue;
			}
			if (again(f)) continue;
			give(f);
			options(f);
			const header = this.introducesSubclass(f, sc);
			for (const {ref: subRef, feat: sf} of this.featuresIn(f)) {
				if (again(sf) || !isNew(sf, null)) continue;
				const {mode} = this.modes.of(f, ck) || {};
				if (mode?.value && this.modes.boundIn(f, subRef, ck).play === "idle") {
					later.push({feat: sf, state: "choice", play: "idle"});
					continue;
				}
				give(sf, {hiddenInList: true}, !header && fixedValues(f).bound.has(subRef));
				options(sf);
				open.push({feat: sf, state: header ? null : this.modes.boundIn(f, subRef, ck).state});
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
			const feature = plain ? this.features.add(feat, scOrigin, {classKey: ck, subclass: true, ...extra, ...(state ? {state} : {})}) : give(feat, extra);
			nested.set(feat, {state, feature});
			if (play === "idle") this.modes.idle.push(feature);
			if (!state) {
				if (play) this.values.addFromText(feat, ck);
				else options(feat);
			}
			open.push({feat, state, play});
		};
		for (const {feat, state, play} of later.splice(0)) reach(feat, state, play);
		for (const {feat, state, play} of open) {
			const header = this.introducesSubclass(feat, sc);
			for (const {ref, feat: sf} of this.featuresIn(feat)) {
				const bound = header ? {state: null, play: null} : this.modes.boundIn(feat, ref, ck);
				reach(sf, strongerState(state, bound.state), play === "idle" ? play : bound.play || play);
			}
		}
		const numbers = new Map();
		this.featQueue.chooseByLevel(sc, `${P}:sub`, scOrigin, n, progression => progressionAt(progression, cl) - progressionAt(progression, cl - 1), numbers);
		// The feats of the levels before the choice of the subclass. They come last, so the ids of the others stay.
		if (cl === firstLevel) this.featQueue.chooseByLevel(sc, `${P}:sub`, scOrigin, n, progression => progressionAt(progression, cl - 1), numbers);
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
				return ent && this.rules.allowsSource(ent.source) ? {value: String(ref), label: ent.name, source: ent.source, summary: summarizeEntries(ent.entries, 200)} : null;
			}).filter(Boolean);
			const id = `${idPrefix}:${slug(feat.name)}${bi ? `:${bi}` : ""}`;
			const count = Math.min(b.count, options.length);
			const help = {name: feat.name, text: summarizeEntries(feat.entries, 220)};
			const picked = this.decisions.choose({id, type: "pick", count, params: {count, name: feat.name}, labelKey: "choice.featureOption", origin: {...origin, feature: feat.name}, options, help});
			for (const ref of picked || []) onChosen(ref);
		});
	}

	/** Called after all levels: subclass-wide data that depends on class level. */
	processSubclassExtras () {
		// Class-level spell grants (Hunter's Mark, Divine Smite, Magical Secrets, ...).
		for (const ck of this.classes.keys) {
			const cls = this.idx.classes.get(ck);
			if (cls?.additionalSpells) this.spells.add(cls.additionalSpells, `cls:${slug(ck)}`, {type: "class", name: cls.name, classKey: ck}, {level: this.classes.levelOf(ck), classKey: ck, inherited: cls.spellcastingAbility, countsAsKnown: true});
		}
		// Proficiencies that subclasses grant only in their text.
		for (const [ck, {sc}] of this.subclassByClass) {
			const rules = rulesOfSubclass({subclass: sc, cls: this.classes.ruleName(ck), level: this.classes.levelOf(ck)}, this.ruleset);
			for (const rule of rules) this.proficiencies.grantRule(rule);
		}
		for (const [ck, {sc, firstLevel, given}] of this.subclassByClass) {
			const cl = this.classes.levelOf(ck);
			const cls = this.idx.classes.get(ck);
			// The character had no subclass at these levels, so the player decides what to do with the feature.
			for (const ref of sc.subclassFeatures || []) {
				const level = Number(String(ref).split("|")[5]);
				const f = level < firstLevel ? getSubclassFeature(this.idx, ref) : null;
				if (f && !given.has(f)) this.notes.addData(f.name, "early", "subclassFeatures", level);
			}
			this.optionPools.open(sc, `${ck}|sub`, cl, {type: "subclass", name: sc.name, classKey: ck});
			if (sc.additionalSpells) this.spells.add(sc.additionalSpells, `sub:${slug(sc.shortName)}`, {type: "subclass", name: sc.name, classKey: ck}, {level: cl, classKey: ck, inherited: cls?.spellcastingAbility});
		}
	}

	// ---------------------------------------------------------------------------------------------
	// Feats

	// ---------------------------------------------------------------------------------------------
	// Optional features (pools)

	/** Whether the "Weapon Mastery" feature of a class allows melee weapons only. */
	meleeOnlyClass (cls) {
		const ref = (cls.classFeatures || []).map(r => String(typeof r === "string" ? r : r?.classFeature)).find(uid => lc(uid.split("|")[0]) === "weapon mastery");
		return Boolean(ref) && meleeOnlyMastery(getClassFeature(this.idx, ref));
	}

	// ---------------------------------------------------------------------------------------------
	// Derived values

	run () {
		const {species, size} = addSpecies(this);
		this.values.closeSpecies();
		const background = addBackground(this);
		addCreationLanguages(this);
		this.processLevels();
		this.processSubclassExtras();
		this.feats.readQueue();
		this.options.readPools();
		this.options.readExtras();
		this.feats.readQueue();
		// The feats of the last two steps can open Pools, and an option of such a Pool can give a feat again.
		for (let round = 0; round < LATE_ROUNDS && this.optionPools.hasUnread; ++round) {
			this.options.readPools();
			this.feats.readQueue();
		}
		this.options.hideTaken();
		this.inventory = readInventory(this.rules, this.notes);
		for (const {kind, value} of [...this.inventory.defenses, ...ownDefenses(this.char)]) this.values.addDefense(kind, value);
		this.scores = new AbilityScores({
			rules: this.rules, increases: this.increases.all, items: this.inventory.active, effects: this.activeEffects,
		});
		this.mod = Object.fromEntries(this.abilities.map(ab => [ab, abilityMod(this.scores.current[ab])]));
		this.spells.setUses({pb: this.pb, mod: this.mod});
		checkBaseScores(this);
		const {all} = this.features;
		this.withUses = namedFeatures(all, this.modes, this.classes);
		this.named = this.withUses.filter(n => !n.feature.state);
		for (const rule of rulesOfFeatures(this.named, this.ruleset)) this.proficiencies.grantRule(rule);
		this.effects = featureEffects(this.named, this.values.textEffects, this.classes, this.ruleset);
		this.openProficiencyPools();
		const sheet = this.computeSheet({species, size, background});
		this.proficiencies.markKnown(this.decisions.choices);
		this.checkPrereqs(sheet);
		const open = this.decisions.countOpen();
		return {
			ruleset: this.ruleset,
			sheet,
			choices: this.decisions.choices,
			pools: this.decisions.pools,
			features: this.features.all,
			warnings: this.notes.list,
			...open,
		};
	}

	checkPrereqs (sheet) {
		for (const {cls, requirement} of this.multiclassChecks || []) {
			if (!meetsRequirement(requirement, this.scores.current)) this.notes.add("warn.multiclassPrereq", {cls: cls.name});
		}
		this.feats.checkPrerequisites(sheet, this.scores);
	}

	/** Expertise and Weapon Mastery. Their Pools come last, because they offer what the character is proficient in. */
	openProficiencyPools () {
		const addPool = def => this.decisions.addPool(def);
		const expertise = pickExpertise({
			named: this.named,
			grants: this.proficiencies.expertise,
			proficient: [...this.proficiencies.skills.keys()],
			ruleset: this.ruleset,
			optionOf: skill => skillOption(this.rules, skill),
		}, addPool);
		for (const skill of expertise) this.proficiencies.addSkill(skill, 2);
		this.mastery = pickMasteries({
			idx: this.idx,
			ruleset: this.ruleset,
			prof: this.proficiencies,
			shares: [...this.classMasteries.values()],
			more: this.feats.masteries,
			stored: this.decisions.storedPool("mastery"),
			allowSource: this.rules.allowsSource,
		}, {addPool, warn: (key, params) => this.notes.add(key, params)});
	}

	/** What the modules of the sheet read, see `Facts` in sheet/sheet.js. */
	sheetFacts () {
		const {char, idx, ruleset} = this;
		const exhaustion = clampInt(char.state?.exhaustion, 0, 10, 0);
		return {
			char, idx, ruleset, variants: this.variants,
			totalLevel: this.totalLevel, pb: this.pb, classes: this.classes.keys.map(ck => this.classes.of(ck)),
			hpLevelRolls: this.hpLevelRolls,
			abilities: this.abilities, scores: this.scores.current, mod: this.mod,
			skills: this.skills, prof: this.proficiencies, mastery: this.mastery,
			features: this.features.all, named: this.named, withUses: this.withUses,
			idleParts: idleParts(this.features.all, this.modes, this.classes),
			actionSources: actionSources(this), modes: this.modes.byId, effects: this.effects, textEffects: this.values.textEffects,
			baseSpeed: this.values.speed, textSpeeds: this.values.textSpeeds,
			senses: this.values.senses, resist: this.values.resist, immune: this.values.immune, conditionImmune: this.values.conditionImmune,
			inventory: this.inventory.rows, attunedCount: this.inventory.attunedCount, itemSpells: this.inventory.spells,
			spellGrants: this.spells.list, knownReserved: this.spells.reserved,
			exhaustion, d20Penalty: 0 - exhaustionLoss(ruleset, exhaustion).d20,
			conditionRules: this.conditionRules, activeEffects: this.activeEffects, spellEffects: this.spellEffects,
			modifier: target => sum([...customModifiers(char, target), ...effectValues(this.activeEffects, target)]),
			isUsableSpell: this.rules.allowsSpell,
			findSpell: ref => findSpell(this.rules, ref),
		};
	}

	/** The sheet. The spells of the classes open the last Decisions. */
	computeSheet (origins) {
		return buildSheet({...origins, ...this.sheetFacts()}, {
			choose: def => this.decisions.choose(def),
			addPool: def => this.decisions.addPool(def),
			warn: (key, params) => this.notes.add(key, params),
			noteMissing: spells => this.spells.addMissing(spells),
		});
	}
}

/** The whole result for a character: the sheet, the Decisions, the features and the notes. */
export function evaluate (char, idx, opts) {
	return new Evaluation(char, idx, opts).run();
}

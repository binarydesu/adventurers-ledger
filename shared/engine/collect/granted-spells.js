// The spells that species, backgrounds, feats, options and classes give, besides the ones that a class learns.
import {ABILITIES, displayName, entKey, lc, slug} from "../../util.js";
import {castLevels, markedLevel} from "../cast-levels.js";
import {slotLevelOf} from "../class-table.js";
import {ownEntries} from "../named-options.js";
import {allowsSlots, grantUsage, spellBlockLabel} from "../spell-list.js";
import {correctUses, spellUses} from "../spell-uses.js";
import {spellListPicks, traitSpellBlock} from "../spell-list-picks.js";
import {preparesSpellsOfMark, spellAbilityInText, spellPicksInText, spellTableInText, spellsInText, taggedSpellPick} from "../text-spells.js";
import {followsSpellLevels, spellLists} from "./spell-lists.js";
import {findSpell, hasSpellOfFilter, spellsOfFilter, spellsOfList} from "./spell-search.js";

/** The spellcasting ability that belongs to the spell list of a class. */
const LIST_ABILITY = new Map([
	["wizard", "int"], ["cleric", "wis"], ["druid", "wis"], ["bard", "cha"], ["sorcerer", "cha"], ["warlock", "cha"],
]);

/** The names of the classes that have a spell on their list. */
function classesOf (spell) {
	const keys = [...(spell?._classes || []), ...(spell?._classVariants || [])];
	return [...new Set(keys.map(key => key.split("|")[0]))];
}

/** The level of a cast that is higher than the one of the spell, or null. */
const raisedLevel = (spell, level) => (level > spell?.level ? level : null);

const originKey = ({type, name} = {}) => `${type}|${name}`;

export class GrantedSpells {
	/**
	 * @param {object} collectors
	 * @param {import("./rules.js").Rules} collectors.rules
	 * @param {import("./class-progress.js").ClassProgress} collectors.classes
	 */
	constructor ({rules, decisions, notes, classes}) {
		Object.assign(this, {rules, decisions, notes, classes});
		this.list = []; // {key, name, source, kind, uses, useList, slots, ability, origin, minLevel, alwaysPreparedClass}
		this.reserved = new Map(); // class key -> how many known spells the features of the class choose
		this.missing = new Map(); // "key|origin" -> row of the sheet
		this.complete = new Set(); // the origins whose texts give no spells, see `originKey`
		this.fromLists = new Map(); // key of an optional feature -> the spells that the player picked for it
	}

	/**
	 * Adds the spells of the field `additionalSpells`: a list of blocks, of which the player picks one.
	 * `level` is the level that the blocks count by, else the character level. `inherited` is the ability for "inherit".
	 * `classKey` is the class that has the spells always prepared. With `countsAsKnown`, its known spells count against
	 * the number that the class can learn. `entries` is the text of the origin. It can allow spell slots for a spell with
	 * a free use, and it can limit a spell that the data gives without a limit. `feature` is the name of the feature whose
	 * counter these free uses replace.
	 */
	add (blocks, idPrefix, origin, {level = this.rules.totalLevel, inherited, classKey, countsAsKnown = false, entries = null, feature} = {}) {
		const block = this.#chooseBlock(blocks, idPrefix, origin);
		if (blocks?.length > 1 || JSON.stringify(blocks ?? null).includes('"choose"')) this.leaveTextsOf(origin);
		if (!block) return;
		const first = this.list.length;
		const abilityId = `${idPrefix}:spells:ability`;
		const ability = this.#abilityOf(block, abilityId, origin, inherited);
		const slotLevel = classKey ? slotLevelOf(this.classes.of(classKey)) : null;
		const isReached = (minLevel, kind) => {
			if (minLevel === "_") return true;
			if (!/^s\d$/.test(minLevel)) return Number(minLevel) <= level;
			// "s1".."s9" keys are spell levels: the spells come when the class has slots of this level. `spellOptions`
			// limits the expanded lists, because a spell scroll needs the whole list.
			return kind === "expanded" || slotLevel === null || Number(minLevel.slice(1)) <= slotLevel;
		};
		const grant = {ability, origin, alwaysPreparedClass: classKey, ...(feature ? {feature} : {})};
		const levelOf = ref => findSpell(this.rules, ref).ent?.level;
		const bySlots = ["known", "prepared"].filter(kind => slotLevel !== null && followsSpellLevels(block[kind], levelOf));
		const inText = {withSlots: allowsSlots(entries), usesInText: spellUses(entries), levelsInText: castLevels(entries)};
		const shared = {idPrefix, slotLevel, bySlots, countsAsKnown, ...inText, grant};
		for (const list of spellLists(block, isReached)) this.#addList(list, shared);
		// The question for the ability names the spells that it is for.
		const asked = this.decisions.find(abilityId);
		if (asked) asked.spells = [...new Set(this.list.slice(first).filter(g => !g.viaAll).map(g => g.name))];
	}

	/** The texts of this origin give no spells. */
	leaveTextsOf (origin) {
		this.complete.add(originKey(origin));
	}

	#chooseBlock (blocks, idPrefix, origin) {
		if (!Array.isArray(blocks) || !blocks.length) return null;
		if (blocks.length === 1) return blocks[0];
		const all = this.#blockOptions(blocks);
		const useful = all.filter(({value}) => !this.#isDeadEnd(blocks[value]));
		const options = useful.length ? useful : all;
		const index = this.decisions.choose({id: `${idPrefix}:spells:alt`, type: "alt", labelKey: "choice.spellOption", origin, options});
		return index === null ? null : blocks[index];
	}

	/**
	 * Whether a block only lets the player choose, and no spell fits. For example, the bard of the 2014 core book has no
	 * cantrip with an attack roll for Spell Sniper.
	 */
	#isDeadEnd (block) {
		const entries = spellLists(block, () => true).flatMap(({spells}) => (Array.isArray(spells) ? spells : [{}]));
		const isEmpty = ({choose} = {}) => {
			if (Array.isArray(choose?.from)) return !spellsOfList(this.rules, choose.from).length;
			return typeof choose === "string" && !hasSpellOfFilter(this.rules, choose);
		};
		return entries.length > 0 && entries.every(entry => typeof entry !== "string" && isEmpty(entry ?? {}));
	}

	/** The alternatives of `additionalSpells`. One without a name says which spells it gives. */
	#blockOptions (blocks) {
		const labels = blocks.map(b => String(b?.name || "") || spellBlockLabel(b, ref => findSpell(this.rules, ref).name));
		return labels.map((label, value) => {
			if (!label) return {value, label: `Option ${value + 1}`};
			// Two blocks can differ in more than the label says.
			const isTwice = labels.indexOf(label) !== labels.lastIndexOf(label);
			return {value, label: isTwice ? `${label} (${value + 1})` : label};
		});
	}

	#abilityOf (block, id, origin, inherited) {
		let ability = block.ability === "inherit" ? inherited : block.ability;
		if (block.ability?.choose) ability = this.#chooseAbility(id, origin, block.ability.choose);
		if (ABILITIES.includes(ability)) return ability;
		// Most class and subclass data names no ability (or "inherit"): then the spells use the spellcasting ability of the class.
		return block.ability == null || block.ability === "inherit" ? this.classes.spellAbility(origin) : null;
	}

	#chooseAbility (id, origin, abilities, more = {}) {
		const options = abilities.map(a => ({value: a, label: a.toUpperCase()}));
		const picked = this.decisions.choose({
			id, type: "pick", count: 1, params: {count: 1}, labelKey: "choice.spellAbility", ...more, origin, options,
		});
		return picked[0] || null;
	}

	/** One list of a block, see `spellLists`. Its entries are names, Choices, or filters for all spells that match. */
	#addList ({kind, minLevel, spells, uses, isOpen}, {idPrefix, slotLevel, bySlots, countsAsKnown, withSlots, usesInText, levelsInText, grant: shared}) {
		const isLimited = Boolean(uses?.per) && uses.per !== "resource";
		// "1e" gives one use for each spell. With "1", all spells of the list share the use.
		const useList = isLimited && !uses.each ? `${idPrefix}:${minLevel}:${uses.per}:${uses.by || uses.count}` : null;
		// "You always have this spell prepared. You can cast it once without a spell slot": the spell counts as both. A known
		// spell with free uses counts as known only for the class that learns it.
		const isListedToo = Boolean(uses) && (kind === "prepared" || (kind === "known" && Boolean(shared.alwaysPreparedClass)));
		const grant = {
			...shared, kind: uses ? "innate" : kind, minLevel, uses, useList, slots: withSlots && isLimited, listedAs: isListedToo ? kind : null,
		};
		// A list without class levels, or with levels of spells: a class has a spell only when its slots reach the level of the spell.
		const hasNoLevels = minLevel.startsWith("_") && ["known", "prepared"].includes(kind) && slotLevel !== null;
		const needsSlots = hasNoLevels || (bySlots.includes(kind) && !uses);
		const isInReach = spell => !(needsSlots && spell?.level > slotLevel);
		const reserve = count => {
			const {alwaysPreparedClass: key} = grant;
			if (countsAsKnown && key && kind === "known" && !uses) this.reserved.set(key, (this.reserved.get(key) || 0) + count);
		};
		spells.forEach((entry, i) => {
			if (typeof entry === "string") {
				if (this.#addNamed(entry, grant, isInReach, {isOpen, usesInText, levelsInText, withSlots})) reserve(1);
			} else if (entry?.choose != null) {
				reserve(this.#addChosen(entry, `${idPrefix}:spells:${kind}:${minLevel}:${i}`, grant, isInReach));
			} else if (entry?.all != null) this.#addAll(entry.all, grant, isInReach);
		});
	}

	/** Adds one spell. With `listedAs`, it is also a prepared or known spell without a limit. */
	#push ({listedAs, ...grant}, spell) {
		if (listedAs) this.list.push({...grant, kind: listedAs, uses: undefined, useList: null, slots: false, ...spell});
		this.list.push({...grant, ...spell});
	}

	/** Returns whether the character gets the spell. The text can have a limit for it that the data does not have. */
	#addNamed (ref, listed, isInReach, {isOpen, usesInText, levelsInText, withSlots}) {
		const {ent, key, name, source} = findSpell(this.rules, ref);
		if (!isInReach(ent)) return false;
		const uses = ent?.level ? correctUses(listed.uses, isOpen, usesInText.get(lc(name))) : listed.uses;
		const grant = uses === listed.uses ? listed : {...listed, kind: "innate", uses, useList: uses.each ? null : listed.useList, slots: withSlots};
		const {kind, origin} = grant;
		if (!ent && kind !== "expanded") this.#noteMissing({key, name, source, origin, usage: grantUsage({kind, uses})});
		const higher = uses && raisedLevel(ent, markedLevel(ref) || levelsInText.get(lc(name)));
		this.#push(grant, {key, name, source, cantrip: ref.includes("#c"), ...(higher ? {castLevel: higher} : {})});
		return true;
	}

	/**
	 * A Choice is a filter as text, or a fixed list: {from: [names], count}. Any other form offers nothing, because a filter
	 * that the app cannot read would offer every spell. Returns how many spells the player can pick.
	 */
	#addChosen ({choose, count: ownCount}, id, grant, isInReach) {
		const isFilter = typeof choose === "string";
		if (!isFilter && !Array.isArray(choose.from)) return 0;
		const {spells} = this.rules.idx;
		const found = isFilter ? spellsOfFilter(this.rules, choose) : spellsOfList(this.rules, choose.from);
		const options = found.filter(o => isInReach(spells.get(o.value)));
		const count = ownCount || choose.count || 1;
		const picked = this.decisions.choose({
			id, type: "pick", kind: "spell", count, ...this.#spellLabel(count, grant.feature ? {name: grant.feature} : grant.origin, options),
			origin: grant.origin, options,
		});
		// Ritual Caster: the spells can only be cast as rituals, so they have no daily uses.
		const onlyRitual = isFilter && /components & miscellaneous=[^|]*ritual/i.test(choose);
		for (const key of picked) {
			const {name, source} = spells.get(key);
			this.#push(grant, {key, name, source, ...(onlyRitual ? {uses: {ritual: true}, slots: false} : {})});
		}
		return count;
	}

	/** The name of a Choice of spells: what the player picks, and what gives it, such as "Cantrip from High Elf". */
	#spellLabel (count, origin, options) {
		if (!origin?.name) return {labelKey: "choice.spell", params: {count}};
		const levels = new Set(options.map(o => this.rules.idx.spells.get(o.value)?.level));
		const [level] = levels.size === 1 ? levels : [];
		const kind = level === undefined ? "spell" : level === 0 ? "cantrip" : "level";
		return {labelKey: `choice.spellFrom.${kind}${count === 1 ? "" : "s"}`, params: {count, level, name: origin.name}};
	}

	/** Every spell matching the filter (e.g. Divine Soul: all cleric spells join the sorcerer list). */
	#addAll (filter, grant, isInReach) {
		const {slots: _, ...rest} = grant;
		for (const {value: key, label: name, source} of spellsOfFilter(this.rules, String(filter))) {
			if (isInReach(this.rules.idx.spells.get(key))) this.#push(rest, {key, name, source, viaAll: true});
		}
	}

	/**
	 * A spell from the list of any class. The list sets the spellcasting ability, so the player decides only for a spell
	 * that stands on lists with different abilities. `feature` is the key of the entry. A further pick of it takes
	 * another cantrip, or a level 1 spell from the list of a cantrip that the player already has through it.
	 */
	addFromClassList ({levels}, feature, idPrefix, origin) {
		const {spells} = this.rules.idx;
		const before = this.fromLists.get(feature) || [];
		this.fromLists.set(feature, before);
		const known = new Set(before.filter(spell => spell.level === 0).flatMap(classesOf));
		const options = spellsOfFilter(this.rules, `level=${levels}`).filter(o => {
			const spell = spells.get(o.value);
			return !before.includes(spell) && (spell.level === 0 || classesOf(spell).some(c => known.has(c)));
		});
		const [key] = this.decisions.choose({
			id: `${idPrefix}:spells:known:_:0`, type: "pick", kind: "spell", count: 1, ...this.#spellLabel(1, origin, options), origin, options,
		});
		if (!key) return;
		const spell = spells.get(key);
		before.push(spell);
		const classes = classesOf(spell);
		const ability = this.#abilityOfLists(classes, `${idPrefix}:spells:ability`, origin, spell.name);
		const grant = {key: entKey(spell.name, spell.source), name: spell.name, source: spell.source, ability, origin, minLevel: "_"};
		if (spell.level === 0) {
			this.list.push({...grant, kind: "known", slots: false});
			return;
		}
		// One free use for each long rest. A character of a class with this spell also casts it with spell slots.
		const slots = this.rules.levels.some(l => classes.includes(String(l.class).split("|")[0]));
		this.list.push({...grant, kind: "innate", uses: {per: "long", count: 1}, slots});
	}

	#abilityOfLists (classes, id, origin, spellName) {
		const all = ["int", "wis", "cha"];
		const known = all.filter(a => classes.some(c => LIST_ABILITY.get(c) === a));
		if (known.length === 1) return known[0];
		return this.#chooseAbility(id, origin, known.length ? known : all, {withSpell: true, spells: [spellName]});
	}

	/**
	 * The spells that only the texts of the features give. It comes after all fields of the data. The data of a
	 * species, a feat or an option with Decisions for its spells has all of them, so its text gives none.
	 */
	addFromTexts (features) {
		for (const one of features) {
			const feature = one.withoutOptions ? {...one, entries: ownEntries(one)} : one;
			if (feature.state || (!feature.origin?.classKey && this.complete.has(originKey(feature.origin)))) continue;
			const {type, name, classKey} = feature.origin || {};
			const at = {feature, origin: {type, name, ...(classKey ? {classKey} : {})}, classKey};
			const level = classKey ? this.classes.of(classKey)?.level || 0 : this.rules.totalLevel;
			const listed = classKey && !this.classes.of(classKey)?.subclass?.additionalSpells ? spellTableInText(feature.entries) : [];
			for (const spell of [...spellsInText(feature.entries), ...listed]) if (spell.minLevel <= level) this.#addFromText(spell, at);
			this.#addPicks(at);
			if (preparesSpellsOfMark(feature.entries)) this.#prepareSpellsOfMark(at.origin);
		}
	}

	/** The data can have the spell already, or it has it "at will" although the feature has a limit. */
	#addFromText ({ref, kind, isAtWill, isOpen, isOnce, cost, block}, {feature, origin, classKey}) {
		const {ent, key, name, source} = findSpell(this.rules, ref);
		if (!ent) return;
		const isSameOrigin = from => (classKey ? from?.classKey === classKey : from?.type === origin.type && from.name === origin.name);
		const before = this.list.filter(g => g.key === key && g.kind !== "expanded" && isSameOrigin(g.origin));
		if (kind !== "free") {
			if (!before.length) this.list.push(this.#grantOfText({key, name, source, kind}, {feature, origin, classKey}));
			return;
		}
		const once = isOnce ? {per: "long", count: 1} : null;
		const uses = isAtWill ? {will: true} : once || (cost ? {per: "resource", resourceName: displayName(cost.name), count: cost.count}
			: {per: "feature", feature: feature.name, ...(block ? {part: block} : {}), ...(isOpen ? {isOpen} : {})});
		const limited = before.filter(g => g.uses);
		if (limited.some(g => !g.uses.will || isAtWill)) return;
		if (limited.length) for (const grant of limited) Object.assign(grant, {uses: uses.per === "feature" ? {...uses, isOpen: true} : uses, useList: null});
		else {
			const castLevel = raisedLevel(ent, castLevels(feature.entries).get(lc(name)));
			this.list.push({...this.#grantOfText({key, name, source, kind: "innate"}, {feature, origin, classKey}), uses, ...(castLevel ? {castLevel} : {})});
		}
	}

	/** The spells of a dragonmark up to the level of the slot for them: half the character level, and at most 5. */
	#prepareSpellsOfMark (origin) {
		const {idx, totalLevel} = this.rules;
		const marks = new Set([...idx.feats.values()].filter(({category}) => category === "D").map(({name}) => name));
		const highest = Math.min(5, Math.ceil(totalLevel / 2));
		const ofMark = this.list.filter(g => g.kind === "expanded" && g.origin?.type === "feat" && marks.has(g.origin.name));
		for (const {key, name, source, ability, minLevel} of ofMark) {
			if (!(idx.spells.get(key)?.level <= highest) || this.list.some(g => g.key === key && g.kind === "prepared")) continue;
			this.list.push({key, name, source, ability, minLevel, kind: "prepared", useList: null, slots: false, origin});
		}
	}

	#grantOfText (spell, {feature, origin, classKey}) {
		const sameOrigin = this.list.find(g => g.ability && g.origin?.type === origin.type && g.origin.name === origin.name);
		const ability = spellAbilityInText(feature.entries) || (classKey ? this.classes.spellAbility(origin) : sameOrigin?.ability) || null;
		return {...spell, useList: null, slots: false, ability, origin, minLevel: "_", alwaysPreparedClass: classKey};
	}

	/** "Choose two level 3 spells in your spellbook as your signature spells." */
	#addPicks ({feature, origin, classKey}) {
		this.#addTaggedPick({feature, origin, classKey});
		this.#addListPicks({feature, origin, classKey});
		this.#addTraitPick({feature, origin, classKey});
		const picks = classKey && spellPicksInText(feature.entries);
		if (!picks) return;
		const {cls, subclass} = this.classes.of(classKey);
		const ofData = JSON.stringify([cls?.additionalSpells, subclass?.additionalSpells]);
		const names = [cls.name, ...(cls.reskinOf || []).map(ref => String(ref).split("|")[0])];
		const filterOf = level => `level=${level}|class=${names.join(";")}${picks.isAction ? "|casting time=action" : ""}`;
		const isOpen = picks.levels.filter(level => !ofData.includes(`"choose":"level=${level}`) && hasSpellOfFilter(this.rules, filterOf(level)));
		if (!isOpen.length) return;
		const choices = [...new Set(isOpen)].map(level => ({choose: filterOf(level), count: isOpen.filter(one => one === level).length}));
		const uses = picks.per === "will" ? {will: choices} : {[picks.per]: {"1e": choices}};
		const block = {[picks.isPrepared ? "prepared" : "innate"]: {_: uses}};
		this.add([block], `txt:${slug(classKey)}:${slug(feature.name)}`, {...origin, feature: feature.name}, {classKey, feature: feature.name});
	}

	/** A class or a subclass has picks for spells of this level in a field of its data, such as Mystic Arcanum. */
	#hasPicksOfLevel (classKey, level) {
		const {cls, subclass} = classKey ? this.classes.of(classKey) : {};
		const fixed = [cls, subclass].flatMap(ent => Object.values(ent?.spellsKnownProgressionFixedByLevel || {}));
		if (fixed.some(countBySpellLevel => countBySpellLevel?.[level])) return true;
		return JSON.stringify([cls?.additionalSpells, subclass?.additionalSpells]).includes(`"choose":"level=${level}`);
	}

	/** "You learn one cantrip of your choice from the Artificer, Cleric, or Wizard spell list." A pick of the data counts first. */
	#addListPicks ({feature, origin, classKey}) {
		// The spellcasting of a class or a subclass has its picks from the table.
		if (/^(?:spellcasting|pact magic)\b/i.test(feature.name)) return;
		const own = classKey ? this.classes.of(classKey) : {};
		const slotLevel = classKey ? slotLevelOf(own) : Math.ceil(this.rules.totalLevel / 2);
		const picks = spellListPicks(feature.entries, {own: own.cls?.name, slotLevel})
			// text-grants.js has the cantrip "from any spell list" of an option.
			.filter(({filter}) => (classKey || filter.includes("class=")) && hasSpellOfFilter(this.rules, filter));
		picks.forEach(({count, filter, isPrepared}, i) => {
			const [, level] = /^level=(\d)/.exec(filter);
			if (this.#hasPicksOfLevel(classKey, level)) return;
			const id = `txt:${slug(classKey || origin.type)}:${slug(feature.name)}:list${i || ""}`;
			this.add([{[isPrepared ? "prepared" : "known"]: {_: [{choose: filter, count}]}}], id, origin, {classKey, entries: feature.entries});
		});
	}

	/** "Choose a cantrip from the following list", "You learn a cantrip of your choice from that school." */
	#addTraitPick ({feature, origin, classKey}) {
		const block = traitSpellBlock(feature.entries);
		if (!block) return;
		const ability = spellAbilityInText(feature.entries);
		this.add([{...block, ...(ability ? {ability} : {})}], `txt:${slug(classKey || origin.type)}:${slug(feature.name)}:trait`, origin, {classKey});
	}

	/** A pick that only the text has. */
	#addTaggedPick ({feature, origin, classKey}) {
		const {filter, isPrepared} = taggedSpellPick(feature.entries) || {};
		if (!filter || !hasSpellOfFilter(this.rules, filter)) return;
		const [, level] = /\blevel=(\d+)/.exec(filter) || [];
		if (level && this.#hasPicksOfLevel(classKey, level)) return;
		const uses = {daily: {"1e": [{choose: filter}]}};
		const block = {[isPrepared ? "prepared" : "innate"]: {_: uses}};
		const id = `txt:${slug(classKey || origin.type)}:${slug(feature.name)}:pick`;
		this.add([block], id, {...origin, feature: feature.name}, {...(classKey ? {classKey} : {}), feature: feature.name});
	}

	/** Spells that the character has by the rules, but that the data does not have. Returns the rows of all of them. */
	addMissing (spells) {
		spells.forEach(spell => this.#noteMissing(spell));
		return [...this.missing.values()];
	}

	#noteMissing ({key, name, source, origin, usage}) {
		const from = {type: origin?.type || "", name: origin?.name || ""};
		const id = `${key}|${from.name}`;
		const row = this.missing.get(id);
		if (row) {
			if (!row.usage.some(u => JSON.stringify(u) === JSON.stringify(usage))) row.usage.push(usage);
			return;
		}
		const book = this.rules.idx.sourceById.get(lc(source));
		const blocked = Boolean(book?.blocked);
		const sourceId = book?.id || source;
		this.missing.set(id, {key, name, source: sourceId, blocked, from, usage: [usage]});
		this.notes.add(blocked ? "warn.blockedSpell" : "warn.unknownSpell", {spell: name, source: sourceId, from: from.name});
	}

	/** The spells come before the scores, so a number of uses that comes from a modifier waits for them. */
	setUses ({pb, mod}) {
		for (const grant of this.list) {
			const by = grant.uses?.by;
			if (!by) continue;
			const count = by === "pb" ? pb : mod[by];
			grant.uses = {...grant.uses, count: Math.max(1, count || 0)};
		}
	}
}

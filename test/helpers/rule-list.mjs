// The list of all rules texts for scripts/rule-list.mjs: class features, traits, feats and options as in rule-coverage.mjs,
// and also spells, items, magic variants, backgrounds and the features of sidekicks. A unit is what can be counted alone.
// Its two fingerprints tell whether the stored lines are still right.
import {createHash} from "node:crypto";
import {BASE, LEVEL, MORE, errorLine, groupsOf, lineOf, measureGroup, rulesetOf} from "./rule-coverage.mjs";
import {textOf} from "./feature-texts.mjs";
import {READERS, SPELL_READERS} from "./text-readers.mjs";
import {plain} from "./plain.mjs";
import {newCharacter} from "../../shared/character.js";
import {spellValues as rowValues} from "../../shared/engine/actions.js";
import {getAnyItem, getClassFeature, getSubclassFeature} from "../../shared/engine/data-index.js";
import {basesFor} from "../../shared/engine/loot-generator.js";
import {createTextCheck} from "../../shared/engine/only-text.js";
import {promisesIn} from "../../shared/engine/promises.js";
import {spellEffect} from "../../shared/engine/spell-effects.js";
import {entKey, lc, stripTags} from "../../shared/util.js";

const hashOf = value => createHash("sha1").update(JSON.stringify(plain(value)) ?? "").digest("hex").slice(0, 16);
/** The fields of an entry that have its text. */
const TEXT_FIELDS = ["name", "entry", "entries", "items", "colLabels", "rows"];
function linesIn (entry) {
	if (typeof entry === "string") return [stripTags(entry)];
	if (Array.isArray(entry)) return entry.flatMap(linesIn);
	return entry && typeof entry === "object" ? TEXT_FIELDS.flatMap(field => linesIn(entry[field])) : [];
}
/** The text of an entry to read, without the tags of the data. */
const readable = entries => linesIn(entries).join("\n");
const withText = ({entries}) => ({text: readable(entries)});

// ---------- Class features, traits, feats and options ----------

const PROPS = {species: "species", feat: "feat", option: "optionalfeature", background: "background", item: "item", variant: "item"};

/** All features that an entry names, in its list or inside of a text: [entry]. A class can also have the ones of another class. */
function namedIn (ent, idx, seen = new Set()) {
	const found = [];
	const visit = value => {
		if (!value || typeof value !== "object") return;
		for (const [key, inner] of Object.entries(value)) {
			const isUid = typeof inner === "string" && inner.includes("|");
			const feature = !isUid ? null : key === "subclassFeature" || value === ent.subclassFeatures ? getSubclassFeature(idx, inner)
				: key === "classFeature" || value === ent.classFeatures ? getClassFeature(idx, inner) : null;
			if (feature && !seen.has(feature)) found.push(feature);
			if (feature) seen.add(feature);
			visit(inner);
		}
	};
	visit(ent);
	return [...found, ...found.flatMap(feature => namedIn(feature, idx, seen))];
}

/** The entries of the data that an owner has: itself, and the features that it names. */
const entriesOf = ({ent}, idx) => [ent, ...namedIn(ent, idx)];

/** The texts of these entries for the readers. A species has one text for each trait. */
function textsOf ({kind, ent}, entries, idx) {
	if (kind === "species") return (ent.entries || []).filter(trait => trait?.name && Array.isArray(trait.entries)).map(trait => textOf(trait.name, trait, "species"));
	return entries.filter(one => Array.isArray(one.entries)).map(one => {
		const cls = one.className ? idx.classes.get(lc(`${one.className}|${one.classSource || "PHB"}`)) : null;
		return textOf(one.name, one, one.className ? "class" : PROPS[kind], cls);
	});
}

function featureUnits ({idx, groups}, set) {
	return [...groups].map(([group, owners]) => {
		const entries = owners.map(owner => entriesOf(owner, idx));
		return {
			id: group, data: entries, measure: () => measureGroup(idx, set, owners, withText),
			texts: owners.flatMap((owner, i) => textsOf(owner, entries[i], idx)),
		};
	});
}

// ---------- Items and backgrounds: the character has one of them ----------

const CASTERS = ["bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "warlock", "wizard"];
/** The class that casts spells with a thing: the one that its text or its attunement names first, or the wizard. */
function casterFor (ent) {
	const words = lc(JSON.stringify([ent.reqAttune, ent.inherits?.reqAttune, ent.entries, ent.inherits?.entries]));
	const at = name => words.search(new RegExp(`\\b${name}\\b`));
	return CASTERS.filter(name => at(name) >= 0).sort((a, b) => at(a) - at(b))[0] || "wizard";
}

/** A character of level 20 with one thing of the data: half a fighter, for weapons and armor, and half a caster. */
function owner20 (ruleset, ent, more) {
	const book = ruleset === "2024" ? "xphb" : "phb";
	const levels = Array.from({length: LEVEL}, (_, i) => ({class: `${i < LEVEL / 2 ? "fighter" : casterFor(ent)}|${book}`, hp: null}));
	return {...newCharacter({ruleset}), abilities: {method: "manual", base: BASE}, levels, ...more};
}

const sourceOf = ent => ent.inherits?.source || ent.source;

/** One entry of the data that counts as one text. `inHand` is what the character gets with it, and null when nothing fits. */
function entryUnit ({idx, set, kind, key, ent, origin, inHand}) {
	const source = sourceOf(ent);
	const ruleset = rulesetOf({edition: ent.edition, source}, idx);
	const feature = {name: ent.name, source, entries: ent.entries ?? ent.inherits?.entries, origin: {type: origin}};
	const owner = {group: `${kind} ${key}`, kind, ruleset, source: feature.source};
	const measure = () => {
		try {
			const more = inHand(ruleset);
			const values = more && createTextCheck(owner20(ruleset, ent, more), idx, MORE).valuesOf(feature);
			return [{...lineOf(owner, set, feature, values), ...withText(feature)}];
		} catch (e) {
			return [errorLine(owner, set, e)];
		}
	};
	return {id: owner.group, data: ent, texts: [textOf(ent.name, feature, PROPS[kind])], measure};
}

const inUse = item => ({inventory: [{id: "own", qty: 1, equipped: true, attuned: true, ...item}]});
const hasText = ent => Boolean((ent.entries ?? ent.inherits?.entries)?.length);

function itemUnits ({idx, isOwn}, set) {
	const items = [...idx.items].filter(([, ent]) => isOwn(ent.source) && hasText(ent))
		.map(([key, ent]) => entryUnit({idx, set, kind: "item", key, ent, origin: "item", inHand: () => inUse({ref: key})}));
	const variants = [...idx.magicvariants].filter(([, ent]) => isOwn(sourceOf(ent)) && hasText(ent)).map(([key, ent]) => {
		const inHand = ruleset => {
			const [base] = basesFor(idx, ent, ruleset);
			return base ? inUse({base: entKey(base.name, base.source), variant: key}) : null;
		};
		return entryUnit({idx, set, kind: "variant", key, ent, origin: "magicvariant", inHand});
	});
	return [...items, ...variants];
}

const backgroundUnits = ({idx, isOwn}, set) => [...idx.backgrounds].filter(([, ent]) => isOwn(ent.source) && hasText(ent))
	.map(([key, ent]) => entryUnit({idx, set, kind: "background", key, ent, origin: "background", inHand: () => ({background: {key}})}));

// ---------- Spells ----------

const HEALS = /\b(?:regains?|restores?)\b[^.]*\bhit points?\b/i;
const GROWS = /\b(?:damage|healing|hit points)\b[^.]*\bincreases?\b|\bincreases?\b[^.]*\b(?:damage|healing)\b/i;
const ROW = {attack: 5, dc: 13, ability: "int"};
const HIGH = {level: 9, characterLevel: 17};

/** The dice of a spell at its lowest level and at the highest one. */
const diceOf = (spell, castLevel, characterLevel) => rowValues(spell, {...ROW, castLevel}, {characterLevel, mod: {int: 3}});

/** What a spell names and what its row on the sheet or its ready-made effect has, in the form of `valuesOf`. */
function spellCheck (idx, key, spell) {
	const [low, high] = [diceOf(spell, spell.level, 1), diceOf(spell, HIGH.level, HIGH.characterLevel)];
	const [text, higher] = [readable(spell.entries), readable(spell.entriesHigherLevel)];
	const hasDice = kind => low.rolls.some(roll => roll.kind === kind);
	const effects = [...new Set(promisesIn(spell.entries).map(({kind}) => kind))];
	const named = {
		toHit: [spell.spellAttack?.length, low.attack != null],
		savingThrow: [spell.savingThrow?.length, low.save],
		spellDamage: [spell.damageInflict?.length && /\{@(?:damage|dice)/.test(JSON.stringify(spell.entries)), hasDice("damage")],
		healing: [HEALS.test(text) && /\d/.test(HEALS.exec(text)[0]), hasDice("heal")],
		higherLevel: [GROWS.test(higher) || spell.scalingLevelDice, JSON.stringify(low.rolls) !== JSON.stringify(high.rolls)],
		...Object.fromEntries(effects.map(kind => [kind, [true, spellEffect(key, idx)]])),
	};
	const promised = Object.keys(named).filter(kind => named[kind][0]).sort();
	return {promised, missing: promised.filter(kind => !named[kind][1]), behindDecision: []};
}

function spellUnits ({idx, isOwn}, set) {
	return [...idx.spells].filter(([, {source}]) => isOwn(source)).map(([key, spell]) => {
		const owner = {group: `spell ${key}`, kind: "spell", ruleset: rulesetOf(spell, idx), source: spell.source};
		const measure = () => {
			try {
				return [{...lineOf(owner, set, spell, spellCheck(idx, key, spell)), text: readable([spell.entries, spell.entriesHigherLevel])}];
			} catch (e) {
				return [errorLine(owner, set, e)];
			}
		};
		return {id: owner.group, data: spell, texts: [], spells: [spell], measure};
	});
}

// ---------- Sidekicks ----------

/** The list names these features, but nothing compares them yet: a sidekick is an NPC and not a character. */
function sidekickUnits ({idx, isOwn}, set) {
	return [...idx.classes].filter(([, cls]) => cls.isSidekick && isOwn(cls.source)).map(([key, cls]) => {
		const owner = {group: `sidekick ${key}`, kind: "sidekick", ruleset: rulesetOf(cls, idx), source: cls.source};
		const features = entriesOf({ent: cls}, idx);
		const measure = () => features.slice(1).filter(({entries}) => entries).map(one => ({...lineOf(owner, set, one, null), ...withText(one)}));
		return {id: owner.group, data: features, texts: [], measure};
	});
}

// ---------- All of a set ----------

/** All units of a set of books: [{id, data, texts, spells?, measure}]. `measure()` gives the lines of the list. */
export function unitsOf (bundle, set) {
	const given = groupsOf(bundle, set);
	const {idx} = given;
	const findItem = (name, source) => getAnyItem(idx, entKey(name, source));
	const units = [featureUnits, spellUnits, itemUnits, backgroundUnits, sidekickUnits].flatMap(make => make(given, set));
	return units.map(unit => ({...unit, findItem}));
}

/** The fingerprint of what the data has for a unit. */
export const dataPrint = ({data}) => hashOf(data);

/** The fingerprint of what each reader gives for the texts of a unit. `readers` are the functions of `loadReaders`. */
export function readerPrint ({texts, spells = [], findItem}, readers) {
	const read = (all, one) => Object.values(all).map(reader => plain(reader(readers, one, findItem)));
	try {
		return hashOf([texts.map(one => read(READERS, one)), spells.map(one => read(SPELL_READERS, one))]);
	} catch (e) {
		return `error ${e.message}`;
	}
}

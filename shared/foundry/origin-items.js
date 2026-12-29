// The items of an export for what a character is: the species, the background, the classes and the features.

import {FOUNDRY_LIMITS} from "./format.js";
import {entity, slug} from "./item-documents.js";
import {classPicture, featurePicture} from "./pictures.js";
import {placeCounters} from "./uses.js";
import {entKey} from "../util.js";

const lc = s => String(s ?? "").toLowerCase();

// The keys of this table come from the data. `__proto__: null` keeps "constructor" and the like out.
const CASTER_PROGRESSION = Object.freeze({__proto__: null, "full": "full", "1/2": "half", "1/3": "third", "artificer": "artificer", "pact": "pact"});

/** `walk` is the walking speed of the sheet, or null. Returns the item, or null. */
export function addSpecies (documents, {char, sheet, idx}, walk) {
	const species = char.species?.key ? idx.races.get(lc(char.species.key)) : null;
	if (!species || !sheet.species) return null;
	// The subrace or the version that the player chose has a text and a name of its own.
	const chosenKey = entKey(sheet.species.name, sheet.species.source);
	const chosen = idx.subraces.get(chosenKey) || idx.races.get(chosenKey) || species;
	return documents.add({
		type: "race",
		name: species.name,
		img: featurePicture({name: species.name}, "race"),
		system: {
			identifier: slug(species.name),
			description: documents.description(chosen.entries, "race", chosen),
			source: documents.sourceOf(species),
			type: {value: "humanoid", subtype: ""},
			movement: {walk: walk ?? 30, units: "ft"},
		},
		flags: {key: entKey(species.name, species.source), ...entity("race", chosen)},
	});
}

/** Returns the item, or null. */
export function addBackground (documents, {char, sheet, idx}) {
	const background = char.background?.key ? idx.backgrounds.get(lc(char.background.key)) : null;
	if (!background || !sheet.background) return null;
	return documents.add({
		type: "background",
		name: sheet.background.name,
		img: featurePicture({name: background.name}, "background"),
		system: {
			identifier: slug(sheet.background.name),
			description: documents.description(background.entries, "background", background),
			source: documents.sourceOf(background),
		},
		flags: {key: entKey(background.name, background.source), ...(background._custom ? {} : entity("background", background))},
	});
}

function spellcastingOf (ent, ability) {
	const progression = CASTER_PROGRESSION[ent?.casterProgression] || "none";
	return {progression, ability: (ent?.casterProgression && ability) || "", preparation: {formula: ""}};
}

/** The item of a class. Two classes can have the same hit die: `spent` is the part of the used dice that this one shows. */
function addClass (documents, c, cls, {spent, ability}) {
	return documents.add({
		type: "class",
		name: c.name,
		img: classPicture(cls),
		system: {
			identifier: slug(c.name),
			levels: c.level,
			description: {value: documents.pageLine("class", cls), chat: ""},
			source: documents.sourceOf(cls),
			hd: {denomination: `d${c.hitDie}`, spent, additional: ""},
			spellcasting: spellcastingOf(cls, ability),
			primaryAbility: {value: [], all: true},
		},
		flags: {key: c.key, ...entity("class", cls)},
	});
}

function addSubclass (documents, c, cls, {ability, idx, features}) {
	const subclass = idx.subclasses.get(lc(c.subclass.key));
	const told = features.filter(f => f.subclass && f.classKey === c.key).map(({name, entries}) => ({name, entries}));
	const ids = ({shortName, className, classSource}) => ({shortName, className, classSource});
	documents.add({
		type: "subclass",
		name: c.subclass.name,
		img: classPicture(subclass?.casterProgression ? subclass : cls),
		system: {
			identifier: slug(subclass?.shortName || c.subclass.name),
			classIdentifier: slug(c.name),
			description: documents.description(told),
			source: documents.sourceOf(subclass),
			spellcasting: spellcastingOf(subclass, ability),
		},
		flags: {key: c.subclass.key, classKey: c.key, ...(subclass ? entity("subclass", subclass, ids(subclass)) : {})},
	});
}

/** The classes, each with its subclass behind it. Returns the items of the classes. */
export function addClasses (documents, {char, sheet, idx, features}) {
	const spentDice = {...(char.state?.hitDiceUsed || {})};
	const classItems = [];
	for (const c of sheet.classes) {
		const cls = idx.classes.get(c.key);
		if (!cls) continue;
		const die = `d${c.hitDie}`;
		const left = Number(spentDice[die]) || 0;
		const spent = Math.max(0, Math.min(c.level, left));
		spentDice[die] = left - spent;
		const block = sheet.spellcasting.classes.find(b => b.classKey === c.key);
		const ability = block?.ability || cls.spellcastingAbility;
		classItems.push(addClass(documents, c, cls, {spent, ability}));
		if (c.subclass) addSubclass(documents, c, cls, {ability, idx, features});
	}
	return classItems;
}

/** The subtype of the "feat" item of a feature. */
function subtypeOf (feature) {
	const type = feature.origin?.type;
	if (type === "feat") return "feat";
	if (type === "species") return "race";
	if (type === "background") return "background";
	return feature.subclass ? "subclass" : "class";
}

/** What a feature is in the data: {prop, ent}. Empty when it has no entry of its own. */
function originalOf (feature, idx) {
	if (feature.ref) return {prop: feature.ref.prop, ent: feature};
	const key = entKey(feature.name, feature.source);
	if (idx.feats.has(key)) return {prop: "feat", ent: idx.feats.get(key)};
	if (idx.optionalfeatures.has(key)) return {prop: "optionalfeature", ent: idx.optionalfeatures.get(key)};
	return {};
}

/** The tag of 5etools for the kinds that have a page. */
const PAGE_TAGS = new Map([["feat", "feat"], ["optionalfeature", "optfeature"]]);

/** Features and feats. A class feature is a "feat" item of subtype class, species, background or subclass. */
export function addFeatures (documents, {sheet, idx, features}) {
	const seen = new Set();
	const add = f => {
		const subtype = subtypeOf(f);
		const isOfClass = subtype === "class" || subtype === "subclass";
		// Two classes can have a feature with the same name, each with its own text and its own uses.
		const ofClass = isOfClass && f.classKey ? f.classKey : null;
		const signature = [subtype, lc(f.name), lc(f.source), ...(ofClass ? [ofClass] : [])].join("|");
		if (seen.has(signature) || seen.size >= FOUNDRY_LIMITS.features) return;
		seen.add(signature);
		const className = f.classKey ? idx.classes.get(f.classKey)?.name : null;
		const {prop, ent} = originalOf(f, idx);
		const tag = PAGE_TAGS.get(prop);
		documents.add({
			type: "feat",
			name: f.name,
			img: featurePicture(f, subtype),
			system: {
				identifier: slug(f.name),
				description: {value: `${documents.fullText(f.entries, FOUNDRY_LIMITS.featureChars)}${tag ? documents.pageLine(tag, ent) : ""}`, chat: ""},
				source: documents.sourceOf(ent || f),
				type: {value: subtype, subtype: ""},
				requirements: isOfClass ? [className, f.origin?.level].filter(v => v != null && v !== "").join(" ") : "",
			},
			flags: {
				kind: subtype,
				source: f.source,
				...(ofClass ? {classKey: ofClass} : {}),
				...(prop ? {entity: {prop, ...f.ref, name: ent.name, source: ent.source}} : {}),
			},
			seed: `feat|${signature}`,
		});
	};
	for (const f of features) if (!f.hiddenInList) add(f);
	return {
		/**
		 * A feature that only the text of another one names has an item when it has a counter. Call this after the other
		 * items are there, so a counter goes to such a feature only when no other item fits.
		 */
		addNamedOnes () {
			const named = features.filter(f => f.hiddenInList)
				.map(f => ({type: "feat", name: f.name, system: {type: {value: subtypeOf(f)}}, feature: f}));
			for (const [, {feature}] of placeCounters(sheet.resources, [...documents.items, ...named])) if (feature) add(feature);
		},
	};
}

// Which values of a feature stand only in its text. The module calculates the character with and without the feature: a
// value that the text promises, and that changes nothing on the sheet, is only text. The sheet tells it to the player,
// and test/realdata/only-text.test.js counts it for all features of the data.
import {evaluate} from "./evaluate.js";
import {formValues} from "./form-values.js";
import {unarmoredMovement} from "./class-table.js";
import {classFeatureId, subclassFeatureId} from "./data-index.js";
import {isMagicWeapon} from "./items.js";
import {PROMISES, promisesIn} from "./promises.js";
import {isBookOf} from "./rules-version.js";
import {entKey, lc, stripTags} from "../util.js";

// ---------- The parts of the sheet that show a value ----------

/**
 * The notes with a number or a speed for such a target. A note that does not know when it counts is no value: most of them
 * are lasting values that no reader knows.
 */
const notesFor = (sheet, target) => (sheet.rollNotes || []).filter(({kind, targets, isOpen}) => (
	["bonus", "penalty", "add", "gets", "doubled"].includes(kind) && !isOpen && targets.some(one => one.split(".")[0] === target)
));

const FACETS = {
	ac: s => [s.ac.candidates.map(c => c.value), notesFor(s, "ac")],
	hp: s => [s.hp.max, notesFor(s, "hp")],
	speed: s => [s.speed, notesFor(s, "speed")],
	initiative: s => [s.initiative, s.rollMods.filter(({targets}) => targets?.includes("initiative")), notesFor(s, "initiative")],
	saves: s => [Object.values(s.saves).map(save => [save.prof, save.total]), s.deathSave.total, notesFor(s, "save")],
	skills: s => [Object.values(s.skills).map(skill => [skill.prof, skill.total]), notesFor(s, "skill"), notesFor(s, "check"), s.tools],
	proficiencies: s => [s.proficiencies, notesFor(s, "proficiency"), (s.rollNotes || []).filter(({kind}) => kind === "twice")],
	resist: s => [s.resist, notesFor(s, "resist")],
	immune: s => [s.immune, s.conditionImmune, notesFor(s, "immune")],
	senses: s => [s.senses, notesFor(s, "sense")],
	attacks: s => [
		s.attacks.map(a => [a.name, a.toHit, a.damage, a.versatile, a.thrownDamage, a.duelingApplies, a.reach, a.range, a.extra, a.offhand, a.when]),
		notesFor(s, "attack"), notesFor(s, "reach"),
	],
	spellcasting: s => s.spellcasting.classes.map(c => [c.dc, c.attack]),
	classDice: s => [
		s.classDice, s.hitDamage, notesFor(s, "damage"), (s.states || []).flatMap(({changes}) => changes.filter(({target}) => target === "damage")),
	],
	critical: s => [s.criticalFrom, notesFor(s, "critical")],
	rolls: s => [(s.states || []).flatMap(({changes}) => changes), s.rollMods.filter(({source}) => source === "effect"), s.rollNotes],
};
/** The data has these values in fields of the species, not in the trait. */
const FIELDS_OF_SPECIES = ["speed", "resist", "immune", "senses", "skills", "proficiencies"];
const PICKED_IN_SPECIES = ["resist", "skills", "proficiencies"];
/** The name of the part with the Decisions and the Modes. */
const OPEN = "open";

/** The parts that the switches of the states change: each one has its values also while it is off. */
const OF_STATES = {
	ac: ["ac", "acAtLeast", "armorClass", "cover"], speed: ["speed", "speedTimes", "speedAtMost", "onlySpeed", "climb", "swim", "fly", "burrow"],
	initiative: ["initiative"], saves: ["save", "saves"],
	skills: ["skills", "skill", "check"], rolls: ["note"], resist: ["resist"], immune: ["immune", "conditionImmune"], senses: ["sense"],
	attacks: ["reach", "strengthDamage", "damage", "attackBoost"], critical: ["criticalFrom"],
};
const inStates = (sheet, name) => (sheet.states || []).flatMap(({gives}) => gives.filter(({kind}) => OF_STATES[name]?.includes(kind.split(".")[0])));

const picksOf = sheet => [...(sheet.modes || []), ...(sheet.states || []).filter(one => one.options.length)];

function facetsOf ({sheet, choices, pools}, read) {
	const facets = Object.entries(read).map(([name, valuesOf]) => [name, JSON.stringify([valuesOf(sheet), inStates(sheet, name)])]);
	// A Decision, a Mode or a state with options gives the value once the player has picked it.
	const open = JSON.stringify([choices.map(c => c.id), pools.map(p => [p.id, p.limit]), picksOf(sheet).map(pick => pick.id)]);
	return {...Object.fromEntries(facets), [OPEN]: open};
}

const changesOf = (before, after) => Object.keys(before).filter(name => before[name] !== after[name]);

// ---------- The character with other equipment ----------

const ofType = type => item => String(item.type || "").split("|")[0] === type;
const isThrown = item => ofType("M")(item) && (item.property || []).some(p => String(p?.uid ?? p).split("|")[0] === "T");
const [heavy, medium, shield, melee, ranged] = ["HA", "MA", "S", "M", "R"].map(ofType);
const attunable = item => Boolean(item.reqAttune) && !item.type;
const magicMelee = item => melee(item) && isMagicWeapon(item);
/** A modifier of 0 would hide a value that depends on it. */
const PROBE_SCORES = {str: 16, dex: 16, con: 16, int: 16, wis: 16, cha: 16};
/** With the same modifier for all, nobody sees which ability an attack uses. */
const WEAK_BODY = {...PROBE_SCORES, str: 12, dex: 12};
const PROBES = [
	{kinds: [heavy, shield, melee, ranged, attunable], base: PROBE_SCORES},
	{kinds: [medium, melee, isThrown, ranged], base: PROBE_SCORES},
	{kinds: [magicMelee, ranged], base: WEAK_BODY},
];

/** A Wild Shape form without values of its own, for what counts only in a form. */
const PLAIN_FORM = {name: "Form", size: "M", ac: 10, speed: {walk: 30}, abil: [10, 10, 10, 10, 10, 10]};

/** Some values count only in armor, without it, or with a weapon. So each probe has other equipment. */
function probesOf (char, idx) {
	const isRightBook = item => isBookOf(idx, item.source, char.ruleset);
	const items = [...idx.baseitems.values(), ...idx.items.values()];
	const pick = fits => items.find(item => fits(item) && isRightBook(item)) || items.find(fits);
	const gear = kinds => kinds.map(pick).filter(Boolean)
		.map((item, i) => ({id: `probe${i}`, ref: entKey(item.name, item.source), qty: 1, equipped: true, attuned: true}));
	return [char, ...PROBES.map(({kinds, base}) => ({...char, abilities: {method: "manual", base}, inventory: gear(kinds)}))];
}

// ---------- The data without one feature ----------

/** What places an entry. Everything else gives something, also the name, because the app knows some features by it. */
const PLACE = [
	"source", "level", "className", "classSource", "subclassShortName", "subclassSource",
	"featureType", "category", "edition", "_baseKey", "size", "creatureTypes",
];
const only = (ent, fields) => Object.fromEntries(fields.filter(key => ent[key] !== undefined).map(key => [key, ent[key]]));
const emptied = ent => ({...only(ent, PLACE), name: "Empty", entries: []});

/** What makes an item the plain one: a weapon or an armor with its own numbers. The name stays, because an attack has it too. */
const PLAIN_ITEM = [
	"name", "source", "type", "edition", "weapon", "weaponCategory", "property", "dmg1", "dmg2", "dmgType", "range", "armor", "ac",
	"strength", "stealth", "weight", "value", "reqAttune", "age", "ammoType", "baseItem", "requires", "excludes",
];
/** A magic variant also has the words that it adds to the name. */
const PLAIN_VARIANT = ["namePrefix", "nameSuffix", "nameRemove", "source"];
const plainItem = ent => ({...only(ent, PLAIN_ITEM), entries: [], ...(ent.inherits ? {inherits: only(ent.inherits, PLAIN_VARIANT)} : {})});

const idOf = {
	classFeature: feature => classFeatureId({...feature.ref, name: feature.name, source: feature.source}),
	subclassFeature: feature => subclassFeatureId({...feature.ref, name: feature.name, source: feature.source}),
};
const MAPS = {
	classFeature: "classFeatures", subclassFeature: "subclassFeatures", feat: "feats", optionalfeature: "optionalfeatures",
	background: "backgrounds", item: "items", magicvariant: "magicvariants",
};
const WITHOUT = {item: plainItem, magicvariant: plainItem};

/** `idx` with other entries in one of its maps. `changes` are pairs of a key and an entry. */
const withEntries = (idx, map, changes) => ({...idx, [map]: new Map([...idx[map], ...changes])});

/** `idx` with another entry of a species. A version of a species also stands in the list of its species. */
function withSpecies (idx, {map, key, ent: old}, ent) {
	const less = withEntries(idx, map, [[key, ent]]);
	if (!old._versionOf) return less;
	const base = entKey(old._versionOf.name, old._versionOf.source);
	const versions = (idx.versionsByBase.get(base) || []).map(version => (version === old ? ent : version));
	return {...less, versionsByBase: new Map(idx.versionsByBase).set(base, versions)};
}

/** The species without its values. A version keeps its name, because the player picks it by the name. */
const emptiedSpecies = ent => ({...emptied(ent), ...(ent._versionOf ? {name: ent.name, _versionOf: ent._versionOf, _isOfSubrace: ent._isOfSubrace} : {})});

/** The entry of the species or the subspecies that has a trait: {map, key, ent}, or null. */
function ownerOfTrait (feature, idx) {
	const has = ent => ent?.entries?.some(entry => entry?.entries === feature.entries);
	const named = entKey(feature.ref?.raceName, feature.ref?.raceSource);
	// The versions of a species share the text of its traits, so the name of the feature comes first.
	for (const map of ["subraces", "races"]) if (has(idx[map].get(named))) return {map, key: named, ent: idx[map].get(named)};
	for (const map of ["subraces", "races"]) {
		for (const [key, ent] of idx[map]) if (has(ent)) return {map, key, ent};
	}
	return null;
}

/** A class can give a feature again at a later level with the same text, such as one more use. All of them give its values. */
function sameAtOtherLevels (feature, kind, idx) {
	if (!idOf[kind]) return [];
	const text = JSON.stringify(feature.entries);
	return Array.from({length: 20}, (_, i) => idOf[kind]({...feature, ref: {...feature.ref, level: i + 1}}))
		.map(key => [key, idx[MAPS[kind]].get(key)])
		.filter(([, ent]) => ent && JSON.stringify(ent.entries) === text);
}

/** The data without the feature: [{idx, facets?}]. `facets` limits what counts. An empty list: the feature has no entry of its own. */
function withoutFeature (feature, idx) {
	if (feature.traitOption) return [];
	if (feature.speciesTrait) {
		const owner = ownerOfTrait(feature, idx);
		if (!owner) return [];
		const {ent} = owner;
		const entries = ent.entries.map(entry => (entry?.entries === feature.entries ? {...entry, name: "Empty", entries: []} : entry));
		return [
			{idx: withSpecies(idx, owner, {...ent, entries})},
			{idx: withSpecies(idx, owner, {...emptiedSpecies(ent), entries}), facets: FIELDS_OF_SPECIES},
		];
	}
	const kind = feature.ref?.prop || feature.origin?.type;
	const map = MAPS[kind];
	const key = idOf[kind]?.(feature) ?? entKey(feature.name, feature.source);
	const ent = map && idx[map].get(key);
	if (!ent || ![ent.entries, ent.inherits?.entries].includes(feature.entries)) return [];
	const all = [[key, ent], ...sameAtOtherLevels(feature, kind, idx)];
	return [{idx: withEntries(idx, map, all.map(([id, one]) => [id, (WITHOUT[kind] || emptied)(one)]))}];
}

// ---------- Values that also come from elsewhere ----------

const named = (sentence, expr) => [...sentence.toLowerCase().matchAll(expr)].map(m => m[0]);
const DAMAGE_WORD = /\b(?:acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)\b/g;
const CONDITION_WORD = /\b(?:charmed|frightened|poisoned|diseased?|paralyzed|petrified|stunned|blinded|deafened|prone|restrained|grappled)\b/g;
const SENSE_WORD = /\b(?:darkvision|blindsight|tremorsense|truesight)\b/g;
const hasEach = (list, words) => words.length > 0 && words.every(word => list.some(value => lc(value).startsWith(word)));

/** Two features can give the same value. Without one of them, the sheet still has it. */
const ALSO_FROM_OTHERS = {
	resist: (sheet, sentence) => hasEach(sheet.resist, named(sentence, DAMAGE_WORD)),
	immune: (sheet, sentence) => hasEach([...sheet.immune, ...sheet.conditionImmune], [...named(sentence, DAMAGE_WORD), ...named(sentence, CONDITION_WORD)]),
	sense: (sheet, sentence) => named(sentence, SENSE_WORD).some(sense => sheet.senses[sense] >= Number(/\d+/.exec(sentence)?.[0] || 1)),
	proficiency: (sheet, sentence) => {
		const known = [...Object.values(sheet.proficiencies).flat(), ...Object.keys(sheet.skills).filter(skill => sheet.skills[skill].prof)];
		return known.some(name => name && lc(sentence).includes(lc(name)));
	},
	/** "Add the Superiority Die to the attack's damage roll": the sheet has the die once, for all features that use it. */
	damage: ({classDice, textOwner}, sentence, {name}) => {
		const words = lc(sentence);
		const isUsed = die => [`${die} die`, `${die} dice`, `${die} inspiration`].some(text => words.includes(text));
		return classDice.some(die => lc(die.name) === lc(name)) || textOwner.dice.some(die => isUsed(die.name));
	},
	/** A later feature can give a longer reach in the same state. */
	reach: ({states = []}, sentence) => {
		const feet = Number(/(\d+) feet/.exec(sentence)?.[1]);
		return states.some(({gives}) => gives.some(({kind, value}) => kind === "reach" && value >= feet));
	},
	critical: (sheet, sentence) => sheet.criticalFrom <= Number(/roll of (\d+)/i.exec(sentence)?.[1]),
};

const lettersOf = text => lc(stripTags(text)).replace(/[^a-z0-9]+/g, " ").trim();
const isSameText = (a, b) => lettersOf(a) === lettersOf(b);

/** The table of the class has the value, and the feature only explains it. */
const isInClassTable = ({name, classKey}, idx) => lc(name) === "unarmored movement" && unarmoredMovement(idx.classes.get(classKey), 20) > 0;

// ---------- The comparison ----------

/**
 * Finds what stands only in a text, for one character. It calculates the character again, so call it for one feature at
 * a time. `more` has kinds in the form of PROMISES that count too, the facets that show their values, and in `alsoFrom`
 * for a kind a function (sheet, sentence, feature) that tells whether the sheet has the value from elsewhere.
 */
export function createTextCheck (char, idx, more = {}) {
	const kinds = {...PROMISES, ...more.kinds};
	const facetsRead = {...FACETS, ...more.facets};
	const alsoFrom = {...ALSO_FROM_OTHERS, ...more.alsoFrom};
	const probes = probesOf(char, idx);
	const results = [];
	/** The last probe is the character in a form. Only a feature that speaks of forms needs it. */
	const inForm = probes.push({...char, abilities: {method: "manual", base: PROBE_SCORES}}) - 1;
	const evaluateProbe = (i, data) => evaluate(probes[i], data, i === inForm ? {form: PLAIN_FORM} : {});
	const resultOf = i => (results[i] ??= evaluateProbe(i, idx));
	// Some features count only with one option of a Mode, such as the model of an armor.
	const withMode = (id, value) => ({...char, state: {...char.state, modes: {[id]: value}}});
	const ofModes = (resultOf(0).sheet.modes || []).flatMap(({id, options}) => options.map(({value}) => withMode(id, value)));
	const order = [...Array(inForm).keys(), ...ofModes.map(probe => probes.push(probe) - 1), inForm];

	/** The names of the facets that the feature changes, of one probe. */
	const changesWithout = (variants, i) => variants.flatMap(({idx: less, facets}) => {
		const changes = changesOf(facetsOf(resultOf(i), facetsRead), facetsOf(evaluateProbe(i, less), facetsRead));
		if (!facets) return changes;
		return [...changes.filter(name => facets.includes(name)), ...(changes.includes(OPEN) ? PICKED_IN_SPECIES : [])];
	});

	/** {missing, opens}: the kinds that no probe shows, and whether the feature opens a Decision. `untilOpen` stops at the first one. */
	function compare (feature, promises, variants, {untilOpen}) {
		const isForCompanions = ({sentence}) => resultOf(0).sheet.companionNotes?.some(({entries}) => entries.some(line => isSameText(line, sentence)));
		// In 2024, a weapon attack is no unarmed strike, so a critical hit of it needs the second probe with its weapons.
		const sheetsFor = ({kind}) => (kind === "critical" ? [0, 1] : [0]).map(i => resultOf(i).sheet);
		const isAlsoThere = promise => sheetsFor(promise).some(sheet => alsoFrom[promise.kind]?.(sheet, promise.sentence, feature)) || isForCompanions(promise);
		let missing = [...new Set(promises.filter(p => !isAlsoThere(p)).map(p => p.kind))];
		let opens = false;
		for (const i of formValues(feature) ? order : order.slice(0, -1)) {
			if (!missing.length || (opens && untilOpen)) break;
			const changes = new Set(changesWithout(variants, i));
			opens ||= changes.has(OPEN);
			missing = missing.filter(kind => !kinds[kind].facets.some(name => changes.has(name)));
		}
		return {missing, opens};
	}

	return {
		/** The kinds of values that change on the sheet when the character answers a Decision: from `before` to `after`, both characters. */
		kindsBetween (before, after) {
			const changes = new Set(changesOf(...[before, after].map(one => facetsOf(evaluate(one, idx), facetsRead))));
			return Object.keys(kinds).filter(kind => kinds[kind].facets.some(name => changes.has(name)));
		},

		/** The kinds that the feature names and that the sheet does not have from it. A Decision can give each value, so it counts as all. */
		kindsOf (feature) {
			const promises = promisesIn(feature.entries, kinds);
			if (!promises.length || isInClassTable(feature, idx)) return [];
			const variants = withoutFeature(feature, idx);
			if (!variants.length) return [];
			const {missing, opens} = compare(feature, promises, variants, {untilOpen: true});
			return opens ? [] : missing;
		},

		/**
		 * All kinds that the feature names, for a count: {promised, missing, behindDecision}. `behindDecision` are the kinds
		 * that no part of the sheet shows while the feature opens a Decision, which can give them. Null: the data has no
		 * entry of its own for the feature, so nothing can be compared.
		 */
		valuesOf (feature) {
			const promises = promisesIn(feature.entries, kinds);
			const promised = [...new Set(promises.map(p => p.kind))].sort();
			if (!promised.length || isInClassTable(feature, idx)) return {promised, missing: [], behindDecision: []};
			const variants = withoutFeature(feature, idx);
			if (!variants.length) return null;
			const {missing, opens} = compare(feature, promises, variants, {untilOpen: false});
			return {promised, missing: opens ? [] : missing, behindDecision: opens ? missing : []};
		},

		/**
		 * What the feature lets the player pick, for the same count: [{char, choices, pools, picks}], one for each equipment.
		 * `picks` are Modes and states with options.
		 */
		openedBy (feature) {
			const variants = withoutFeature(feature, idx);
			return [...Array(inForm).keys()].map(i => {
				const [all, less] = [resultOf(i), variants.map(({idx: data}) => evaluateProbe(i, data))];
				const isOwn = listOf => one => less.some(result => !listOf(result).some(({id, limit}) => id === one.id && limit === one.limit));
				const ofKind = kind => all[kind].filter(isOwn(result => result[kind]));
				const picks = picksOf(all.sheet).filter(isOwn(({sheet}) => picksOf(sheet)));
				return {char: probes[i], choices: ofKind("choices"), pools: ofKind("pools"), picks};
			});
		},
	};
}

/** The feature that the sheet lists for `features[index]`. A part of a feature stands only in the text of the one before it. */
export function shownFeatureOf (features, index) {
	for (let i = index; i >= 0; i--) if (!features[i].hiddenInList) return features[i];
	return features[index];
}

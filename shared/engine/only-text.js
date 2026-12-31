// Which values of a feature stand only in its text. The module calculates the character with and without the feature: a
// value that the text promises, and that changes nothing on the sheet, is only text. The sheet tells it to the player,
// and test/realdata/only-text.test.js counts it for all features of the data.
import {evaluate} from "./evaluate.js";
import {unarmoredMovement} from "./class-table.js";
import {classFeatureId, subclassFeatureId} from "./data-index.js";
import {isMagicWeapon} from "./items.js";
import {PROMISES, promisesIn} from "./promises.js";
import {entKey, lc} from "../util.js";

// ---------- The parts of the sheet that show a value ----------

const FACETS = {
	ac: s => s.ac.candidates.map(c => c.value),
	hp: s => s.hp.max,
	speed: s => s.speed,
	initiative: s => s.initiative,
	saves: s => Object.values(s.saves).map(save => [save.prof, save.total]),
	skills: s => Object.values(s.skills).map(skill => [skill.prof, skill.total]),
	proficiencies: s => s.proficiencies,
	resist: s => s.resist,
	immune: s => [s.immune, s.conditionImmune],
	senses: s => s.senses,
	attacks: s => s.attacks.map(a => [a.name, a.toHit, a.damage, a.versatile, a.thrownDamage, a.duelingApplies, a.reach, a.range, a.extra, a.offhand, a.when]),
	spellcasting: s => s.spellcasting.classes.map(c => [c.dc, c.attack]),
	classDice: s => s.classDice,
	critical: s => s.criticalFrom,
	rolls: s => [(s.states || []).flatMap(({changes}) => changes), s.rollMods.filter(({source}) => source === "effect"), s.rollNotes],
};
/** The data has these values in fields of the species, not in the trait. */
const FIELDS_OF_SPECIES = ["speed", "resist", "immune", "senses", "skills", "proficiencies"];
const PICKED_IN_SPECIES = ["resist", "skills", "proficiencies"];
/** The name of the part with the Decisions and the Modes. */
const OPEN = "open";

/** The parts that the switches of the states change: each one has its values also while it is off. */
const OF_STATES = {
	ac: ["ac", "acAtLeast", "armorClass", "cover"], speed: ["speed", "speedTimes", "speedAtMost", "climb", "swim", "fly", "burrow"],
	initiative: ["initiative"], saves: ["save", "saves"],
	skills: ["skills"], resist: ["resist"], immune: ["immune", "conditionImmune"], senses: ["sense"],
	attacks: ["reach", "strengthDamage", "damage", "attackBoost"], critical: ["criticalFrom"],
};
const inStates = (sheet, name) => (sheet.states || []).flatMap(({gives}) => gives.filter(({kind}) => OF_STATES[name]?.includes(kind)));

function facetsOf ({sheet, choices, pools}) {
	const facets = Object.entries(FACETS).map(([name, read]) => [name, JSON.stringify([read(sheet), inStates(sheet, name)])]);
	// A Decision, a Mode or a state with options gives the value once the player has picked it.
	const picks = [...(sheet.modes || []), ...(sheet.states || []).filter(one => one.options.length)];
	const open = JSON.stringify([choices.map(c => c.id), pools.map(p => [p.id, p.limit]), picks.map(pick => pick.id)]);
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

/** Some values count only in armor, without it, or with a weapon. So each probe has other equipment. */
function probesOf (char, idx) {
	const edition = char.ruleset === "2024" ? "2024" : "2014";
	const isRightBook = item => (idx.sourceById.get(lc(item.source))?.edition === "2024" ? "2024" : "2014") === edition;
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
const emptied = ent => ({...Object.fromEntries(PLACE.filter(key => ent[key] !== undefined).map(key => [key, ent[key]])), name: "Empty", entries: []});

const idOf = {
	classFeature: feature => classFeatureId({...feature.ref, name: feature.name, source: feature.source}),
	subclassFeature: feature => subclassFeatureId({...feature.ref, name: feature.name, source: feature.source}),
};
const MAPS = {classFeature: "classFeatures", subclassFeature: "subclassFeatures", feat: "feats", option: "optionalfeatures"};

/** `idx` with another entry in one of its maps. */
const withEntry = (idx, map, key, ent) => ({...idx, [map]: new Map(idx[map]).set(key, ent)});

/** The entry of the species or the subspecies that has a trait: {map, key, ent}, or null. */
function ownerOfTrait (feature, idx) {
	for (const map of ["subraces", "races"]) {
		for (const [key, ent] of idx[map]) if (ent.entries?.some(entry => entry?.entries === feature.entries)) return {map, key, ent};
	}
	return null;
}

/** The data without the feature: [{idx, facets?}]. `facets` limits what counts. An empty list: the feature has no entry of its own. */
function withoutFeature (feature, idx) {
	if (feature.traitOption) return [];
	if (feature.speciesTrait) {
		const owner = ownerOfTrait(feature, idx);
		if (!owner) return [];
		const {map, key, ent} = owner;
		const entries = ent.entries.map(entry => (entry?.entries === feature.entries ? {...entry, name: "Empty", entries: []} : entry));
		return [
			{idx: withEntry(idx, map, key, {...ent, entries})},
			{idx: withEntry(idx, map, key, {...emptied(ent), entries}), facets: FIELDS_OF_SPECIES},
		];
	}
	const kind = feature.ref?.prop || feature.origin?.type;
	const map = MAPS[kind];
	const key = idOf[kind]?.(feature) ?? entKey(feature.name, feature.source);
	const ent = map && idx[map].get(key);
	return ent?.entries === feature.entries ? [{idx: withEntry(idx, map, key, emptied(ent))}] : [];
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
	critical: (sheet, sentence) => sheet.criticalFrom <= Number(/roll of (\d+)/i.exec(sentence)?.[1]),
};

/** The table of the class has the value, and the feature only explains it. */
const isInClassTable = ({name, classKey}, idx) => lc(name) === "unarmored movement" && unarmoredMovement(idx.classes.get(classKey), 20) > 0;

// ---------- The comparison ----------

/**
 * Finds what stands only in a text, for one character. `kindsOf(feature)` gives the kinds of PROMISES that the feature
 * names and that the sheet does not have from it. It calculates the character again, so call it for one feature at a time.
 */
export function createTextCheck (char, idx) {
	const probes = probesOf(char, idx);
	const results = [];
	const resultOf = i => (results[i] ??= evaluate(probes[i], idx));

	/** The names of the facets that the feature changes, of one probe. */
	const changesWithout = (variants, i) => variants.flatMap(({idx: less, facets}) => {
		const changes = changesOf(facetsOf(resultOf(i)), facetsOf(evaluate(probes[i], less)));
		if (!facets) return changes;
		return [...changes.filter(name => facets.includes(name)), ...(changes.includes(OPEN) ? PICKED_IN_SPECIES : [])];
	});

	return {
		kindsOf (feature) {
			const promises = promisesIn(feature.entries);
			if (!promises.length || isInClassTable(feature, idx)) return [];
			const variants = withoutFeature(feature, idx);
			if (!variants.length) return [];
			const isAlsoThere = ({kind, sentence}) => ALSO_FROM_OTHERS[kind]?.(resultOf(0).sheet, sentence);
			let missing = [...new Set(promises.filter(p => !isAlsoThere(p)).map(p => p.kind))];
			for (let i = 0; i < probes.length && missing.length; i++) {
				const changes = new Set(changesWithout(variants, i));
				if (changes.has(OPEN)) return [];
				missing = missing.filter(kind => !PROMISES[kind].facets.some(name => changes.has(name)));
			}
			return missing;
		},
	};
}

/** The feature that the sheet lists for `features[index]`. A part of a feature stands only in the text of the one before it. */
export function shownFeatureOf (features, index) {
	for (let i = index; i >= 0; i--) if (!features[i].hiddenInList) return features[i];
	return features[index];
}

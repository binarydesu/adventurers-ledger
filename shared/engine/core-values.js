// The values of the 5etools data that a sheet cannot do without. If 5etools gives such a field another name or another
// form, the engine reads nothing there, and a wizard would have no spell slots without a word. So the data build asks
// here which of these values are gone, and the app shows it to everybody.
//
// A check looks at all official entries of one kind and one rules version. It fails when much fewer of them have the
// value than usual. `share` is about half of the usual share or less, so new books do not matter.
// test/realdata/core-values.test.js compares the shares with real data.

const isObj = v => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const number = v => typeof v === "number" && Number.isFinite(v);
const list = v => (Array.isArray(v) ? v : []);

/** Whether there is something in a value of any kind. */
function some (v) {
	if (Array.isArray(v)) return v.length > 0;
	return isObj(v) ? Object.keys(v).length > 0 : v != null && v !== false && v !== "";
}

/** Whether one of the grants names something, as in [{history: true}] or [{choose: {from: ["history"], count: 1}}]. */
function grants (v) {
	const names = ([kind, x]) => (kind === "choose" ? some(x?.from) || some(x?.weighted?.from) : some(x));
	return list(v).some(g => typeof g === "string" || (isObj(g) && Object.entries(g).some(names)));
}

/**
 * Whether a list "choose any two" says how many. Every class gives two or more, and the data check writes 1 for a missing
 * number.
 */
const counted = v => list(v).some(g => g?.choose?.count > 1 || g?.any > 1);
/** The spells of an entry: [{prepared: {3: [...]}}]. */
const givesSpells = (...groups) => e => list(e.additionalSpells).some(g => isObj(g) && groups.some(k => some(g[k])));
/** Spells with a number of uses: {innate: {_: {daily: {1: [...]}}}}. */
function dailySpells (e) {
	const hasDaily = levels => isObj(levels) && Object.values(levels).some(x => some(x?.daily));
	return list(e.additionalSpells).some(g => hasDaily(g?.innate) || hasDaily(g?.known));
}
const byLevel = v => Array.isArray(v) && v.some(n => number(n) && n > 0);
const tables = e => [...list(e.classTableGroups), ...list(e.subclassTableGroups)];
const isWeapon = e => some(e.weaponCategory) || some(e.dmg1) || some(e.dmgType);

/** A value of only a few entries. One of them is enough. */
const ANY = 1e-6;
const BOTH = ["2024", "2014"];
/** [name of the text, kind, share, whether an entry has the value, rules versions, which entries count] */
const CHECKS = [
	["hitDice", "class", 0.5, e => number(e.hd?.faces)],
	["saves", "class", 0.5, e => list(e.proficiency).some(s => typeof s === "string")],
	["classSkills", "class", 0.5, e => grants(e.startingProficiencies?.skills) && counted(e.startingProficiencies.skills)],
	["classWeapons", "class", 0.4, e => some(e.startingProficiencies?.weapons)],
	["classArmor", "class", 0.3, e => some(e.startingProficiencies?.armor)],
	["classFeatures", "class", 0.5, e => some(e.classFeatures)],
	["slots", "class", 0.2, e => tables(e).some(g => some(g?.rowsSpellProgression))],
	["spellAbility", "class", 0.2, e => typeof e.spellcastingAbility === "string"],
	["casters", "class", 0.2, e => typeof e.casterProgression === "string"],
	["cantrips", "class", 0.2, e => byLevel(e.cantripProgression)],
	["spellNumbers", "class", 0.2, e => byLevel(e.preparedSpellsProgression), ["2024"]],
	["spellNumbers", "class", 0.08, e => byLevel(e.spellsKnownProgression), ["2014"]],
	["spellNumbers", "class", 0.08, e => typeof e.preparedSpells === "string", ["2014"]],
	["spellChange", "class", 0.1, e => typeof e.preparedSpellsChange === "string", ["2024"]],
	["spellNumbers", "class", ANY, e => byLevel(e.spellsKnownProgressionFixed)],
	["masteries", "class", 0.08, e => some(e.itemMasteriesProgression), ["2024"]],
	["options", "class", 0.08, e => list(e.optionalfeatureProgression).some(p => some(p?.progression) && some(p?.featureType))],
	["subclassFeatures", "subclass", 0.5, e => some(e.subclassFeatures)],
	["subclassSpells", "subclass", 0.1, givesSpells("prepared")],
	["subclassSpells", "subclass", 0.01, givesSpells("known")],
	["size", "race", 0.5, e => some(e.size)],
	["speed", "race", 0.5, e => number(e.speed) || (isObj(e.speed) && some(e.speed))],
	["darkvision", "race", 0.1, e => number(e.darkvision)],
	["resistances", "race", 0.1, e => some(e.resist)],
	["speciesSpells", "race", 0.05, givesSpells("known")],
	["speciesSpells", "race", 0.05, givesSpells("innate")],
	["dailySpells", "race", 0.05, dailySpells],
	["speciesAbility", "race", 0.2, e => grants(e.ability), ["2014"]],
	["languages", "race", 0.2, e => grants(e.languageProficiencies), ["2014"]],
	["backgroundSkills", "background", 0.5, e => grants(e.skillProficiencies)],
	["backgroundTools", "background", 0.2, e => grants(e.toolProficiencies)],
	["backgroundAbility", "background", 0.5, e => grants(e.ability), ["2024"]],
	["backgroundFeat", "background", 0.5, e => some(e.feats), ["2024"]],
	["equipment", "background", 0.4, e => some(e.startingEquipment)],
	["featCategory", "feat", 0.4, e => typeof e.category === "string", ["2024"]],
	["featAbility", "feat", 0.1, e => grants(e.ability)],
	["featAmount", "feat", ANY, e => list(e.ability).some(g => number(g?.choose?.amount))],
	["featSpells", "feat", 0.02, givesSpells("known")],
	["featSpells", "feat", 0.02, givesSpells("innate", "prepared")],
	["dailySpells", "feat", 0.02, dailySpells],
	["options", "optionalfeature", 0.5, e => some(e.featureType)],
	["spellLevel", "spell", 0.5, e => number(Number(e.level)) && e.level != null],
	["spellSchool", "spell", 0.5, e => typeof e.school === "string"],
	["spellTime", "spell", 0.5, e => list(e.time).some(t => number(t?.number) && typeof t?.unit === "string")],
	["spellRange", "spell", 0.5, e => typeof e.range?.type === "string"],
	["spellComponents", "spell", 0.5, e => some(e.components)],
	["spellDuration", "spell", 0.5, e => list(e.duration).some(d => typeof d?.type === "string")],
	["spellClasses", "spell", 0.4, e => some(e._classes)],
	["rituals", "spell", 0.02, e => e.meta?.ritual === true],
	["weaponDamage", "baseitem", 0.5, e => some(e.dmg1) && some(e.dmgType), BOTH, isWeapon],
	["weaponKind", "baseitem", 0.5, e => some(e.weaponCategory), BOTH, isWeapon],
	["weaponProperties", "baseitem", 0.3, e => some(e.property), BOTH, isWeapon],
	["weaponRange", "baseitem", 0.15, e => typeof e.range === "string", BOTH, isWeapon],
	["weaponDamage", "baseitem", 0.05, e => some(e.dmg2), BOTH, isWeapon],
	["weaponAmmo", "baseitem", 0.05, e => some(e.ammoType), BOTH, isWeapon],
	["weaponMastery", "baseitem", 0.3, e => some(e.mastery), ["2024"], isWeapon],
	["armorClass", "baseitem", 0.05, e => number(e.ac)],
	["weight", "baseitem", 0.3, e => number(e.weight)],
	["price", "baseitem", 0.3, e => number(e.value)],
	["packs", "item", ANY, e => some(e.packContents)],
	["containers", "item", 0.002, e => some(e.containerCapacity)],
	["actionTime", "action", 0.3, e => some(e.time)],
].map(([what, kind, share, has, rules = BOTH, counts = null]) => ({what, kind, share, has, rules, counts}));

/** The names of all checks. Each has a text "data.missing.<name>". */
export const CORE_VALUES = [...new Set([...CHECKS.map(c => c.what), "edition", "action"])];

const YEAR = {__proto__: null, one: "2024", classic: "2014"};
const lc = s => String(s ?? "").toLowerCase();
/** A copy with fewer classes is a part of the data, for example for tests. It says nothing about the format. */
const MIN_CLASSES = 8;
const MIN_ENTRIES = 8;

/**
 * Each check with what it found: [{what, kind, rules, n, share, found}]. `lists` has the official entries. `sources`
 * is the source list of the data build: spells, feats and items have no rules version, so that of their book counts.
 */
export function measureCoreValues (lists, sources = []) {
	const years = new Map(sources.map(s => [lc(s.id), s.edition]));
	const yearOf = e => YEAR[e.edition] || years.get(lc(e.source)) || null;
	const of = kind => list(lists[kind]).filter(isObj);
	const shareOf = (entries, has) => entries.filter(e => has(e)).length / entries.length;
	const classes = of("class");
	if (classes.length < MIN_CLASSES) return [];
	const withEdition = shareOf(classes, e => e.edition === "one" || e.edition === "classic");
	const out = [{what: "edition", kind: "class", rules: null, n: classes.length, share: 0.5, found: withEdition}];
	for (const {what, kind, share, has, rules, counts} of CHECKS) {
		const all = of(kind).filter(e => !counts || counts(e));
		for (const year of rules) {
			const group = all.filter(e => yearOf(e) === year);
			if (group.length >= MIN_ENTRIES) out.push({what, kind, rules: year, n: group.length, share, found: shareOf(group, has)});
		}
	}
	return out;
}

/**
 * The values that the engine cannot find in the data any more: [{what, rules: ["2024"]}]. `lists` has the entries of
 * 5etools and of homebrew. Only those of 5etools count.
 */
export function missingCoreValues (lists, sources) {
	const official = Object.fromEntries(Object.entries(lists).map(([kind, l]) => [kind, list(l).filter(e => !e?._brew)]));
	const missing = new Map();
	for (const {what, rules, share, found} of measureCoreValues(official, sources)) {
		if (found >= share) continue;
		if (!missing.has(what)) missing.set(what, {what, rules: []});
		// Two checks can have the same name, such as the damage with one hand and with two.
		if (rules && !missing.get(what).rules.includes(rules)) missing.get(what).rules.push(rules);
	}
	if (official.class?.length >= MIN_CLASSES && !official.action?.length) missing.set("action", {what: "action", rules: []});
	return [...missing.values()];
}

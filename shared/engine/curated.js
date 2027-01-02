// Curated rules: mechanics that 5etools only describes in prose.
// Matching is by feature name (case-insensitive) plus optional class / ruleset / origin constraints.
// Anything not covered here can still be handled on the sheet with custom modifiers.
// A table with a name from the data as its key has `__proto__: null`, so it does not find "constructor" and the like.
import {DAMAGE_TYPES, SKILLS, displayName, slug} from "../util.js";

/**
 * What well-known spells change for the character that they affect, by the key of the spell. `changes` are dice, numbers and
 * roll modes. `values` are resistances, speeds, proficiencies, notes for rolls and more in the form of text-states.js.
 * `options` are what the player picks: [{value, label, changes?, values?, boost?, harmful?, afterLongRest?}]. `choice`: the
 * player picks the target, for example one skill. `onWeapon`: the player picks one weapon, "melee", "ranged" or "any", and
 * `boost` is what it gets, see attack-boosts.js. `long`: the effect lasts longer than a short rest. `harmful`: the caster
 * does not want it, or this option of it, on itself. `afterLongRest`: a long rest changes the option to this one instead of ending it.
 * The data has no field for this. A spell that is not here can have an effect too, when spell-values.js finds it in the
 * text. A spell that only gives a condition needs no row, because the sheet has the conditions.
 */
const die = (dice, ...targets) => targets.map(target => ({target, dice}));
const plus = (value, ...targets) => targets.map(target => ({target, value}));
const up = (...targets) => targets.map(target => ({target, mode: "advantage"}));
const both = (name, row) => ({[`${name}|phb`]: row, [`${name}|xphb`]: row});
const PHYSICAL = ["bludgeoning", "piercing", "slashing"];
const ELEMENTS = ["acid", "cold", "fire", "lightning", "thunder"];
const typeOption = (type, label = displayName(type)) => ({value: type, label, values: {resist: [type]}});
const down = (...targets) => targets.map(target => ({target, mode: "disadvantage"}));
const ABILITIES = [["str", "Strength"], ["dex", "Dexterity"], ["con", "Constitution"], ["int", "Intelligence"], ["wis", "Wisdom"], ["cha", "Charisma"]];
const CASTING_ABILITIES = ABILITIES.slice(3);
const D20_ROLLS = ["attack", "spellAttack", "check", "save"];
const worseWith = (...rolls) => ABILITIES.map(([value, label]) => ({
	value, label, harmful: true, changes: down(...rolls.map(roll => `${roll}.${value}`)),
}));
const checksWith = (ability, label) => ({value: ability, label, changes: up(`check.${ability}`)});
const note = (kind, targets, condition = null, value = null) => ({targets, kind, condition, ...(value ? {value} : {})});
const HALF_COVER = {rules: [{cover: "half"}]};
const HALF_SPEED = {rules: [{speedTimes: 0.5}]};
/** One damage roll more for each hit with such an attack. */
const onHit = (kind, dice, type) => ({attackBoost: {on: {kind}, dice, type}});
/** The levels of a slot as options: [["level-3", "Level 3", 0], ...]. The last number counts the levels above the first one. */
const slots = (from, to) => Array.from({length: to - from + 1}, (_, i) => [`level-${from + i}`, `Level ${from + i}`, i]);
const anySkill = field => Object.keys(SKILLS).map(skill => ({value: slug(skill), label: displayName(skill), values: {[field]: [skill]}}));

const ENLARGE = {options: [
	{value: "enlarge", label: "Enlarge", changes: [...up("check.str", "save.str"), ...die("1d4", "damage")]},
	{value: "reduce", label: "Reduce", changes: [
		...down("check.str", "save.str"), ...die("-1d4", "damage"),
	]},
]};
/** The hit points for each level of the slot. */
const AID = {long: true, options: slots(2, 9).map(([value, label, more]) => ({value, label, changes: plus(5 * (more + 1), "hp")}))};
/** More damage only to some targets: to the "marked" one, or to one that is "near". The attack names this. */
const moreAt = (note, dice) => die(dice, "damage").map(change => ({...change, note}));
const HEX = {options: [{value: "hits", label: "You hit the cursed target", changes: moreAt("marked", "1d6")}, ...worseWith("check")]};
const HUNTERS_MARK = {
	changes: moreAt("marked", "1d6"),
	values: {notes: [note("advantage", ["skill.perception", "skill.survival"], "to find the marked creature")]},
};
/** A bonus to the attack and the damage rolls with one weapon. */
const better = (value, label, bonus) => ({value, label, boost: {attack: () => bonus, damage: () => bonus}});
const magicWeapon = labels => ({onWeapon: "any", options: labels.map((label, i) => better(`plus-${i + 1}`, `+${i + 1} (${label})`, i + 1))});
const ELEMENTAL_WEAPON = {onWeapon: "any", options: [["3", "level 3 or 4"], ["5", "level 5 or 6"], ["7", "level 7 or higher"]].flatMap(([level, slot], i) => (
	ELEMENTS.map(type => ({value: `${type}-${level}`, label: `${displayName(type)}, ${slot}`, boost: {attack: () => i + 1, dice: `${i + 1}d4`, type}}))
))};
/** The weapon uses the ability for spells and a better die. `dice` are [level of the character, die], the highest level first. */
const shillelagh = dice => ({onWeapon: "melee", options: CASTING_ABILITIES.map(([ability, label]) => (
	{value: ability, label, boost: {ability, die: ({totalLevel}) => dice.find(([level]) => totalLevel >= level)[1]}}
))});
const PHANTOM_PAIN = {
	harmful: true,
	changes: down("attack", "spellAttack", "check", ...["str", "dex", "int", "wis", "cha"].map(ability => `save.${ability}`)),
	values: {rules: [{speedAtMost: 10}]},
};
/** An effect that lasts for days: a long rest does not end it. */
const forDays = options => options.map(option => ({...option, afterLongRest: option.value}));
/** A weapon that carries the blood of a creature: each kind gives one thing to the attacks with it. */
const BLOOD_WEAPON = {onWeapon: "any", long: true, options: forDays([
	...[["aberration", "1d6", "psychic"], ["celestial", "1d6", "radiant"], ["fey", "1d4", "force"], ["fiend", "1d6", "necrotic"]].map(([value, dice, type]) => (
		{value, label: displayName(value), boost: {dice, type}}
	)),
	{value: "dragon", label: "Dragon", values: {
		notes: [note("advantage", ["save"], "to avoid or end being frightened"), note("gets", ["attack"], null, "a critical hit on 19 or 20 with the weapon")],
	}},
])};
/** What the creature type of the dead creature gives. All of them have the same defenses. */
const STOLEN_LIFE = {
	long: true,
	values: {resist: PHYSICAL, conditionImmune: ["poisoned"]},
	options: forDays([
		{value: "celestial", label: "Celestial", values: {resist: ["radiant", "necrotic"], speeds: [{mode: "fly", feet: 60}]}},
		{value: "elemental", label: "Elemental", values: {resist: ELEMENTS}},
		{value: "fey", label: "Fey"},
		{value: "fiend", label: "Fiend", values: {resist: ["cold", "fire"], speeds: [{mode: "fly", feet: 60}]}},
		{value: "undead", label: "Undead", values: {immune: ["necrotic"], conditionImmune: ["charmed", "frightened"]}},
	]),
};
const AT_BOUND = {values: {notes: [note("advantage", ["attack", "spellAttack"], "against the creature that the chain binds")]}};
const TOOL_MAGIC = {values: {notes: [note("add", ["check"], "when you use the chosen tool", "1d6")]}};
/** The penalty after a return from the dead. Each long rest makes it smaller. */
const WEAK_FROM_DEATH = {harmful: true, long: true, options: [4, 3, 2, 1].map(loss => ({
	value: `minus-${loss}`, label: `-${loss}`, changes: plus(0 - loss, ...D20_ROLLS), ...(loss > 1 ? {afterLongRest: `minus-${loss - 1}`} : {}),
}))};
const hallow = types => ({long: true, options: [
	{value: "courage", label: "Courage", values: {conditionImmune: ["frightened"]}},
	...types.map(type => typeOption(type, `Resistance to ${type}`)),
	...types.map(type => ({value: `vulnerable-${type}`, label: `Vulnerability to ${type}`, harmful: true, values: {vulnerable: [type]}})),
]});
const PLANES = [
	["lower", "Lower Planes", {immune: ["fire", "poison"], conditionImmune: ["poisoned"]}],
	["upper", "Upper Planes", {immune: ["radiant", "necrotic"], conditionImmune: ["charmed"]}],
];
const OTHERWORLDLY_GUISE = {
	changes: plus(2, "ac"),
	values: {speeds: [{mode: "fly", feet: 40}]},
	options: PLANES.flatMap(([plane, name, immunities]) => CASTING_ABILITIES.map(([ability, label]) => (
		{value: `${plane}-${ability}`, label: `${name}, ${label}`, values: {...immunities, rules: [{attackBoost: {on: {}, ability}}]}}
	))),
};
const sick = (value, label, changes, values) => ({value, label, changes, harmful: true, ...(values ? {values} : {})});
const DISEASES = {long: true, options: forDays([
	sick("blinding-sickness", "Blinding Sickness", down("check.wis", "save.wis")),
	sick("filth-fever", "Filth Fever", down("check.str", "save.str", "attack.str")),
	sick("flesh-rot", "Flesh Rot", down("check.cha"), {vulnerable: ["all damage"]}),
	sick("mindfire", "Mindfire", down("check.int", "save.int")),
	sick("seizure", "Seizure", down("check.dex", "save.dex", "attack.dex")),
	sick("slimy-doom", "Slimy Doom", down("check.con", "save.con")),
])};
const FROM_OUTSIDERS = "against being charmed, frightened or possessed by the creatures that the spell names";
const GLIBNESS = {values: {notes: [note("lowest", ["check.cha"], null, 15)]}};

export const SPELL_EFFECTS = {
	...both("bane", {changes: die("-1d4", "attack", "spellAttack", "save"), harmful: true}),
	...both("bless", {changes: die("1d4", "attack", "spellAttack", "save")}),
	...both("crusader's mantle", {changes: die("1d4", "damage")}),
	...both("divine favor", {changes: die("1d4", "damage")}),
	...both("foresight", {changes: up(...D20_ROLLS), long: true}),
	"gift of alacrity|egw": {changes: die("1d8", "initiative"), long: true},
	"guidance|phb": {changes: die("1d4", "check")},
	"guidance|xphb": {changes: die("1d4", "skill"), choice: "skill"},
	...both("holy aura", {changes: up("save")}),
	...both("longstrider", {changes: plus(10, "speed")}),
	...both("pass without trace", {changes: plus(10, "skill.stealth")}),
	"resistance|phb": {changes: die("1d4", "save")},
	...both("shield", {changes: plus(5, "ac")}),
	...both("shield of faith", {changes: plus(2, "ac")}),
	"absorb elements|xge": {options: ELEMENTS.map(type => typeOption(type))},
	"absorb elements|foequickstone": {options: ELEMENTS.map(type => typeOption(type))},
	...both("aid", AID),
	"alustriel's mooncloak|frhof": {values: {...HALF_COVER, resist: ["cold", "lightning", "radiant"]}},
	"assess enemy|magus2024": {values: {notes: [note("gets", ["attack", "spellAttack"], "against the chosen creature", "a critical hit on 19 or 20")]}},
	"ashardalon's stride|ftd": {options: slots(3, 9).map(([value, label, more]) => ({value, label, values: {rules: [{speed: 20 + 5 * more}]}}))},
	"aura of life|phb": {values: {resist: ["necrotic"]}},
	...both("aura of purity", {values: {
		resist: ["poison"],
		notes: [note("advantage", ["save"], "against being blinded, charmed, deafened, frightened, paralyzed, poisoned or stunned")],
	}}),
	"barkskin|phb": {values: {rules: [{acAtLeast: 16}]}},
	"barkskin|xphb": {values: {rules: [{acAtLeast: 17}]}},
	...both("beacon of hope", {changes: up("save.wis", "deathSave")}),
	...both("bestow curse", {options: worseWith("check", "save")}),
	"blade ward|phb": {values: {resist: PHYSICAL.map(type => `${type} from weapon attacks`)}},
	"ceremony|xge": {long: true, options: [
		{value: "coming-of-age", label: "Coming of Age", changes: die("1d4", "check")},
		{value: "dedication", label: "Dedication", changes: die("1d4", "save")},
		{value: "wedding", label: "Wedding", changes: plus(2, "ac"), afterLongRest: "wedding"},
	]},
	"cacophonic shield|frhof": {values: {resist: ["thunder"]}},
	"chain of conviction|crookedmoon14": AT_BOUND,
	"chain of conviction|crookedmoon24": AT_BOUND,
	"compelled duel|phb": {harmful: true, values: {notes: [note("disadvantage", ["attack", "spellAttack"], "against anyone but the caster")]}},
	"conjure minor elementals|xphb": {options: slots(4, 9).map(([value, label, more]) => ({value, label, changes: moreAt("near", `${2 + more}d8`)}))},
	"contagion|phb": DISEASES,
	"contagion|xphb": {long: true, options: forDays(worseWith("save"))},
	"dark sacrament|grimhollowpg24": {options: [
		{value: "unassailable", label: "Unassailable", changes: up("save")},
		{value: "unbreakable", label: "Unbreakable", changes: die("1d4", "damage")},
		{value: "unerring", label: "Unerring", values: {notes: [note("gets", ["attack", "check", "save"], null, "a proficiency bonus that is 2 higher")]}},
	]},
	"divine shield|wow": {values: {immune: ["all damage"]}},
	...both("elemental weapon", ELEMENTAL_WEAPON),
	"emerald goblet|bookofebontides": {long: true, values: {
		senses: [{sense: "darkvision", feet: 30, more: 30}], notes: [note("advantage", ["check"], "to gather food in the realm that the spell names")],
	}},
	"emmeline's essence infusion|grimhollowpg24": BLOOD_WEAPON,
	...both("enhance ability", {options: ABILITIES.map(([ability, label]) => checksWith(ability, label))}),
	...both("enlarge/reduce", ENLARGE),
	"enthrall|phb": {harmful: true, values: {notes: [note("disadvantage", ["skill.perception"], "to perceive anyone but the caster")]}},
	"enthrall|xphb": {harmful: true, changes: plus(-10, "skill.perception")},
	...both("fire shield", {options: [typeOption("cold", "Warm shield"), typeOption("fire", "Chill shield")]}),
	"feathered reach|humblewoodcampaignsetting": {values: {notes: [note("advantage", ["skill.athletics"], "for a long or a high jump")]}},
	"fizban's platinum shield|ftd": {values: {...HALF_COVER, resist: ["acid", "cold", "fire", "lightning", "poison"]}},
	"flame arrows|xge": {onWeapon: "ranged", boost: {dice: "1d6", type: "fire"}},
	"fount of moonlight|xphb": {values: {resist: ["radiant"], rules: [onHit("melee", "2d6", "radiant")]}},
	"freedom of movement|xphb": {values: {speeds: [{mode: "swim", feet: null}]}},
	"friends|phb": {values: {notes: [note("advantage", ["check.cha"], "directed at the creature that you chose")]}},
	"frogskin|helianasguidetomonsterhunting": {values: {notes: [
		note("advantage", ["check", "save"], "to avoid being grappled or restrained"), note("disadvantage", ["check"], "to grapple a creature"),
	]}},
	...both("glibness", GLIBNESS),
	"guardian of nature|xge": {options: [
		{
			value: "primal-beast", label: "Primal Beast", changes: up("attack.str"),
			values: {rules: [{speed: 10}, onHit("melee", "1d6", "force")], senses: [{sense: "darkvision", feet: 120}]},
		},
		{value: "great-tree", label: "Great Tree", changes: up("save.con", "attack.dex", "attack.wis")},
	]},
	"hallow|phb": hallow(DAMAGE_TYPES.filter(type => !PHYSICAL.includes(type))),
	"hallow|xphb": hallow(DAMAGE_TYPES),
	...both("haste", {changes: [...plus(2, "ac"), ...up("save.dex")], values: {rules: [{speedTimes: 2}]}}),
	...both("heat metal", {harmful: true, changes: down("attack", "spellAttack", "check")}),
	"heroes' feast|phb": {long: true, changes: up("save.wis"), values: {immune: ["poison"], conditionImmune: ["frightened", "poisoned"]}},
	"heroes' feast|xphb": {long: true, values: {resist: ["poison"], conditionImmune: ["frightened", "poisoned"]}},
	...both("heroism", {values: {conditionImmune: ["frightened"]}}),
	...both("hex", HEX),
	"holy weapon|xge": {onWeapon: "any", boost: {dice: "2d8", type: "radiant"}},
	...both("hunter's mark", HUNTERS_MARK),
	"intellect fortress|tce": {changes: up("save.int", "save.wis", "save.cha"), values: {resist: ["psychic"]}},
	"investiture of wind|xge": {values: {speeds: [{mode: "fly", feet: 60}]}},
	"invulnerability|xge": {values: {immune: ["all damage"]}},
	...both("mage armor", {long: true, values: {armorClass: {base: 13, abilities: ["dex"], shield: true}}}),
	"inequality|helianasguidetomonsterhunting": {options: [
		{value: "favored", label: "Favored", changes: die("1d4", "attack", "spellAttack", "save"), values: {rules: [{speedTimes: 1.5}]}},
		{value: "disfavored", label: "Disfavored", harmful: true, changes: die("-1d4", "attack", "spellAttack", "save"), values: HALF_SPEED},
	]},
	"inflict doubt|au": {harmful: true, changes: down(...D20_ROLLS)},
	"invulnerability|au": {values: {immune: ["all damage"]}},
	"magecraft|exploringeberron24": TOOL_MAGIC,
	"magecraft|foequickstone": TOOL_MAGIC,
	"magic weapon|phb": magicWeapon(["level 2 or 3", "level 4 or 5", "level 6 or higher"]),
	"magic weapon|xphb": magicWeapon(["level 2", "level 3 to 5", "level 6 or higher"]),
	...both("meld into stone", {values: {notes: [note("disadvantage", ["skill.perception"], "to hear sounds outside the stone")]}}),
	"mind blank|phb": {long: true, values: {immune: ["psychic"], conditionImmune: ["charmed"]}},
	"ode to wrath|northlandsworldbook": {options: [1, 2, 3, 4, 5, 6].map(bonus => ({
		value: `plus-${bonus}`, label: `+${bonus} (modifier of the caster)`,
		values: {rules: [{attackBoost: {on: {kind: "melee", words: "a melee weapon"}, damage: () => bonus}}]},
	}))},
	...both("otto's irresistible dance", {harmful: true, changes: down("attack", "spellAttack", "save.dex")}),
	"phantasmal killer|xphb": {harmful: true, changes: down("attack", "spellAttack", "check")},
	"power word pain|au": PHANTOM_PAIN,
	"power word pain|xge": PHANTOM_PAIN,
	...both("protection from energy", {options: ELEMENTS.map(type => typeOption(type))}),
	...both("protection from evil and good", {values: {notes: [note("advantage", ["save"], FROM_OUTSIDERS)]}}),
	...both("raise dead", WEAK_FROM_DEATH),
	"ray of enfeeblement|xphb": {harmful: true, changes: [...down("check.str", "save.str", "attack.str"), ...die("-1d8", "damage")]},
	...both("resurrection", WEAK_FROM_DEATH),
	"shillelagh|phb": shillelagh([[1, "1d8"]]),
	"shillelagh|xphb": shillelagh([[17, "2d6"], [11, "1d12"], [5, "1d10"], [1, "1d8"]]),
	...both("silence", {values: {immune: ["thunder"]}}),
	"skill empowerment|xge": {options: anySkill("expertise")},
	...both("slow", {harmful: true, changes: plus(-2, "ac", "save.dex"), values: HALF_SPEED}),
	...both("spider climb", {values: {speeds: [{mode: "climb", feet: null}]}}),
	...both("spirit guardians", {harmful: true, values: HALF_SPEED}),
	"spirit shroud|tce": {options: [["3", "Level 3 or 4"], ["5", "Level 5 or 6"], ["7", "Level 7 or 8"], ["9", "Level 9"]].map(([level, label], i) => (
		{value: `level-${level}`, label, changes: moreAt("near", `${i + 1}d8`)}
	))},
	"steal immortality|grimhollowpg24": STOLEN_LIFE,
	"stoneskin|phb": {values: {resist: [`${PHYSICAL.join(", ")} from nonmagical attacks`]}},
	"stoneskin|xphb": {values: {resist: PHYSICAL}},
	"tasha's otherworldly guise|tce": OTHERWORLDLY_GUISE,
	"temple of the gods|xge": {harmful: true, changes: die("-1d4", ...D20_ROLLS)},
	"tenser's transformation|xge": {changes: [...up("attack"), ...die("2d12", "damage")], values: {saves: ["str", "con"]}},
	"true seeing|phb": {values: {senses: [{sense: "truesight", feet: 120}]}},
	"valkyrie's guidance|northlandsworldbook": {values: {notes: [
		note("advantage", ["attack"], "with melee attacks against the chosen creature"),
		note("advantage", ["check.int"], "to recall lore about the chosen creature"),
	]}},
	...both("warding bond", {changes: plus(1, "ac", "save"), values: {resist: ["all damage"]}}),
};

/** Features that make a weapon attack a critical hit on a lower roll than 20. */
export const CRITICAL_FEATURES = {__proto__: null, "improved critical": 19, "superior critical": 18};

/** Class table columns that represent limited-use resources. recharge: short | long | short1 (one use back on a short rest, all on a long rest) */
export const RESOURCE_COLUMNS = {
	__proto__: null,
	"rages": {recharge: {"2014": "long", "2024": "short1"}},
	"ki points": {recharge: "short"},
	"focus points": {recharge: "short"},
	"sorcery points": {recharge: "long"},
	"channel divinity": {recharge: {"2014": "short", "2024": "short1"}},
	"wild shape": {recharge: {"2014": "short", "2024": "short1"}},
	"second wind": {recharge: "short1"},
	"favored enemy": {recharge: "long"},
	"superiority dice": {recharge: "short"},
	"psionic energy dice": {recharge: "long"},
	// How many of these items the artificer can keep at the same time. No rest changes it.
	"craft slots": {recharge: "short"},
	"infused items": {recharge: "none"},
	"magic items": {recharge: "none"},
};

/**
 * Counters that a player could only make by hand before the rules counted them. An own counter with such a name gives
 * the counter of the rules its id, so the sheet has one counter and the spent uses stay.
 */
export const TAKES_OWN_COUNTER = new Set(["psionic energy dice"]);

/**
 * Feature-based resources. `uses` receives (classLevel, ctx) where ctx = {mod, pb, totalLevel}.
 * `recharge` can be a function of (classLevel, {classKey, attuned}). `attuned` is true with at least one attuned item.
 * origin: "class" (default, requires class match), "species", "feat", "any"
 */
export const FEATURE_RESOURCES = [
	{feature: "Action Surge", cls: "fighter", uses: l => (l >= 17 ? 2 : 1), recharge: "short"},
	{feature: "Indomitable", cls: "fighter", uses: l => (l >= 17 ? 3 : l >= 13 ? 2 : 1), recharge: "long"},
	{feature: "Second Wind", cls: "fighter", ruleset: "2014", uses: () => 1, recharge: "short"},
	{feature: "Combat Superiority", cls: "fighter", label: "Superiority Dice", uses: l => (l >= 15 ? 6 : l >= 7 ? 5 : 4), recharge: "short"},
	...["fighter", "rogue"].map(cls => ({
		feature: "Psionic Power", cls, ruleset: "2024", label: "Psionic Energy Dice", recharge: "short1",
		uses: l => (l >= 17 ? 12 : l >= 13 ? 10 : l >= 9 ? 8 : l >= 5 ? 6 : 4),
	})),
	{feature: "Bardic Inspiration", cls: "bard", uses: (l, c) => Math.max(1, c.mod.cha), recharge: l => (l >= 5 ? "short" : "long")},
	{feature: "Channel Divinity", cls: "cleric", ruleset: "2014", uses: l => (l >= 18 ? 3 : l >= 6 ? 2 : 1), recharge: "short"},
	// The seven days after a success are for the player to count.
	{feature: "Divine Intervention", cls: "cleric", ruleset: "2014", uses: () => 1, recharge: "long"},
	{feature: "Channel Divinity", cls: "paladin", ruleset: "2014", uses: () => 1, recharge: "short"},
	{feature: "Wild Shape", cls: "druid", ruleset: "2014", uses: () => 2, recharge: "short"},
	{feature: "Wild Resurgence", cls: "druid", ruleset: "2024", label: "Wild Resurgence (Spell Slot)", uses: () => 1, recharge: "long"},
	{feature: "Archdruid", cls: "druid", ruleset: "2024", label: "Nature Magician", uses: () => 1, recharge: "long"},
	{feature: "Lay on Hands", cls: "paladin", label: "Lay on Hands (pool)", uses: l => 5 * l, recharge: "long"},
	{feature: "Divine Sense", cls: "paladin", ruleset: "2014", uses: (l, c) => Math.max(1, 1 + c.mod.cha), recharge: "long"},
	{feature: "Portent", cls: "wizard", uses: l => (l >= 14 ? 3 : 2), recharge: "long"},
	// Each of the two spells once.
	{feature: "Signature Spells", cls: "wizard", uses: () => 2, recharge: "short"},
	{feature: "Arcane Recovery", cls: "wizard", uses: () => 1, recharge: "long"},
	{feature: "Innate Sorcery", cls: "sorcerer", ruleset: "2024", uses: () => 2, recharge: "long"},
	{feature: "Magical Cunning", cls: "warlock", ruleset: "2024", uses: () => 1, recharge: "long"},
	// Only the artificer of the 2024 rules gets uses back on a short rest, at level 20 all of them with an attuned item.
	{
		feature: "Flash of Genius", cls: "artificer", uses: (l, c) => Math.max(1, c.mod.int),
		recharge: (l, c) => (l < 14 || c.classKey !== "artificer|efa" ? "long" : l >= 20 && c.attuned ? "short" : "short1"),
	},
	// The stored spell works this many times. The next long rest stores a new one.
	{feature: "Spell-Storing Item", cls: "artificer", uses: (l, c) => Math.max(2, 2 * c.mod.int), recharge: "long"},
	// The feature has two limits: how often the mind appears, and how many spells the wizard casts from its place.
	{feature: "Manifest Mind", cls: "wizard", uses: () => 1, recharge: "long"},
	{feature: "Manifest Mind", cls: "wizard", label: "Manifest Mind: Cast From Its Space", uses: (l, c) => c.pb, recharge: "long"},
	// One spell of the current phase, and from level 6 on one of each of the three phases.
	{feature: "Lunar Embodiment", cls: "sorcerer", uses: l => (l >= 6 ? 3 : 1), recharge: "long"},
	// The power of each of the three phases once.
	{feature: "Lunar Phenomenon", cls: "sorcerer", uses: () => 3, recharge: "long"},
	{feature: "Natural Recovery", cls: "druid", ruleset: "2024", label: "Natural Recovery (Free Spell)", uses: () => 1, recharge: "long"},
	{feature: "Natural Recovery", cls: "druid", ruleset: "2024", label: "Natural Recovery (Spell Slots)", uses: () => 1, recharge: "long"},
	{feature: "Stroke of Luck", cls: "rogue", uses: () => 1, recharge: "short"},
	{feature: "Dread Lord", cls: "paladin", uses: () => 1, recharge: "long"},
	{feature: "Tireless", cls: "ranger", ruleset: "2024", uses: (l, c) => Math.max(1, c.mod.wis), recharge: "long"},
	{feature: "Breath Weapon", origin: "species", ruleset: "2014", uses: () => 1, recharge: "short"},
	{feature: "Breath Weapon", origin: "species", ruleset: "2024", uses: (l, c) => c.pb, recharge: "long"},
	{feature: "Relentless Endurance", origin: "species", uses: () => 1, recharge: "long"},
	{feature: "Healing Hands", origin: "species", uses: () => 1, recharge: "long"},
	{feature: "Celestial Revelation", origin: "species", uses: () => 1, recharge: "long"},
	{feature: "Stone's Endurance", origin: "species", uses: (l, c) => c.pb, recharge: "long"},
	// The versions of the shifter of 2022 leave out the number.
	...["Beasthide", "Longtooth", "Swiftstride", "Wildhunt"].map(kind => (
		{feature: `Shifting (${kind})`, origin: "species", uses: (l, c) => c.pb, recharge: "long"}
	)),
	// The text also has a limit for two spells, and the data has the counters of these.
	{feature: "Eerie Token", origin: "species", ruleset: "2024", uses: () => 1, recharge: "long"},
	{feature: "Large Form", origin: "species", uses: () => 1, recharge: "long"},
	{feature: "Martial Adept", origin: "feat", label: "Superiority Die (Martial Adept)", uses: () => 1, recharge: "short"},
	{feature: "Superior Technique", origin: "optionalfeature", label: "Superiority Die (Superior Technique)", uses: () => 1, recharge: "short"},
	// The slot has half the character level, up to level 5. Only the spells of the mark use it.
	{feature: "Potent Dragonmark", origin: "feat", label: "Dragonmark Spell Slot", uses: () => 1, recharge: "short"},
	{feature: "Metamagic Adept", origin: "feat", label: "Sorcery Points (Metamagic Adept)", uses: () => 2, recharge: "long"},
	{feature: "Lucky", origin: "feat", ruleset: "2014", uses: () => 3, recharge: "long", label: "Luck Points"},
	{feature: "Lucky", origin: "feat", ruleset: "2024", uses: (l, c) => c.pb, recharge: "long", label: "Luck Points"},
];

/**
 * Features with a Mode (GLOSSARY.md): the player picks one of the options in their text during play. A feature needs only
 * a row here. `also`: later features of this class whose text has a part for each option. `rests`: the rests after which
 * the rules let the player change the pick. The options come from the data, see modes.js.
 */
export const FEATURE_MODES = [
	{feature: "Armor Model", cls: "artificer", also: ["Perfected Armor"], rests: ["short", "long"]},
	{feature: "Aspect of the Wilds", cls: "barbarian", rests: ["long"]},
];

/** Unarmored AC formulas. `abilities` are added to `base`. */
export const AC_FORMULAS = [
	{feature: "Unarmored Defense", cls: "barbarian", base: 10, abilities: ["dex", "con"], shield: true},
	{feature: "Unarmored Defense", cls: "monk", base: 10, abilities: ["dex", "wis"], shield: false},
	{feature: "Unarmored Defense", cls: "bard", ruleset: "2024", base: 10, abilities: ["dex", "cha"], shield: false},
	{feature: "Draconic Resilience", cls: "sorcerer", ruleset: "2014", base: 13, abilities: ["dex"], shield: true},
	{feature: "Draconic Resilience", cls: "sorcerer", ruleset: "2024", base: 10, abilities: ["dex", "cha"], shield: true},
	{feature: "Genie's Splendor", cls: "paladin", base: 10, abilities: ["dex", "cha"], shield: true},
	{feature: "Immortal Durability", cls: "mystic", base: 10, abilities: ["dex", "con"], shield: false},
];

/** Species traits with natural armor: the AC formula, or the bonus to the AC, is parsed from the trait text when possible. */
export const NATURAL_ARMOR_TRAITS = ["natural armor", "armored casing", "chameleon carapace", "shell defense", "grit", "tauren lineage (taunka)"];

/** Flat bonuses keyed by feature name. */
export const FLAT_EFFECTS = [
	{feature: "Defense", origin: "any", ac: 1, requiresArmor: true},
	{feature: "Integrated Protection", origin: "species", ac: 1},
	{feature: "Archery", origin: "any", rangedAttack: 2},
	{feature: "Dueling", origin: "any", note: "dueling"},
	{feature: "Thrown Weapon Fighting", origin: "any", thrownDamage: 2},
	{feature: "Two-Weapon Fighting", origin: "any", offhandAbility: true},
	{feature: "Long-Limbed", origin: "any", reach: 5},
	{feature: "Alert", origin: "feat", ruleset: "2014", initiative: () => 5},
	{feature: "Alert", origin: "feat", ruleset: "2024", initiative: c => c.pb},
	{feature: "Tough", origin: "feat", hpPerLevel: 2},
	{feature: "Dwarven Toughness", origin: "species", hpPerLevel: 1},
	{feature: "Draconic Resilience", origin: "class", cls: "sorcerer", hpPerClassLevel: 1},
	{feature: "Boon of Fortitude", origin: "feat", hpFlat: 40},
	{feature: "Mobile", origin: "feat", ruleset: "2014", speed: 10},
	{feature: "Speedy", origin: "feat", speed: 10},
	{feature: "Squat Nimbleness", origin: "feat", speed: 5},
	{feature: "Fast Movement", origin: "class", cls: "barbarian", speed: 10, noHeavyArmor: true},
	{feature: "Roving", origin: "class", cls: "ranger", speed: 10, noHeavyArmor: true},
	{feature: "Observant", origin: "feat", ruleset: "2014", passive: 5},
	{feature: "Jack of All Trades", origin: "class", cls: "bard", jackOfAllTrades: true},
	{feature: "Remarkable Athlete", origin: "class", cls: "fighter", ruleset: "2014", remarkableAthlete: true},
	{feature: "Dread Ambusher", origin: "class", initiative: c => c.mod.wis},
	{feature: "Rakish Audacity", origin: "class", ruleset: "2014", initiative: c => c.mod.cha},
	{feature: "Tactical Wit", origin: "class", initiative: c => c.mod.int},
	{feature: "Medium Armor Master", origin: "feat", mediumArmorDexCap: 3},
	{feature: "Aura of Protection", origin: "class", cls: "paladin", saveBonus: c => Math.max(1, c.mod.cha)},
	// The text speaks of "the paladin" and its aura, so no reader takes it for the character.
	{feature: "Aura of Hate", origin: "class", cls: "paladin", meleeWeaponDamage: c => Math.max(1, c.mod.cha)},
	// The text says only "the special weapon of your Arcane Armor model".
	{
		feature: "Improved Armorer", origin: "class", cls: "artificer",
		attackBoost: {on: {names: ["force demolisher", "thunder pulse", "lightning launcher"]}, attack: () => 1, damage: () => 1},
	},
	{feature: "Thaumaturge", origin: "class", cls: "cleric", ruleset: "2024", bonusCantrips: 1},
	{feature: "Magician", origin: "class", cls: "druid", ruleset: "2024", bonusCantrips: 1},
];

/** Features that grant expertise picks. */
export const EXPERTISE_FEATURES = [
	{feature: "Expertise", count: 2},
	{feature: "Deft Explorer", cls: "ranger", ruleset: "2024", count: 1},
	{feature: "Canny", cls: "ranger", count: 1},
	{feature: "Scholar", cls: "wizard", ruleset: "2024", count: 1, from: ["arcana", "history", "investigation", "medicine", "nature", "religion"]},
	{feature: "Blessings of Knowledge", cls: "cleric", count: 2, from: ["arcana", "history", "nature", "religion"], grantsProficiency: true},
];

/** Number of attacks from Extra Attack-style features (highest wins). */
export const EXTRA_ATTACK_FEATURES = {
	__proto__: null,
	"extra attack": 2,
	"extra attack (2)": 3,
	"two extra attacks": 3,
	"extra attack (3)": 4,
	"three extra attacks": 4,
};

/** The same for the features that count only for the weapon of a pact. */
export const PACT_ATTACK_FEATURES = {__proto__: null, "thirsting blade": 2, "devouring blade": 3};

/** Class columns of partner content with a die for the unarmed strike. It counts in light armor too, and it does not allow Dexterity. */
export const STRIKE_COLUMNS = ["fisticuffs"];

/** Standard full-caster slot table, used for multiclass spellcasters (rows = caster level 1..20, cols = spell level 1..9). */
export const MULTICLASS_SLOTS = [
	[2, 0, 0, 0, 0, 0, 0, 0, 0], [3, 0, 0, 0, 0, 0, 0, 0, 0], [4, 2, 0, 0, 0, 0, 0, 0, 0], [4, 3, 0, 0, 0, 0, 0, 0, 0],
	[4, 3, 2, 0, 0, 0, 0, 0, 0], [4, 3, 3, 0, 0, 0, 0, 0, 0], [4, 3, 3, 1, 0, 0, 0, 0, 0], [4, 3, 3, 2, 0, 0, 0, 0, 0],
	[4, 3, 3, 3, 1, 0, 0, 0, 0], [4, 3, 3, 3, 2, 0, 0, 0, 0], [4, 3, 3, 3, 2, 1, 0, 0, 0], [4, 3, 3, 3, 2, 1, 0, 0, 0],
	[4, 3, 3, 3, 2, 1, 1, 0, 0], [4, 3, 3, 3, 2, 1, 1, 0, 0], [4, 3, 3, 3, 2, 1, 1, 1, 0], [4, 3, 3, 3, 2, 1, 1, 1, 0],
	[4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

export function matchesRule (rule, {name, cls, ruleset, origin}) {
	if (rule.feature.toLowerCase() !== String(name).toLowerCase()) return false;
	if (rule.ruleset && rule.ruleset !== ruleset) return false;
	const ruleOrigin = rule.origin || "class";
	if (ruleOrigin !== "any" && ruleOrigin !== origin) return false;
	if (rule.cls && rule.cls !== cls) return false;
	return true;
}

/** The same for `named` of namedFeatures. A rule for a class also counts for another class that has the same feature. */
export function matchesRuleOfOwner (rule, named) {
	const owner = named.origin === "class" && named.feature?.ref?.className;
	return matchesRule(rule, named) || Boolean(owner && matchesRule(rule, {...named, cls: String(owner).toLowerCase()}));
}

/**
 * Tasha's Cauldron of Everything optional class features that replace a standard feature. The book
 * says so in a line that the 5etools data does not keep. Key: "name|source" of the optional feature.
 */
export const OPTIONAL_FEATURE_REPLACES = {
	__proto__: null,
	"favored foe|tce": ["Favored Enemy"],
	"deft explorer|tce": ["Natural Explorer"],
	"primal awareness|tce": ["Primeval Awareness"],
	"nature's veil|tce": ["Hide in Plain Sight"],
	"blessed strikes|tce": ["Divine Strike", "Potent Spellcasting"],
};

// The classes that can choose the skills of Dark Matter.
const DARK_MATTER_DATA = ["alchemist", "bard", "channeler", "rogue", "sorcerer", "warlock", "warmage", "witch", "wizard"];
const DARK_MATTER_TECHNOLOGY = [...DARK_MATTER_DATA, "craftsman", "fighter", "gunslinger", "paladin", "ranger"];
const DARK_MATTER_CLASSES = {data: DARK_MATTER_DATA, piloting: [...DARK_MATTER_TECHNOLOGY, "barbarian", "monk", "warden"], technology: DARK_MATTER_TECHNOLOGY};

/**
 * Skills of a book that the DM can choose for a party, see `shared/variants.js`. Key: the source of the book in lower
 * case. The data of the book has the new skills, but only its text says which standard skills they replace. A book
 * without other fields only adds its skills. `instead`: a skill and the ones that take its place. `without`: skills that
 * the variant does not use. `abilities`: skills with another ability. `classes`: a skill and the names of the classes
 * that can choose it at level 1. `swaps`: skills that a new character can take in the place of a skill of its class or
 * background. `forTools`: a tool, and the skills that can take its place.
 */
export const SKILL_VARIANTS = {
	__proto__: null,
	tlotrr: {
		name: "The Lord of the Rings Roleplaying",
		instead: {history: ["old lore"], survival: ["explore", "hunting", "travel"]}, without: ["arcana", "religion"], abilities: {medicine: "int"},
	},
	ccg: {name: "Crystalpunk Campaign Guide", instead: {survival: ["navigation"], "animal handling": ["streetwise"]}},
	darkmatter: {name: "Dark Matter (2014)", classes: DARK_MATTER_CLASSES},
	darkmatter24: {name: "Dark Matter (2024)", classes: DARK_MATTER_CLASSES},
	neonodyssey: {name: "Neon Odyssey"},
	obojimatallgrass: {name: "Obojima: Tales from the Tall Grass"},
	arcadia11: {name: "Arcadia Issue 11", swaps: ["cooking", "harvesting"], forTools: {__proto__: null, "cook's utensils": ["cooking"]}},
};

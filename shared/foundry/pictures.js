// The picture of an item in the Foundry export. Every path is a file that Foundry VTT ships itself (`icons/`), so the export
// has no picture of its own. The rules use what the data says (damage type, school, kind of weapon), not the names of
// entries. A list with names would be game content.

import {itemTypeCode, propertyCodes, isArmor, isShield} from "../engine/items.js";
import {stripTags} from "../util.js";

export const PICTURES = Object.freeze({
	actor: "icons/svg/mystery-man.svg",
	spell: "icons/svg/book.svg",
	feature: "icons/svg/aura.svg",
	item: "icons/svg/item-bag.svg",
});

// The keys come from the data. `__proto__: null` keeps "constructor" and the like out.
/** The pictures of a damage type: `one` is for one target, `area` for an area. */
const DAMAGE = Object.freeze({
	__proto__: null,
	acid: {
		one: ["magic/acid/projectile-faceted-glob", "magic/acid/projectile-bolts-salvo-green"],
		area: ["magic/acid/dissolve-pool-bubbles", "magic/acid/pouring-gas-smoke-liquid"],
	},
	cold: {
		one: ["magic/water/projectile-ice-shard", "magic/water/projectile-icecicle-glowing"],
		area: ["magic/water/barrier-ice-crystal-wall-jagged-blue", "magic/water/snowflake-ice-blue", "magic/water/projectiles-ice-explosion"],
	},
	fire: {
		one: ["magic/fire/beam-jet-stream-embers", "magic/fire/beam-strike-whip-red"],
		area: ["magic/fire/explosion-fireball-large-orange", "magic/fire/blast-jet-stream-embers-orange", "magic/fire/barrier-wall-flame-ring-yellow"],
	},
	force: {
		one: ["magic/light/beam-rays-magenta-small", "magic/light/beam-impact-deflect-teal"],
		area: ["magic/light/explosion-star-glow-purple", "magic/light/explosion-impact-purple"],
	},
	lightning: {
		one: ["magic/lightning/bolt-strike-blue", "magic/lightning/bolt-forked-blue"],
		area: ["magic/lightning/bolt-strike-explosion-blue", "magic/lightning/bolt-forked-large-blue"],
	},
	necrotic: {
		one: ["magic/unholy/hand-claw-fire-green", "magic/unholy/projectile-missile-green"],
		area: ["magic/unholy/beam-impact-purple", "magic/unholy/orb-glowing-purple"],
	},
	poison: {
		one: ["magic/unholy/orb-smoking-green", "magic/unholy/projectile-smoke-tendril-green"],
		area: ["magic/acid/pouring-gas-smoke-liquid", "magic/unholy/hand-claw-fog-green"],
	},
	psychic: {
		one: ["magic/control/hypnosis-mesmerism-eye", "magic/perception/third-eye-blue-red"],
		area: ["magic/control/hypnosis-mesmerism-swirl", "magic/control/debuff-energy-hold-pink"],
	},
	radiant: {
		one: ["magic/light/beam-rays-blue", "magic/holy/prayer-hands-glowing-yellow"],
		area: ["magic/light/explosion-star-glow-yellow", "magic/holy/projectiles-blades-salvo-yellow"],
	},
	thunder: {
		one: ["magic/sonic/projectile-sound-rings-wave", "magic/sonic/projectile-shock-wave-blue"],
		area: ["magic/sonic/explosion-shock-wave-teal", "magic/sonic/explosion-impact-shock-wave"],
	},
	bludgeoning: {
		one: ["magic/earth/construct-stone", "magic/air/air-burst-spiral-blue-gray"],
		area: ["magic/earth/barrier-stone-explosion-debris", "magic/air/air-burst-spiral-large-blue"],
	},
	piercing: {
		one: ["magic/nature/root-vine-entwined-thorns"],
		area: ["magic/nature/root-vine-spiral-thorns-teal", "magic/nature/barrier-shield-wood-vines"],
	},
	slashing: {
		one: ["magic/water/strike-ice-blades"],
		area: ["magic/defensive/shield-barrier-blades-teal"],
	},
});

const SCHOOLS = Object.freeze({
	__proto__: null,
	A: [
		"magic/defensive/shield-barrier-blue", "magic/defensive/barrier-shield-dome-blue-purple", "magic/defensive/shield-barrier-deflect-gold",
		"magic/symbols/runes-star-pentagon-blue",
	],
	C: [
		"magic/movement/portal-vortex-orange", "magic/symbols/runes-star-orange", "magic/air/fog-gas-smoke-blue-gray",
		"magic/symbols/circled-gem-pink",
	],
	D: [
		"magic/perception/eye-ringed-green", "magic/perception/orb-crystal-ball-scrying-blue", "magic/perception/third-eye-blue-red",
		"magic/perception/orb-eye-scrying",
	],
	E: [
		"magic/control/hypnosis-mesmerism-swirl", "magic/control/control-influence-puppet", "magic/control/hypnosis-mesmerism-pendulum",
		"magic/control/control-influence-crown-gold",
	],
	V: [
		"magic/light/explosion-star-blue", "magic/light/beam-rays-blue-large", "magic/light/explosion-glow-spiral-teal",
		"magic/light/beams-explosion-blue",
	],
	I: [
		"magic/defensive/illusion-evasion-echo-purple", "magic/perception/silhouette-stealth-shadow", "magic/perception/shadow-stealth-eyes-purple",
		"magic/symbols/mask-metal-silver-white",
	],
	N: [
		"magic/death/skull-energy-light-purple", "magic/death/hand-undead-skeleton-fire-green", "magic/death/skeleton-worn-skull-tan",
		"magic/death/grave-tombstone-glow-teal",
	],
	T: [
		"magic/symbols/elements-air-earth-fire-water", "magic/control/buff-flight-wings-blue", "magic/time/hourglass-yellow-green",
		"magic/symbols/cog-orange-red",
	],
});

const HEALING = [
	"magic/life/cross-explosion-burst-green", "magic/life/heart-cross-strong-green", "magic/life/cross-flared-green",
	"magic/life/heart-hand-gold-green-light",
];

/** A picture for what a feature is about: the first rule that fits its name wins, then the first one that fits its text. */
const TOPICS = Object.freeze([
	[/\b(?:heal|healing|regain|recovery|mending|life|health|vitality)\b/i, HEALING],
	[/\b(?:rage|fury|frenzy|reckless|savage|brutal)\b/i, ["creatures/abilities/bear-roar-bite-brown", "magic/unholy/hand-claw-glow-orange"]],
	[/\b(?:unarmed|fist|punch|grappl\w*)\b/i, ["skills/melee/unarmed-punch-fist", "skills/melee/unarmed-punch-fist-white"]],
	[
		/\b(?:archery|ranged|bow|sniper|sharpshooter|aim)\b/i,
		["skills/targeting/crosshair-arrowhead-blue", "weapons/ammunition/arrow-broadhead-white"],
	],
	[
		/\b(?:armor|armored|defense|defensive|shield|protection|resistance|resilience|resilient|ward|tough\w*|endurance|unarmored)\b/i,
		["magic/defensive/shield-barrier-blue", "equipment/shield/heater-steel-boss-red", "magic/defensive/armor-shield-barrier-steel"],
	],
	[
		/\b(?:sneak|stealth|hide|hiding|shadow|cunning|evasion|uncanny|assassin\w*|trick\w*)\b/i,
		["magic/perception/silhouette-stealth-shadow", "magic/perception/shadow-stealth-eyes-purple"],
	],
	[
		/\b(?:darkvision|vision|sight|senses?|blindsight|perception|awareness|eyes?)\b/i,
		["magic/perception/eye-ringed-green", "magic/perception/orb-eye-scrying"],
	],
	[
		/\b(?:speed|movement|step|dash|mobile|fast|swift|teleport\w*|flight|fly|wings?)\b/i,
		["magic/movement/trail-streak-impact-blue", "magic/control/buff-flight-wings-blue"],
	],
	[/\b(?:breath|draconic|dragon)\b/i, ["creatures/abilities/dragon-fire-breath-orange"]],
	[
		/\b(?:divine|holy|channel|sacred|smite|celestial|blessed|oath|aura|faith\w*)\b/i,
		["magic/holy/prayer-hands-glowing-yellow", "magic/holy/angel-wings-gray", "magic/holy/chalice-glowing-gold"],
	],
	[
		/\b(?:pact|patron|fiend\w*|infernal|eldritch|invocations?|curse|hex)\b/i,
		["magic/unholy/orb-glowing-purple", "magic/unholy/barrier-shield-glowing-pink"],
	],
	[
		/\b(?:wild|beasts?|primal|druid\w*|companion)\b/i,
		["magic/nature/wolf-paw-glow-green", "magic/nature/leaf-glow-triple-green", "creatures/abilities/paw-print-tan"],
	],
	[
		/\b(?:inspiration|performance|music\w*|song|charm\w*|persua\w*)\b/i,
		["tools/instruments/lute-gold-brown", "skills/social/diplomacy-handshake-yellow"],
	],
	[/\b(?:luck\w*|fortune)\b/i, ["magic/control/buff-luck-fortune-green", "magic/symbols/clover-luck-white-green"]],
	[
		/\b(?:spellcasting|spells?|cantrips?|magic|magical|arcane|arcana|ritual|metamagic|sorcer\w*)\b/i,
		["sundries/books/book-embossed-blue", "magic/symbols/runes-star-blue", "magic/symbols/rune-sigil-green-purple"],
	],
	[
		/\b(?:attacks?|weapons?|fighting|mastery|strike|critical|surge|martial|combat)\b/i,
		["skills/melee/blade-tips-triple-steel", "skills/melee/blade-tip-orange", "weapons/swords/greatsword-crossguard-flanged"],
	],
	[
		/\b(?:expertise|proficien\w*|skills?|skilled|languages?|knowledge|tools?|study|talents?)\b/i,
		["skills/trades/academics-book-study-runes", "skills/trades/academics-investigation-puzzles", "skills/trades/academics-scribe-quill-gray"],
	],
	[/\b(?:ability score|improvement|boon)\b/i, ["magic/symbols/star-rising-purple", "magic/symbols/star-solid-gold"]],
]);

/** What a feature gets that no topic fits. */
const FEATURE = Object.freeze({
	__proto__: null,
	class: ["magic/symbols/chevron-elipse-circle-blue", "magic/symbols/star-solid-gold"],
	subclass: ["magic/symbols/runes-star-orange", "magic/symbols/circled-gem-pink"],
	race: ["magic/symbols/elements-air-earth-fire-water", "magic/symbols/circle-ouroboros"],
	background: ["skills/trades/academics-merchant-scribe", "sundries/documents/blueprint-magical-brown"],
	feat: ["magic/symbols/star-rising-purple", "magic/symbols/runes-star-pentagon-orange"],
});

/** The words in the names of base weapons. The first one that fits wins. */
const WEAPONS = Object.freeze([
	[/hand ?crossbow/, "weapons/crossbows/handcrossbow-black"],
	[/crossbow/, "weapons/crossbows/crossbow-heavy"],
	[/longbow/, "weapons/bows/longbow-recurve-brown"],
	[/bow\b/, "weapons/bows/bow-recurve-black"],
	[/dagger|knife/, "weapons/daggers/dagger-black"],
	[/greataxe|battleaxe/, "weapons/axes/axe-battle-black"],
	[/axe/, "weapons/axes/shortaxe-black"],
	[/scimitar/, "weapons/swords/scimitar-broad"],
	[/shortsword|rapier/, "weapons/swords/shortsword-broad"],
	[/greatsword/, "weapons/swords/greatsword-crossguard-flanged"],
	[/sword|blade/, "weapons/swords/sword-broad-worn"],
	[/flail/, "weapons/maces/flail-spiked-grey"],
	[/morningstar/, "weapons/maces/flail-morning-star"],
	[/mace/, "weapons/maces/mace-flanged-steel-grey"],
	[/maul/, "weapons/hammers/hammer-double-simple"],
	[/hammer/, "weapons/hammers/hammer-war-spiked-simple"],
	[/glaive/, "weapons/polearms/glaive-simple"],
	[/halberd/, "weapons/polearms/halberd-crescent-steel"],
	[/javelin/, "weapons/polearms/javelin"],
	[/trident/, "weapons/polearms/trident-curved-steel"],
	[/pike|lance/, "weapons/polearms/pike-flared-brown"],
	[/spear/, "weapons/polearms/spear-flared-gold"],
	[/staff/, "weapons/staves/staff-blue-jewel"],
	[/club/, "weapons/clubs/club-banded-brown"],
	[/sickle/, "weapons/sickles/hand-sickle"],
	[/sling/, "weapons/slings/sling-leather"],
	[/whip/, "weapons/misc/whip-leather"],
	[/dart/, "weapons/thrown/dart-feathered"],
	[/pistol|musket|gun|rifle/, "weapons/guns/gun-blunderbuss-bronze"],
]);

/** The pictures of the other items, by the type code of the data. */
const ITEM_TYPES = Object.freeze({
	__proto__: null,
	LA: "equipment/chest/breastplate-banded-leather-brown", MA: "equipment/chest/breastplate-scale-grey",
	HA: "equipment/chest/breastplate-banded-steel",
	A: "weapons/ammunition/arrow-broadhead-white", AF: "weapons/ammunition/ammo-piercing-blue",
	P: "consumables/potions/bottle-round-corked-red", SC: "sundries/scrolls/scroll-bound-blue-tan", FD: "consumables/food/bread-toast-tan",
	WD: "weapons/wands/wand-gem-blue", RD: "weapons/staves/staff-blue-jewel", RG: "equipment/finger/ring-ball-gold",
	ST: "weapons/staves/staff-blue-jewel",
	INS: "tools/instruments/lute-gold-brown", GS: "sundries/gaming/dice-runed-brown", AT: "tools/hand/hammer-and-nail",
	T: "tools/hand/hammer-and-nail", SCF: "magic/perception/orb-crystal-ball-scrying",
	"$": "commodities/treasure/brooch-gold-ruby", "$G": "commodities/gems/gem-cluster-red", "$A": "commodities/treasure/box-jade-tassel",
});

/** The words in the names of other things. They only pick between general pictures. */
const THINGS = Object.freeze([
	[/\b(?:backpack|pack)\b/, "containers/bags/pack-engraved-leather-tan"],
	[/\bpouch\b/, "containers/bags/coinpouch-leather-grey"],
	[/\b(?:bag|sack|haversack|quiver)\b/, "containers/bags/sack-cloth-brown"],
	[/\b(?:chest|box)\b/, "containers/chest/chest-reinforced-steel-brown"],
	[/\b(?:book|spellbook|tome|manual)\b/, "sundries/books/book-embossed-bound-brown"],
	[/\b(?:candle|torch|lamp|lantern)\b/, "sundries/lights/candle-lit-yellow"],
	[/\b(?:bedroll|blanket|tent)\b/, "sundries/survival/bedroll-brown"],
	[/\b(?:rations|food)\b/, "consumables/food/berries-ration-round-red"],
	[/\b(?:cloak|cape|robe|clothes)\b/, "equipment/back/cape-layered-blue"],
	[/\b(?:boots|slippers)\b/, "equipment/feet/boots-armored-leather-brown"],
	[/\b(?:gloves|gauntlets|bracers)\b/, "equipment/hand/gauntlet-armored-leather-brown"],
	[/\b(?:belt|girdle)\b/, "equipment/waist/belt-armored-buckle-steel"],
	[/\b(?:amulet|necklace|medallion|periapt|symbol)\b/, "equipment/neck/amulet-carved-stone-eye"],
	[/\b(?:hat|cap|helm|headband|circlet)\b/, "equipment/head/cap-leather-brown"],
	[/\bring\b/, "equipment/finger/ring-ball-gold"],
	[/\b(?:chain|manacles)\b/, "tools/fasteners/chain-brass-yellow"],
	[/\b(?:vial|flask|bottle|oil|acid|potion)\b/, "consumables/potions/bottle-bulb-corked-green"],
	[/\brope\b/, "sundries/survival/rope-coiled-brown"],
	[/\b(?:pen|ink|quill)\b/, "tools/scribal/ink-quill-red"],
	[/\b(?:paper|parchment|map|letter)\b/, "sundries/scrolls/scroll-plain-tan"],
	[/\bwaterskin\b/, "sundries/survival/waterskin-leather-brown"],
	[/\btinderbox\b/, "sundries/survival/fire-lighter-torch"],
	[/\bbell\b/, "tools/instruments/bell-brass"],
	[/\bmirror\b/, "sundries/survival/mirror-plain"],
	[/\bladder\b/, "sundries/misc/ladder"],
	[/\b(?:lock|key)\b/, "sundries/misc/key-brass"],
	[/\b(?:hammer|crowbar|pitons?|tools?)\b/, "tools/hand/hammer-and-nail"],
	[/\b(?:stone|gem|crystal)\b/, "commodities/gems/gem-cluster-blue-white"],
]);

/** The pictures that the code picks by itself. */
const OTHER = Object.freeze({
	wisdom: "magic/holy/prayer-hands-glowing-yellow", charisma: "magic/symbols/runes-star-magenta", learned: "sundries/books/book-embossed-blue",
	pact: "magic/unholy/orb-glowing-purple",
	halfCaster: "skills/melee/blade-tip-energy-green", strong: "skills/melee/blade-tips-triple-steel", nimble: "skills/melee/unarmed-punch-fist",
	ranged: "weapons/bows/bow-recurve-black", heavy: "weapons/swords/greatsword-crossguard-flanged", weapon: "weapons/swords/sword-broad-worn",
	shield: "equipment/shield/heater-steel-boss-red", bag: "containers/bags/sack-cloth-brown",
	wondrous: "commodities/treasure/brooch-eye-silver-teal",
	fist: "skills/melee/unarmed-punch-fist", bite: "creatures/abilities/bear-roar-bite-brown", claw: "magic/unholy/hand-claw-glow-orange",
});

const pathOf = name => `icons/${name}.webp`;

/** One of the pictures, always the same one for the same name. */
function pick (list, name) {
	let n = 0;
	for (const c of String(name ?? "")) n = (n * 31 + c.codePointAt(0)) >>> 0;
	return pathOf(list[n % list.length]);
}

/** The picture of a spell: healing, then the damage type, then the school. */
export function spellPicture (sp) {
	const tags = Array.isArray(sp.miscTags) ? sp.miscTags : [];
	if (tags.includes("HL")) return pick(HEALING, sp.name);
	const damage = DAMAGE[Array.isArray(sp.damageInflict) ? sp.damageInflict[0] : ""];
	const hasArea = Array.isArray(sp.areaTags) && sp.areaTags.some(a => a !== "ST");
	if (damage) return pick(hasArea ? damage.area : damage.one, sp.name);
	return SCHOOLS[sp.school] ? pick(SCHOOLS[sp.school], sp.name) : PICTURES.spell;
}

/** The text of a feature that the topics look at: its first paragraphs. */
function firstText (entries) {
	const out = [];
	for (const e of Array.isArray(entries) ? entries.slice(0, 3) : []) {
		if (typeof e === "string") out.push(e);
		else if (typeof e?.entries?.[0] === "string") out.push(e.entries[0]);
	}
	return stripTags(out.join(" ").slice(0, 600));
}

/** The picture of a feature, a feat, a species or a background. `type`: class, subclass, race, background or feat. */
export function featurePicture (feature, type) {
	const name = String(feature.name ?? "");
	const text = firstText(feature.entries);
	const topic = TOPICS.find(([rule]) => rule.test(name)) || TOPICS.find(([rule]) => rule.test(text));
	const list = topic?.[1] || FEATURE[type];
	return list ? pick(list, name) : PICTURES.feature;
}

/** The picture of a class or a subclass: what the class does, not its name. */
export function classPicture (cls) {
	const caster = cls?.casterProgression;
	if (caster === "full") return pathOf({__proto__: null, wis: OTHER.wisdom, cha: OTHER.charisma}[cls.spellcastingAbility] || OTHER.learned);
	if (caster === "pact") return pathOf(OTHER.pact);
	if (caster) return pathOf(OTHER.halfCaster);
	return pathOf(Number(cls?.hd?.faces) >= 10 ? OTHER.strong : OTHER.nimble);
}

/** The picture of the first rule that fits a name. */
const firstFit = (rules, name) => rules.find(([rule]) => rule.test(name))?.[1];

function weaponPicture (item, code, name) {
	// The base weapon says more than the name of a magic one.
	const base = String(item._baseKey || "").split("|")[0];
	const found = firstFit(WEAPONS, base) || firstFit(WEAPONS, name);
	if (found) return found;
	if (code === "R") return OTHER.ranged;
	return propertyCodes(item).includes("2H") ? OTHER.heavy : OTHER.weapon;
}

/** The type codes that say more than the name. */
const CLEAR_TYPES = ["P", "SC", "WD", "RD", "RG", "A", "AF", "INS"];

/** The picture of a thing of the inventory. `bag`: it can hold other things. */
export function itemPicture (item, bag = false) {
	const code = itemTypeCode(item);
	const name = String(item.name ?? "").toLowerCase();
	if (item.weapon || ["M", "R"].includes(code)) return pathOf(weaponPicture(item, code, name));
	if (isShield(item)) return pathOf(OTHER.shield);
	if (isArmor(item) && ITEM_TYPES[code]) return pathOf(ITEM_TYPES[code]);
	const found = CLEAR_TYPES.includes(code) ? ITEM_TYPES[code] : firstFit(THINGS, name) || ITEM_TYPES[code];
	if (found) return pathOf(found);
	if (bag) return pathOf(OTHER.bag);
	return item.wondrous ? pathOf(OTHER.wondrous) : PICTURES.item;
}

/** The picture of an attack without an item: a strike, a bite, claws, a bolt of light or a blade. */
export function attackPicture ({name, unarmed, natural, isSpell, damageType}) {
	if (unarmed) return pathOf(OTHER.fist);
	if (natural) return pathOf(damageType === "piercing" ? OTHER.bite : OTHER.claw);
	if (isSpell && DAMAGE[damageType]) return pick(DAMAGE[damageType].one, name);
	return itemPicture({name, type: "M"});
}

/** Every path that the rules can give. The check against an installed Foundry reads it. */
export function allPictures () {
	const names = [
		HEALING, Object.values(DAMAGE).flatMap(({one, area}) => [...one, ...area]), Object.values(SCHOOLS).flat(),
		TOPICS.flatMap(([, list]) => list), Object.values(FEATURE).flat(), WEAPONS.map(([, name]) => name), THINGS.map(([, name]) => name),
		Object.values(ITEM_TYPES), Object.values(OTHER),
	];
	return [...new Set(names.flat().map(pathOf)), ...Object.values(PICTURES)];
}

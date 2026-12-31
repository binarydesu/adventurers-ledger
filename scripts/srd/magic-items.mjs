// The magic items of the free rules in the 5etools format: single items, and the forms that a common weapon or armor can
// have ("+1 Longsword").
import {entriesOf, partsOf} from "./markdown.mjs";
import {FAMILIES, VARIANTS} from "./magic-families.mjs";
import {MORE_ITEMS} from "./magic-texts.mjs";
import {BASE_ITEMS, ITEM_CORRECTIONS, ITEM_SPELLS, ITEM_WEIGHTS} from "./magic-corrections.mjs";

const TYPES = {ring: "RG", rod: "RD", wand: "WD", potion: "P", scroll: "SC"};
const ABILITIES = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
export const DAMAGE = [
	"acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder",
];
const CLASSES = ["artificer", "bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "warlock", "wizard", "fighter", "rogue", "monk", "barbarian"];

export const rarityOf = text => text.toLowerCase().replace(/-/g, " ");
const typeTag = (type, edition) => {
	if (!type) return {};
	if (["P", "SC", "S", "M", "R", "LA", "MA", "HA", "A"].includes(type)) return {
		type: edition.year === "2024" ? `${type}|${edition.player}` : type === "SC" ? `SC|${edition.dm}` : type,
	};
	return {type: `${type}|${edition.dm}`};
};

/** What the sentences of an item say, as fields. Only what counts while somebody uses the item. */
const READERS = [
	[/\+(\d) bonus to attack (?:rolls )?and damage rolls (?:made |you make )?with/i, m => ({bonusWeapon: `+${m[1]}`})],
	[/(?:gain|have) a \+(\d) bonus to (?:both )?(?:AC|Armor Class)/i, m => ({bonusAc: `+${m[1]}`})],
	[/\+(\d) bonus to (?:AC|Armor Class)(?: and|,) saving throws/i, m => ({bonusAc: `+${m[1]}`, bonusSavingThrow: `+${m[1]}`})],
	[/(?<!any )\+(\d) bonus to saving throws(?! against)/i, m => ({bonusSavingThrow: `+${m[1]}`})],
	[/\+(\d) bonus to [^.]*spell attack rolls/i, m => ({bonusSpellAttack: `+${m[1]}`})],
	[/\b(?:has|have|contains) (\d+) charges/i, m => ({charges: Number(m[1])})],
	[
		/regains (all|\d+d\d+(?: ?[+-] ?\d+)?|\d+)(?: of its)? expended (?:charges|uses|charge)? ?(?:\w+ )?(?:daily )?(?:at )?(dawn|dusk|midnight)?/i,
		m => ({recharge: (m[2] || "dawn").toLowerCase(), rechargeAmount: /^\d+$/.test(m[1]) ? Number(m[1]) : m[1] === "all" ? undefined : `{@dice ${m[1]}}`}),
	],
	[
		/your (\w+)(?: score)? (?:is|becomes) (\d+) while/i,
		m => (ABILITIES.includes(m[1].toLowerCase()) ? {ability: {static: {[m[1].slice(0, 3).toLowerCase()]: Number(m[2])}}} : {}),
	],
	[
		/your (\w+)(?: score)? increases by (\d), to a maximum/i,
		m => (ABILITIES.includes(m[1].toLowerCase()) ? {ability: {[m[1].slice(0, 3).toLowerCase()]: Number(m[2])}} : {}),
	],
];
const CURSED = /\bcurse[ds]?\b.*\battun|this (?:armor|weapon|axe|shield|berserker axe|battleaxe) is cursed|cursed armor/is;

/** "you have resistance to cold and fire damage" while somebody wears or holds the item. */
function resistOf (text) {
	const found = [...text.matchAll(
		/\bresistance to ((?:(?:, |,? and )?(?:acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder))+) damage/gi
	)]
		.filter(m => /\byou\b[^.]*$/i.test(text.slice(0, m.index)))
		.flatMap(m => m[1].toLowerCase().match(/[a-z]+/g)).filter(type => DAMAGE.includes(type));
	return found.length ? {resist: [...new Set(found)]} : {};
}

function speedOf (text) {
	const [, way, feet] = text.match(/(?:gain|have) a (flying|climbing|swimming|fly|climb|swim) speed of (\d+) feet/i) || [];
	const short = {flying: "fly", climbing: "climb", swimming: "swim"};
	return way ? {modifySpeed: {static: {[short[way.toLowerCase()] || way.toLowerCase()]: Number(feet)}}} : {};
}

/** "requires attunement by a sorcerer, warlock, or wizard" */
function attunementOf (row) {
	if (!row.requires_attunement) return {};
	const [, who] = (row.attunement_detail || "").match(/requires attunement (by .+)$/i) || [];
	if (!who) return {reqAttune: true};
	const classes = CLASSES.filter(name => new RegExp(`\\b${name}\\b`, "i").test(who));
	return {reqAttune: who, reqAttuneTags: /spellcaster/i.test(who) ? [{spellcasting: true}] : classes.map(name => ({class: name}))};
}

/** The light that an item gives: "bright light in a 15-foot radius and dim light for an additional 15 feet". */
function lightOf (text) {
	const [, bright, more] = text.match(/\bbright light in a (\d+)-foot[- ]radius and dim light for an additional (\d+) feet/i) || [];
	return bright ? {light: [{bright: Number(bright), dim: Number(bright) + Number(more)}]} : {};
}

/** The fields that the text of an item gives. */
export function fieldsOf (text) {
	const found = READERS.map(([pattern, read]) => {
		const match = text.match(pattern);
		return match ? read(match) : {};
	});
	return Object.assign({...resistOf(text), ...speedOf(text), ...lightOf(text), ...(CURSED.test(text) ? {curse: true} : {})}, ...found);
}

/** The values that the base item gives to a magic weapon or armor, such as its damage. */
function baseFields (row, edition, gear) {
	const key = (
		row.weapon || row.armor || (row.category === "shield" ? "shield" : "") || BASE_ITEMS.find(([names]) => names.test(row.name))?.[1] || ""
	).replace(/^[^_]*_/, "").replace(/-/g, " ");
	const words = name => name.toLowerCase().replace(/[^a-z ]/g, "").split(" ").sort().join(" ");
	const base = key && gear.find(
		item => (item.weapon || item.armor || item.name === "Shield") && [words(key), words(`${key} armor`)].includes(words(item.name))
	);
	if (!base) return {};
	const {type, weight, ac, strength, stealth, weaponCategory, property, mastery, range, dmg1, dmgType, dmg2, ammoType} = base;
	return {
		baseItem: `${base.name}|${base.source}`.toLowerCase(),
		...defined({type, weight, ac, strength, stealth, weaponCategory, property, mastery, range, dmg1, dmgType, dmg2, ammoType}),
	};
}
const defined = fields => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined && value !== null));

/** A magic staff is a quarterstaff too, when its text says so. */
const staffFields = edition => ({
	...(edition.year === "2024" ? {type: `M|${edition.player}`, mastery: [`Topple|${edition.player}`]} : {}),
	weight: 4, weaponCategory: "simple", property: [edition.year === "2024" ? `V|${edition.player}` : "V"], dmg1: "1d6", dmgType: "B", dmg2: "1d8", staff: true,
});

function spellFields (name, edition) {
	const spells = ITEM_SPELLS[edition.year][name];
	if (!spells) return {};
	const tagged = value => {
		if (Array.isArray(value)) return value.map(spell => (edition.year === "2024" ? spell.replace(/(?=#|$)/, `|${edition.player.toLowerCase()}`) : spell));
		return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, tagged(inner)]));
	};
	return {attachedSpells: tagged(spells)};
}

const flag = edition => (edition.year === "2024" ? {srd52: true} : {srd: true});

/** One item: `row` of the source, with an own name and text where the source has several items in one. */
export function magicItem (row, edition, mark, gear) {
	const {name, desc, category} = row;
	const plain = desc.replace(/[*_]/g, "").replace(/\|[^\n]*\|/g, "");
	const fields = {
		name, source: edition.dm, ...flag(edition), edition: edition.edition,
		...typeTag(TYPES[category], edition), rarity: rarityOf(row.rarity), ...attunementOf(row), ...(category === "wondrous-item" ? {wondrous: true} : {}),
		...(category === "staff" ? staffFields(edition) : baseFields(row, edition, gear)), ...(ITEM_WEIGHTS[name] ? {weight: ITEM_WEIGHTS[name]} : {}),
		...(category === "potion" ? {miscTags: ["CNS"], ...(edition.year === "2024" ? {weight: 0.5} : {})} : {}),
		...(category === "wand" ? {weight: 1} : {}), ...(category === "rod" ? {weight: 2} : {}),
		...fieldsOf(plain), ...row.fields, ...spellFields(name, edition), ...ITEM_CORRECTIONS.both[name], ...ITEM_CORRECTIONS[edition.year][name],
		entries: mark(entriesOf(desc)),
	};
	return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null && value !== undefined));
}

function variantOf (form, edition, mark, rows) {
	const row = rows.find(r => form.row.test(r.name));
	const text = form.text || row?.desc;
	if (!text) throw new Error(`no text for ${form.name} (${edition.year})`);
	const plain = text.replace(/[*_]/g, "");
	const {attune = row?.requires_attunement, fields = {}} = form;
	const affix = form.suffix ? {nameSuffix: ` ${form.suffix}`} : {namePrefix: `${form.prefix} `};
	const inherits = {
		...affix, source: edition.dm, ...flag(edition), rarity: form.rarity || rarityOf(row.rarity), ...(attune ? {reqAttune: attune} : {}),
		...(form.fixed ? {} : fieldsOf(plain)), ...fields, entries: mark(entriesOf(text)),
	};
	return {
		name: form.name, edition: edition.edition, type: `GV|${edition.dm}`, requires: form.requires, ...(form.excludes ? {excludes: form.excludes} : {}),
		...(form.ammo ? {ammo: true} : {}), inherits: Object.fromEntries(Object.entries(inherits).filter(([, value]) => value !== undefined)),
	};
}

/** {item, itemGroup, magicvariant} of one version. `gear` are its common items. */
export function magicOfEdition (edition, mark, gear) {
	const rows = [
		...edition.rows("MagicItem"), ...MORE_ITEMS[edition.year],
		...edition.rows("Item").filter(row => row.name === "Spell Scroll" || /^Ioun Stone$|^Potion of Giant|^Potions of/.test(row.name)),
	];
	const forms = VARIANTS[edition.year];
	const families = FAMILIES[edition.year];
	const isForm = row => forms.some(form => form.rows?.test(row.name) || form.row.test(row.name));
	const inFamily = row => families.some(family => family.row.test(row.name));
	const single = rows.filter(row => !isForm(row) && !inFamily(row));
	const members = families.map(family => ({
		family,
		items: family.members(rows.filter(row => family.row.test(row.name)), {partsOf, edition}).map(row => magicItem(row, edition, mark, gear)),
	}));
	const grouped = members.filter(({family, items}) => family.group && items.length > 1);
	return {
		item: [...single.map(row => magicItem(row, edition, mark, gear)), ...members.flatMap(m => m.items)],
		itemGroup: grouped.map(({family, items}) => ({
			name: family.group, source: edition.dm, ...flag(edition), edition: edition.edition, rarity: "varies",
			...(items[0].type ? {type: items[0].type} : {}), ...(items[0].wondrous ? {wondrous: true} : {}),
			items: items.map(item => `${item.name}|${item.source}`),
		})),
		magicvariant: forms.map(form => variantOf(form, edition, mark, rows)),
	};
}

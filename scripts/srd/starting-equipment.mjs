// Reads the starting equipment of a class or a background: "(a) a mace or (b) a warhammer" and "Greataxe, 4 Handaxes".

const NUMBERS = {a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10};
/** Words for a free choice: [words, kind of equipment in the 5etools format]. */
const KINDS = [
	[/^(?:any )?simple melee weapons?$/, "weaponSimpleMelee"], [/^(?:any )?martial melee weapons?$/, "weaponMartialMelee"],
	[/^(?:any )?simple weapons?$/, "weaponSimple"], [/^(?:any )?martial weapons?$/, "weaponMartial"],
	[/^(?:any )?(?:other )?musical instrument(?: of your choice)?$/, "instrumentMusical"], [/^holy symbol/, "focusSpellcastingHoly"],
	[/^druidic focus/, "focusSpellcastingDruidic"], [/^arcane focus$/, "focusSpellcastingArcane"], [/^gaming set/, "setGaming"],
];
/** The gear of the 2024 rules in brackets: "Arcane Focus (crystal)". */
const FOCUSES = {
	"arcane focus (crystal)": "crystal", "arcane focus (orb)": "orb", "arcane focus (quarterstaff)": "quarterstaff",
	"druidic focus (quarterstaff)": "wooden staff", "druidic focus (sprig of mistletoe)": "sprig of mistletoe", "book (occult lore)": "book",
	"book (prayers)": "book", "book (history)": "book",
};
const AMMUNITION = {arrows: "arrows (20)", bolts: "crossbow bolts (20)"};

/** What the readers need to know about the gear: `has(name)` and `link(name)`, which makes a link for a text. */
export function gearTools (edition, items) {
	const names = new Map(items.map(({name, source}) => [name.toLowerCase(), {name, source}]));
	const find = name => names.get(name) || names.get(name.replace(/s$/, "")) || names.get(name.replace(/es$/, "")) || null;
	return {find, link: name => {
		const item = find(name.toLowerCase());
		return item ? `{@item ${item.name}|${item.source}}` : name;
	}};
}

/** One part of a list, such as "two handaxes", as an entry of `defaultData`. */
function thingOf (text, edition, {find}) {
	const [, count, rest] = text.trim().toLowerCase().match(/^(?:(\d+|an?|one|two|three|four|five|six|ten) )?(.+)$/);
	const [, sheets] = rest.match(/ \((\d+) sheets\)$/) || [];
	const quantity = Number(sheets || count) || NUMBERS[count] || 1;
	const many = quantity > 1 ? {quantity} : {};
	const [, coins] = text.match(/^(\d+) GP$/i) || [];
	if (coins) return {value: Number(coins) * 100};
	const name = rest.replace(/^quiver of 20 /, "").replace(/^20 /, "").replace(/^wooden shield$/, "shield").replace(/ \((?:if proficient|\d+ sheets)\)$/, "");
	if (AMMUNITION[name]) return itemOf(AMMUNITION[name], {}, edition, find);
	if (/artisan's tools or musical instrument/.test(rest)) return {equipmentTypes: ["instrumentMusical", "toolArtisan"]};
	const [, kind] = KINDS.find(([words]) => words.test(name)) || [];
	if (kind && !FOCUSES[name] && !(edition.year === "2024" && kind === "focusSpellcastingHoly")) return {equipmentType: kind, ...many};
	return itemOf(FOCUSES[name] || name, many, edition, find);
}
function itemOf (name, many, {year}, find) {
	const item = find(name);
	if (!item) return {special: name, ...many};
	const uid = `${item.name.toLowerCase()}|${item.source.toLowerCase()}`;
	return year === "2024" || many.quantity ? {item: uid, ...many} : uid;
}

/** "leather armor, longbow, and 20 arrows", with "a martial weapon and a shield" */
const listOf = text => text.replace(/\((\w+), (\w+)\)/g, "($1 $2)").split(
	/, and |, | and (?=an?\b|\d|two|four|quiver|thieves)/i
).map(part => part.replace(/^and /, "").trim()).filter(Boolean);

/** The equipment of the 2014 rules: a list with choices (a), (b) and (c) in each line. */
function oldEquipment (text, edition, tools) {
	const lines = text.split("\n").filter(line => /^\s*\*/.test(line)).map(line => line.replace(/^\s*\*\s*/, "").replace(/\*/g, "").trim());
	const defaultData = lines.map(line => {
		const choices = [...line.matchAll(/\((\w)\) (.+?)(?=,? or \(\w\)|, \(\w\)|$)/g)];
		if (choices.length < 2) return {_: listOf(line.replace(/^\(a\) /, "")).map(part => thingOf(part, edition, tools))};
		return Object.fromEntries(choices.map(([, letter, list]) => [letter, listOf(list).map(part => thingOf(part, edition, tools))]));
	});
	return {default: lines, defaultData};
}

/** The equipment of the 2024 rules: "Choose A or B: (A) Greataxe, 4 Handaxes, and 15 GP; or (B) 75 GP". */
function newEquipment (text, edition, tools) {
	const choices = [...text.matchAll(/\(([A-C])\) (.+?)(?=; or \([A-C]\)|; \([A-C]\)|$)/g)];
	return {
		defaultData: [Object.fromEntries(choices.map(([, letter, list]) => [letter, listOf(list).map(part => thingOf(part, edition, tools))]))],
		entries: [text],
	};
}

export const equipmentOf = (text, edition, tools) => (edition.year === "2024" ? newEquipment : oldEquipment)(text, edition, tools);

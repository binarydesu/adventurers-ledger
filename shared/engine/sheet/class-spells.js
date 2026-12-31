// The spells that a class can choose from. `listKey` names the list: the key of the class, or the key of a subclass with
// its own spellcasting, such as the Eldritch Knight.
import {entKey} from "../../util.js";
import {handbookOf} from "../core-books.js";

const keyOf = spell => entKey(spell.name, spell.source);

/** The spell list of the data. A subclass caster without a list of its own uses the wizard list of the ruleset. */
function spellList ({idx, ruleset}, classKey, listKey) {
	if (listKey === classKey) return idx.spellsByClass.get(classKey) || [];
	const own = idx.spellsBySubclass.get(listKey) || [];
	return own.length ? own : idx.spellsByClass.get(entKey("wizard", handbookOf(ruleset))) || [];
}

/** The options up to a spell level, by level and name. The sources and the rules year of the character count. */
export function spellOptions (facts, {classKey, listKey, maxLevel}) {
	const {idx, spellGrants, isUsableSpell} = facts;
	// Expanded spell lists (warlock patrons, Divine Soul, 2024 Magical Secrets) of this class.
	const expanded = spellGrants.filter(g => g.kind === "expanded" && g.alwaysPreparedClass === classKey).map(g => idx.spells.get(g.key));
	const options = new Map();
	for (const spell of [...spellList(facts, classKey, listKey), ...expanded]) {
		if (!spell || options.has(keyOf(spell)) || !isUsableSpell(spell)) continue;
		if (spell.level > maxLevel && spell.level !== 0) continue;
		const key = keyOf(spell);
		options.set(key, {value: key, label: spell.name, level: spell.level, source: spell.source, entity: {kind: "spell", key}});
	}
	return [...options.values()].sort((a, b) => a.level - b.level || a.label.localeCompare(b.label));
}

/** The copied spells of a class that are on its list. A spell above the level of the class stays in the book. */
export function copiedSpells (facts, {classKey, listKey}) {
	const {copiedSpells: copies} = facts.char;
	const stored = copies && Object.hasOwn(copies, classKey) ? copies[classKey] : null;
	if (!Array.isArray(stored) || !stored.length) return [];
	const listed = new Set(spellOptions(facts, {classKey, listKey, maxLevel: 9}).filter(o => o.level > 0).map(o => o.value));
	return [...new Set(stored.map(String))].filter(key => listed.has(key));
}

/** The kinds of a grant whose spells count as spells of the class. */
const OF_CLASS = ["expanded", "prepared", "known"];

/** The keys of the whole list of a class at every level, with the spells that count as spells of the class. */
export function wholeSpellList (facts, classKey, listKey) {
	const granted = facts.spellGrants.filter(g => g.alwaysPreparedClass === classKey && OF_CLASS.includes(g.kind));
	return new Set([...spellList(facts, classKey, listKey).map(keyOf), ...granted.map(g => g.key)]);
}

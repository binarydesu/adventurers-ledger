// The favorites of a character: ids such as "attack:<id>", "spell:<key>", "resource:<id>", "item:<entry id>" and
// "skill:<name>". An id without its thing, such as a removed item, stays stored but shows nowhere.

export const FAVORITE_KINDS = ["attack", "skill", "spell", "resource", "item"];
export const FAVORITE_RE = /^(attack|skill|spell|resource|item):[^\u0000-\u001f<>]{1,200}$/;

export const favoriteId = (kind, id) => `${kind}:${id}`;

/** The character with a favorite more or less. */
export function toggleFavorite (char, id) {
	const list = char.favorites || [];
	return {...char, favorites: list.includes(id) ? list.filter(x => x !== id) : [...list, id]};
}

/**
 * The favorites that the character still has, by kind: {attack: [], skill: [], spell: [], resource: [], item: []}.
 * `spellRows` maps a spell key to its row of the Spells tab: {row, block}.
 */
export function favoriteRows (char, sheet, spellRows) {
	const find = {
		attack: id => sheet.attacks.find(a => a.id === id),
		skill: id => (Object.hasOwn(sheet.skills, id) ? {id, ...sheet.skills[id]} : null),
		spell: id => spellRows.get(id),
		resource: id => sheet.resources.find(r => r.id === id),
		item: id => sheet.inventory.find(i => i.id === id),
	};
	const out = Object.fromEntries(FAVORITE_KINDS.map(kind => [kind, []]));
	for (const fav of char.favorites || []) {
		const kind = fav.slice(0, fav.indexOf(":"));
		const found = Object.hasOwn(find, kind) ? find[kind](fav.slice(kind.length + 1)) : null;
		if (found) out[kind].push(found);
	}
	return out;
}

// The favorites: ids such as "form:<monster>" and "companion:<monster>" of a character, and "monster:<monster>" of the
// DM, which the browser stores. The box "Wild Shape" and the tab "Companions" show those of a character.

/** The most favorites of one character, of all kinds together. */
export const MAX_FAVORITES = 60;
/** Up to version 0.11.0, a box "Favorites" had these kinds. A character keeps them, but they show nowhere. */
const OLD_KIND = /^(attack|skill|spell|resource|item):/;
export const FAVORITE_RE = /^(attack|skill|spell|resource|item|form|companion|monster):[^\u0000-\u001f<>]{1,200}$/;

export const favoriteId = (kind, id) => `${kind}:${id}`;

/** The ids of the favorites of one kind, in the order in which the user added them. */
export const favoritesOf = (list, kind) => (list || []).filter(f => f.startsWith(`${kind}:`)).map(f => f.slice(kind.length + 1));

const withoutOld = list => list.filter(f => !OLD_KIND.test(f));

/** Whether no more favorites fit. The old kinds do not count, because nobody can remove them. */
export const isFull = list => withoutOld(list).length >= MAX_FAVORITES;

/** The character with a favorite more or less. The old kinds go only when the new one needs their place. */
export function toggleFavorite (char, id) {
	const list = char.favorites || [];
	if (list.includes(id)) return {...char, favorites: list.filter(x => x !== id)};
	return {...char, favorites: [...(list.length >= MAX_FAVORITES ? withoutOld(list) : list), id]};
}

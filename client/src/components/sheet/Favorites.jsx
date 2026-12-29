// The favorites: the stars of forms, companions and monsters. The rules are in @shared/engine/favorites.js.
import {createContext, useContext, useMemo, useState} from "react";
import {storage} from "../../lib/api.js";
import {useT} from "../../i18n/index.js";
import {Icon} from "../ui.jsx";
import {FAVORITE_RE, MAX_FAVORITES, favoriteId, favoritesOf, isFull, toggleFavorite} from "@shared/engine/favorites.js";

/** {list, toggle} of the open sheet. `toggle` is null in a read-only view, and then no star shows. */
const Favorites = createContext({list: [], toggle: null});

export function FavoritesProvider ({char, change, children}) {
	const value = useMemo(() => ({list: char.favorites || [], toggle: change ? id => change(c => toggleFavorite(c, id)) : null}), [char.favorites, change]);
	return <Favorites.Provider value={value}>{children}</Favorites.Provider>;
}

/** Favorites that belong to the user of this browser and not to a character, for example the monsters of the DM. */
export function BrowserFavorites ({storeKey, children}) {
	const [list, setList] = useState(() => {
		const saved = storage.get(storeKey, []);
		return Array.isArray(saved) ? saved.filter(f => typeof f === "string" && FAVORITE_RE.test(f)).slice(0, MAX_FAVORITES) : [];
	});
	const value = useMemo(() => ({list, toggle: id => {
		const next = list.includes(id) ? list.filter(x => x !== id) : [...list, id];
		storage.set(storeKey, next);
		setList(next);
	}}), [list, storeKey]);
	return <Favorites.Provider value={value}>{children}</Favorites.Provider>;
}

/** The ids of the favorites of one kind. */
export function useFavorites (kind) {
	const {list} = useContext(Favorites);
	return useMemo(() => favoritesOf(list, kind), [list, kind]);
}

export function Star ({kind, id, name}) {
	const t = useT();
	const {list, toggle} = useContext(Favorites);
	if (!toggle) return null;
	const key = favoriteId(kind, id);
	const on = list.includes(key);
	const full = !on && isFull(list);
	const label = full ? t("favorites.full", {max: MAX_FAVORITES}) : t(on ? "favorites.remove" : "favorites.add", {name});
	return <button type="button" className={`fav-star no-print${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} disabled={full}
		onClick={() => toggle(key)}><Icon name="star" size={15} /></button>;
}

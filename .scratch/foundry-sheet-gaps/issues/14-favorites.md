# T14: Favorites (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A player keeps the most used things in one place.

**Build:** Add a star to attacks, spells, resources, items and skills. Show a Favorites box on the Main tab.

**Accept when:**
- A star adds the entry to the box.
- A click in the box does the same as a click in the original list.
- A removed item leaves the box.
- Old characters load, and a backup keeps the favorites.

**Start:** `Sheet.jsx` (Main tab), `SpellsTab.jsx`, `shared/character.js`, `server/backup.js`.

**Data:** No data needed.

**Open questions:** Is T10 enough at first, so that this ticket can wait?

## Comments

2026-12-23:

- Fixed in `shared/engine/favorites.js` and `FavoritesPanel.jsx`. A backup keeps the favorites because they are in the character. A Foundry export does not have them, because an import gives new ids.

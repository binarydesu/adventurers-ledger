# T10: Spell filters and feature search (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** In combat, a player finds all bonus actions and reactions among the spells at once.

**Build:** Add filter chips to the Spells tab and a name search to the Features tab.

**Accept when:**
- The chips Action, Bonus action, Reaction, Concentration and Ritual narrow the spell tables.
- With two time chips on, spells of both times show.
- "Clear" shows all spells again. An empty result shows a message.
- The feature search shows only matching features and opens them.

**Start:** `SpellsTab.jsx`, `shared/engine/spell-list.js` (`castingTimes`), `Sheet.jsx` (`FeaturesTab`).

**Data:** Yes for spells. For features, we could not confirm a field for action, bonus action or reaction in the
main class files. So this slice gives features only a name search.

**Open questions:** Do you want one "My turn" list with attacks, spells and resources later?

## Comments

2026-11-30: The "Actions" box on the Main tab lists spells that cost a bonus action or a reaction (commits `7438741` and `0e06f3d`). It does not add the filter chips of this ticket.

2026-12-23:

- Fixed. The rule is `passesChips` in `spell-list.js`. A filter shows only if it changes the list.
- Decision: no "My turn" list. The "Actions" box and the favorites do that.

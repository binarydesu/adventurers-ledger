# T6: Effects that you switch on and off (L)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A player switches an effect such as Rage or Bless on, and the numbers and rolls follow.

**Build:** First slice: extend custom modifiers with a name, a switch, more than one target, a die or number and
advantage. Show the effects on the Main tab. Add ready-made effects later.

**Accept when:**
- A switched-off effect changes no number.
- A "+1d4" effect on attacks and saves adds the die to these rolls only.
- An effect that ends at a long rest is off after that rest.
- Old custom modifiers load and work as before.

**Start:** `Sheet.jsx` (`MOD_TARGETS`, `SettingsTab`), `evaluate.js` (`customMods`), `shared/dice.js`,
`shared/character.js`.

**Data:** Not needed for player-made effects. Ledger already reads some item bonus fields. For spells such as
Bless, we could not confirm an effect field in the main spell files. The local copy also has Foundry files with
`effects` entries: 83 in `data/spells/foundry.json`. `data/foundry-items.json` has them for 193 items and
18 magic variants. `data/class/foundry.json` has more. We only counted them. Ledger does not load these files
(`server/data/loader.js`, `STATIC_FILES`).

**Open questions:** Only player-made effects, or ready-made ones too? May Ledger read the Foundry files from the
data source of the operator?

## Comments

2026-12-23:

- Fixed. `char.effects` holds the effects and `state.activeEffects` the switches. The rules are in `shared/engine/roll-mods.js`, the box is `EffectsPanel.jsx`.
- Decision: the player makes the effects. The app has no list of ready effects, because it ships no game content.

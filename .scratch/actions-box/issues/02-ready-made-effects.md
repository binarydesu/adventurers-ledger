# Ready-made effects such as Bless and Guidance (M)

**Status:** done

**Category:** enhancement

**Blocked by:** 01

**Value:** A player switches a known effect on with one click and does not forget its bonus in a roll.

**Problem:** The box "Effects" can already add a bonus to rolls and switch it on and off. But the player must make
each effect by hand first, and casting the spell does not switch it on.

**Build:** The active effects stand at the top of the box "Actions", for example "Bless +1d4 attacks, saves". "✕" ends
one. The box "Effects" goes away.

- **List:** "+ Effect" opens a dialog with a search. It offers the ready-made effects, the own effects, and "New
  effect" with the form of today. An effect that needs a choice asks for it, for example the skill for Guidance in the
  2024 rules.
- **Data:** The 5etools data has no field for what an effect changes. A list in the code has the numbers for
  well-known spells, for each rules version where they differ. It has only the name and source of the spell and the
  changes, and no rule text. The dialog offers only spells that the loaded data has.
- **Cast:** After "Cast", a spell of the list has the button "Put it on me". The effect ends when the concentration of
  this character on this spell ends.
- **From others:** A player adds an effect that another character cast with "+ Effect". It ends with "✕" or with a
  rest, because the app does not know the concentration of the other character.
- **Values:** The to-hit value, the saves, the skills and the armor class show an active effect.

**Accept when:**

- Bless from the list adds 1d4 to weapon attacks, spell attacks and saves, and to nothing else.
- The same effect counts only once, also when two players cast it.
- Another concentration spell, or the end of the concentration, ends the own effect.
- An effect from another character stays when the own concentration ends.
- The own effects of today stay and work as before, also from an older backup.
- The DM can switch an effect of a player, as today.
- Without the spell in the data, the list does not offer it.
- It works in all editions.

**Start:** `client/src/components/EffectsPanel.jsx`, `shared/engine/roll-mods.js`, `CONDITION_RULES` in
`shared/engine/curated.js` as a model for the list, `applyCast` in `shared/engine/casting.js`, `validateEffect` in
`shared/character.js`, and `client/src/components/CastDialog.jsx`.

**Not in this ticket:** To put an effect on another character of the party.

## Comments

2026-12-26:

- The owner asked to track effects such as Guidance and Bless, and agreed to the picture. The decisions are in
  `../spec.md`.
- Done. The list is `SPELL_EFFECTS` in `shared/engine/curated.js`, the rules are in `shared/engine/spell-effects.js`, and
  the interface is in `client/src/components/Effects.jsx`. The play state has the new field `spellEffects`.
- An effect that a player adds with "+ Effect" while the character concentrates on this spell counts as the own one.
- An own effect with the name of a ready-made one counts instead of it, so the bonus does not count twice.
- Bane is in the list, but it has no button "Put it on me".
- A long rest ends each effect. A short rest ends all but Foresight, Gift of Alacrity and an effect of the own concentration.
- Not in the list, because the effects cannot express the change: Haste, Aid, Mage Armor, Barkskin, Warding Bond, Enhance
  Ability, Enlarge/Reduce, Magic Weapon, Hex, Hunter's Mark, Slow, Beacon of Hope, and Resistance of the 2024 rules.
- A spell scroll has its own dialog, which has no button "Put it on me". The effect goes on with "+ Effect".
- The damage dice of a weapon do not show the die of Divine Favor. The damage roll counts it.

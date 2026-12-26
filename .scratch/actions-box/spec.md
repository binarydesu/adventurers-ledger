# One box "Actions" on the tab "Main"

**Goal:** A player plays a turn on the tab "Main" and does not change the tab for a spell attack.

Today the attacks have their own box, the box "Actions" has features and quick spells, and the other spells are only
on the tab "Spells". An attack is an action too, so two boxes confuse the player.

## Decisions (2026-12-26)

- There is one box "Actions". The box "Attacks" and the box "Effects" go away. Their parts move into the box
  "Actions".
- The groups stay as they are: action, bonus action, reaction, other. Each group has the parts "Weapons", "Spells" and
  "Features", then the standard actions. A part without a row does not show.
- A spell gets a row of its own if it has an attack roll, a saving throw, damage or healing. All other spells of the
  group are small buttons in the line "More spells".
- The spell slots stand at the top of the box, and a click spends one or gives it back.
- The active effects stand at the top of the box. The bonus shows at the to-hit value and counts in the roll.
- The name stays "effect" in every text. "Buff" is no second name for it.
- The tab "Spells" stays. It is for preparing, reading and the whole list.
- This replaces the decision of 2026-12-23 in `foundry-sheet-gaps/issues/10` against one list for a turn.

## Order

1. `01-one-box-for-attacks-spells-and-actions.md`
2. `02-ready-made-effects.md`

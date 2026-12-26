# The numbers of monsters can repeat or show a gap (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** Each monster has a number of its own, and the numbers of the players tell nothing about a monster that they
do not see.

**Problem:** The app counts the monsters with one name and gives the next number. After the DM removes "Bandit 1", the
next bandit can get the number of another one. The count also has hidden monsters, so the players can see "Bandit 1"
and "Bandit 3".

**Build:** A new monster gets the first number above the highest one that this fight had for this name. Nothing uses
the number of a removed monster again. A number never changes, and the players see the same number as the DM.

**Accept when:**

- Two monsters of a fight never have the same name and number.
- The DM and the players talk about the same monster with the same number.
- The names for the players of an NPC follow the same rule.

**Start:** `numbered` in `shared/initiative.js`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.
- Decision: The players can see a gap, for example "Bandit 1" and "Bandit 3". A gap also comes from a monster that the
  DM removed, so it does not prove that a monster hides. A number that changes when the DM shows a monster would be
  worse, because the DM and the players would then talk about different monsters.

# The numbers of monsters can repeat or show a gap (S)

**Status:** done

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

2026-12-27:

- The initiative has the new field `usedNames`: the names of the monsters that left the list. Only the DM gets it. The end
  of the fight and "Empty the list" clear it. A backup has it.
- Decision: The name for the players and the real name have numbers of their own, as before. With one number for both,
  "Stranger 4" beside three guards would tell the players that the stranger is a guard. The row shows both names.
- Decision: A monster without a number counts as number 1, also when it is gone. "Undo" brings a removed monster back with
  its number. A monster that "Undo" takes away keeps its number used, because the players perhaps saw it.
- Decision: When two pages of the DM add the same name at the same time, the monster that is not on the server yet gets
  the next number. The players know the other one already.

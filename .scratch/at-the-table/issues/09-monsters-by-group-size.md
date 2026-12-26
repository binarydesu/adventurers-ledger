# Monsters that take part only in a large group (S)

**Status:** wontfix

**Category:** enhancement

**Blocked by:** `04-reinforcements.md`

**Value:** One prepared encounter fits when a player is missing or a guest comes.

**Problem:** The DM changes the number of the monsters by hand when the group has another size than planned.

**Build:** A line of monsters has an optional field "Only with at least n characters". The planner counts the line only
when enough characters take part, and shows it pale otherwise.

**Accept when:**

- The difficulty and the initiative count the line only for a group of this size.
- Guests count as characters.
- The DM sees at once why a line does not count.

**Open points:**

1. Is this worth a field in the planner? The DM can also change the number with one click.

**Start:** `fighters` and `parseEncounter` in `shared/encounter-plan.js`, `client/src/components/Encounters.jsx`.

## Comments

2026-12-26:

- The idea comes from a comparison with COMP/CON, the companion app of the game Lancer. Its code has the GPL and this
  repository has the MIT license. Take ideas only, and copy no code, text or picture.

2026-12-26, decision of the owner:

- Nobody will do this. The DM changes the number of monsters with one click, and the planner computes the difficulty
  again at once. A field for the size of the group makes each encounter harder to read and saves little.

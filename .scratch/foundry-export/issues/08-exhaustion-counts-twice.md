# Exhaustion counts twice after the Foundry export (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** An exhausted or a grappled character has the right speed and the right hit points in Foundry.

**Problem:** The file had the speeds and the hit point maximum of the sheet, and the sheet has exhaustion in them.
Foundry then lowers them again. A condition that stops movement made each speed 0 in the file. The file has no
conditions, so the character never got the speed back in Foundry.

**Reproduce:** Export a character of the 2024 rules with a speed of 30 and two levels of exhaustion. Export a character
of the 2014 rules with 50 hit points and four levels of exhaustion. Export a character with the condition "Grappled".

Result: The first file has a speed of 20, and Foundry makes 10 of it. The second file has a maximum of 25, and Foundry
makes 12 of it. The third file has a speed of 0.

**Build:** Write the speeds without exhaustion and without conditions, and the hit point maximum without exhaustion.

**Accept when:**

- The sheet and Foundry have the same speeds and the same hit point maximum at each level of exhaustion, for both
  rulesets.
- A grappled, restrained or paralyzed character has its normal speed in the file.
- A speed of 0 from a custom modifier stays 0. The active effects of the player stay in the speeds.
- An export and an import give the same hit points and the same exhaustion.
- `docs/FOUNDRY.md` describes it.

**Start:** `movement` and `hp` in `shared/foundry.js`, and `computeSpeed` in `shared/engine/evaluate.js`.

## Comments

2026-12-25:

- This finding comes from the work on tickets 03 to 06. Ticket 06 made the third case worse, because the item of the
  species then had 0 too.
- What Foundry does comes from the `dnd5e` source at the tags `release-6.1.1` and `release-5.3.0`. Nobody saw it in a
  running Foundry. Ticket 02 has a step for it.
- The sheet has the new field `speedWhole`, like `hp.whole`. The tests are in `test/unit/foundry-more.test.js`.

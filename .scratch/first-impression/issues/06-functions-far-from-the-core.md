# Decide about the functions far from the core (S)

**Status:** needs-triage
**Category:** enhancement
**Blocked by:** None

**Value:** Each function that stays has a reason, and somebody keeps it working in three editions.

**Problem:** Some functions are far from "build a character and play". Each one needs tests, texts, documents and care
in all editions. A stranger reads the long list as "built because it was possible".

## What

- Decide for each row of the table: keep, hide behind a button for more, or remove.
- The proposal is to decide after the game evening (ticket 06 in `.scratch/release-1-0`), with a note of what the group
  used.
- Write a ticket for each function that changes.

## Acceptance criteria

- [ ] Each row of the table has a decision with a reason.
- [ ] No function that stores data goes away without a way for old characters and parties to load.

## Candidates

| Function | Size or place | Proposal |
|---|---|---|
| Pixel avatar and crest | About 1,400 lines, `components/portrait` and two art files | Keep, no more work on it |
| Generators for names and backstories | `shared/engine/generators.js` | Ask the group |
| Clocks for a danger or a plan | `server/clocks.js` | Ask the group |
| Own roll tables | `server/roll-tables.js` | Ask the group |
| Spell cards for print | Page "Print" | Ask the group |
| Three editions | All of the code | Keep, they share the code |

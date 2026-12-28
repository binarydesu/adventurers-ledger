# Different checks for names (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** A name that one page accepts works on all pages.

**Problem:** `shared/npc.js:31` and `encounter-plan.js:9` accept control characters that `treasury.js:25`,
`clocks.js:7` and `character.js:61` refuse. An NPC can have a name that an encounter then refuses.

**Build:**

- One set of checks for texts in `shared/`.
- A document with such a name still loads. The app cleans the name.

**Accept when:**

- A unit test sends the same names through each check.

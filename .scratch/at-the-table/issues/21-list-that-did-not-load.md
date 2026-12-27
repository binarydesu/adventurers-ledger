# A list of the DM that did not load shows a spinner forever (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The DM knows that a list did not load and can try again.

**Problem:** When the encounters, the NPCs or the roll tables do not load, a message appears for a moment. After that,
the page shows only the spinner.

**Build:** The panel says that the list did not load, with a button "Try again", as the stat block does.

**Accept when:**

- Without a connection, the panel has the message and the button.
- The button works when the connection is back.
- All panels that use the list follow the same rule.

**Start:** `client/src/lib/saved-list.js`, `NoStat` in `client/src/components/MonsterStat.jsx`.

## Comments

2026-12-26:

- This finding comes from the work on the NPCs and on the tools for the table.

2026-12-27:

- A test in `test/e2e/flows.spec.js` showed the error first: no panel had a message.
- Decision: The panel "Prepared loot" uses the same list, so it follows the same rule. Before, the whole panel was
  missing there.
- Decision: The encounters also use the list of the NPCs. When only this list does not load, the panel says "The list
  of the NPCs did not load." with its own "Try again", and shows the encounters.

# The quick build keeps choices of the other rules (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A new character has only options that its party allows.

**Problem:** `client/src/pages/NewCharacter.jsx:65`: select options of the 2024 rules and then a party with the 2014
rules. The fixed options stay, the fields look empty, and "Create" stores options that the party does not allow.

Two late answers can do similar things. This is not proved yet: a late answer for party A replaces the one for party B
(`NewCharacter.jsx:72`), and `client/src/components/GiveItem.jsx:27` can show the items of the character before.

**Build:**

- Reset the fixed options with the party, as line 173 does.
- Ignore an answer that belongs to an older choice. "Create" waits for the answer.

**Accept when:**

- A browser test changes the party after a choice. The new character has no option of the other rules.

## Comments

2026-12-28: The choices go away with a change of the party, and a late answer does not count. "Create" waits for the
rules of the party.

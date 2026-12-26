# Put a spell into a text of an NPC (S)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** `01-copy-a-monster.md`

**Spec:** `.scratch/npcs/spec.md`

**Build:** Each text field of an NPC has a button "Add a spell". It opens a search and puts the spell at the place of
the cursor. In the stat block, the name of the spell is a link that opens the spell.

**Accept when:**

- The search has the spells of the rules version first.
- The link opens the spell in the preview, in the planner and in the initiative.
- A spell that is not in the data any more stays as plain text.
- The field shows the name of the spell in a form that the DM can read and delete.
- The button works with the keyboard and on a phone.

**Start:** `client/src/components/Entries.jsx` (links in texts), the spell search of the builder.

# Put a spell into a text of an NPC (S)

**Status:** done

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

## Comments

2026-12-26:

- Done. The field shows `[Name]`, and the stored text has the tag `{@spell Name|SOURCE}` of 5etools. `insertSpell` in
  `shared/npc-text.js` puts it there. No new stored field.
- The button is at each trait, action, bonus action, reaction and legendary action, and at "Extra" of an attack. The private
  note has none, because it shows no links.
- "First" means the same as in the builder: with the 2024 rules, a spell that a 2024 book has printed again comes last, and
  with the 2014 rules, the spells of the 2024 books come last. They have a label.
- In the stat block of an NPC, a missing spell is no link to a page of 5etools, also when the app knows the address of one.
- A name that a tag cannot hold, for example with "|", goes into the text without a link. The data of version 2.42.0 has no
  such spell.

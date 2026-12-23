# Print view and PDF leave out granted spells (M)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A player sees each spell of the character on each printed sheet and in each export.

**Problem:** Five places collect the spells of a character, and each one does it in its own way:

- the Spells tab (`spellBoxes` in `shared/engine/spell-list.js`, line 131),
- the print view (`client/src/pages/Print.jsx`, line 56),
- the PDF download (`shared/sheet-pdf.js`, line 281),
- the official sheet (`spellsOf` in `shared/sheet-template.js`, line 165),
- the Foundry export (`collectSpells` in `shared/foundry.js`, line 186).

The results differ:

- The print view and the PDF download leave out the spells of a species and the innate spells of a subclass.
- For a character without a caster class, they show no spells at all.
- The official sheet and the Foundry export leave out the spells of items.
- The print view and the official sheet leave out spellbook spells that are not prepared.

**Reproduce:** An own test server with the synthetic fixtures. The print view ran in Chromium with a new client
build. The other four outputs ran the functions of the app on the stored character. Three characters of the 2024
rules:

1. Fighter 3 of the species Oldling (High) with its chosen cantrip, and the "Lamp of Test Light".
2. Priest 3 with the subclass "Dawn", the same species and the same item.
3. Wizard 3 with three spells in the spellbook and one of them prepared.

| Character and spells | Spells tab | Print view | PDF | Official sheet | Foundry |
|---|---|---|---|---|---|
| Fighter: cantrip of the species | yes | **no** | **no** | yes | yes |
| Fighter: spell of the item | yes | **no** | **no** | **no** | **no** |
| Priest: chosen and always prepared (5) | yes | yes | yes | yes | yes |
| Priest: innate spells of the subclass (2) | yes | **no** | **no** | yes | yes |
| Priest: cantrip of the species | yes | **no** | **no** | yes | yes |
| Priest: spell of the item | yes | **no** | **no** | **no** | **no** |
| Wizard: cantrip and prepared spell | yes | yes | yes | yes | yes |
| Wizard: spellbook, not prepared (2) | no (1) | **no** | yes | **no** | yes |

(1) The table of the Spells tab does not list these spells. The spellbook has its own dialog.

**Cause, from the code:** The print view and the PDF read only the spells of the caster classes. They do not read
`sheet.spellcasting.other`, `itemSpells` or `bonusKnown`. They also show nothing when the character has no caster
class. We did not test a spell from `bonusKnown`.

The comment above `spellsOf` shows the intent for the official sheet: it also has the spells from species, feats
and features.

**Build:** The print view and the PDF download list each spell that the character has, with its origin.

**Accept when:**

- For characters 1 and 2, the print view and the PDF list the cantrip of the species.
- For character 2, they also list the innate spells of the subclass.
- A character without a caster class gets a spell part in both, when it has a spell.
- Each spell appears once in each output.
- The spells that are in an output today stay there.
- A unit test covers the PDF, and a browser test covers the print view.

**Open points:**

1. Do the spells of items belong into the print view, the PDF, the official sheet and the Foundry export? Proposal:
   yes for the print view and the PDF, with the name of the item. The official sheet has a limited number of rows.
   For Foundry, check first what an imported item already does (`docs/FOUNDRY.md`, "Not mapped").
2. Do spellbook spells that are not prepared belong into the print view and the official sheet? Proposal: yes for
   the print view, as the PDF already has them. No for the official sheet.
3. Does one function of the engine collect the spells for all outputs? The architecture review proposes this. A
   fix can also change only the print view and the PDF.

**Related:** `.scratch/spell-grants/issues/01-spell-name-without-source.md` describes another reason why a granted
spell can be missing.

**Start:** `client/src/pages/Print.jsx`, `shared/sheet-pdf.js` and `shared/engine/spell-list.js`. The line numbers
are for commit `52891cd`.

## Comments

2026-12-23:

- This ticket comes from an architecture review.
- The probe is not in the repository.
- Done as proposed. `sheetSpells` in `shared/engine/spell-list.js` collects the spells for the print view and the PDF.
- The official sheet stays without the spells of items and without unprepared spells, because it has few rows.
- The Foundry export stays without the spells of items. `docs/FOUNDRY.md` now says so.
- The official sheet and the Foundry export still collect their spells on their own.

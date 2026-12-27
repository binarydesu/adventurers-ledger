# The Foundry export has no use counters (S)

**Status:** done

**Category:** enhancement

**Blocked by:** `.scratch/counters/issues/01-build-the-list.md`. It gives more value after `.scratch/feature-uses/issues/01-counters-from-the-text.md`.

**Value:** A player can spend and recover the uses of a feature in Foundry.

**Problem:** The export writes features as items without `system.uses`. The sheet already computes the maximum, the
spent uses and the rest for many of them. `docs/FOUNDRY.md` lists this under "Not mapped".

**Build:** Write `system.uses` with the maximum, the spent uses and the recovery to the item of the feature. A counter
without an item of its own, such as a class table column, goes to the feature that has the same name. If there is no
such feature, leave it out.

**Accept when:**

- The export of a character with spent uses has the correct maximum, spent uses and recovery.
- The import of this file gives the same spent uses.
- `docs/FOUNDRY.md` describes the mapping.
- A person opened the file in a running Foundry, and a rest there gives the uses back. The document says that nobody
  tested the export in a running Foundry yet, so do this test first.

**Not part of this ticket:** Active effects and activities. The files `foundry-*.json` of the 5etools copy have both in
the format of Foundry, so a later ticket can add them at run time.

**Start:** `shared/foundry.js`, `shared/foundry-import.js` and `computeResources` in `shared/engine/evaluate.js`.

## Comments

2026-12-25:

- The counters move into `shared/engine/counters.js` first. See `.scratch/counters/spec.md`.

2026-12-25:

- The code is ready, with tests in `test/unit/foundry-uses.test.js`. The status stays `ready-for-human`, because a
  person must do the test in a running Foundry.
- The form of `system.uses` and the periods `sr` and `lr` come from the `dnd5e` source at the tags `release-6.1.1` and
  `release-5.3.0`. Nobody saw them work in a running Foundry.
- 700 random characters with real data had 1601 counters. 1490 of them have an item. Sorcery points, focus points and
  ki points make 96 of the other 111, because no feature has their name.
- Decision: a counter without a limit has no uses in the file. Charges of items are not part of this ticket.

Steps for the person, with `dnd5e` 6.1.1 on Foundry v14:

1. Make a level 5 Fighter of the 2024 rules. Spend two uses of Second Wind and the use of Action Surge.
2. Export the character for Foundry VTT.
3. Make an empty actor of type character in Foundry. Open its context menu, select "Import Data" and use the file.
4. Look at the features. Second Wind has 1 of 3 uses. Action Surge has 0 of 1.
5. Take a short rest. Second Wind has 2 of 3 uses. Action Surge has 1 of 1.
6. Spend one more use of Second Wind and the use of Action Surge. Take a long rest. All uses are back.
7. Spend one use of Second Wind. Export the actor from Foundry and load the file in the app. The sheet shows one spent use.
8. Do steps 2 to 6 again with a character that has a free spell from a feature. Cast the spell from its item. One cast
   spends one use.
9. Make a character with Dexterity 14 and a custom modifier of 5 for the initiative. Export and import it as in steps 2
   and 3. Foundry shows an initiative of +7. A roll in a combat adds 7. With one level of exhaustion and the 2024 rules,
   both programs show +5.
10. Do steps 2 to 6 again with a level 5 monk and a level 5 sorcerer that have spent two points. "Monk's Focus" and
    "Font of Magic" have 3 of 5 uses. A short rest gives the points of the monk back, and a long rest those of both.
11. Give a character two Wands of Magic Missiles. Spend two charges of the first one and five charges of the second one.
    Export and import the character. The wands have 5 of 7 and 2 of 7 charges. Take a long rest with a new day. Foundry
    rolls 1d6 + 1 for each wand and gives the charges back.
12. Export this actor from Foundry and load the file in the app. Each wand has the spent charges of Foundry.
13. Give a character a custom modifier of -99 for the speed. Export and import it. Foundry shows a walking speed of 0.
14. Give a character of the 2024 rules two levels of exhaustion and the condition "Grappled". Give a character of the 2014
    rules four levels of exhaustion. Export and import both, each into a world with its rules. The first one has its
    speed minus 10 feet and is not grappled. The second one has half its speed and half its hit point maximum. Set the
    exhaustion to 0. Both have their full speed and their full hit point maximum.
15. Give a character with Strength 10 a Chain Mail and wear it. Export and import it. Foundry shows a walking speed of 20
    feet, as the sheet does, and not 10. In version 6, the special trait that ignores the speed reduction of armor is on.
    Do the same with a dwarf of the 2014 rules. Foundry shows the full speed of 25 feet.
16. If all steps pass, set the status to `done` and correct "Target version" and "Open points" in `docs/FOUNDRY.md`.

2026-12-27:

- Steps 1 to 15 passed in Foundry 14.371 with `dnd5e` 6.1.2, one world for each rules version. The import gave no error
  in the browser console. All measured values are the ones of the steps.
- A script set the exhaustion to 0, made the roll in the combat, and spent the charges for step 12. The rest was done
  with the dialogs of Foundry.
- Not tested: Foundry v13 with `dnd5e` 5.3, and the calendar of `dnd5e`. The export came from the server edition. The
  other editions use the same code.

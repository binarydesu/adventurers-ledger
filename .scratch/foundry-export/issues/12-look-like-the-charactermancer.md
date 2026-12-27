# An exported character looks bare in Foundry (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The character looks and rolls in Foundry like one from the Charactermancer of the module Plutonium.

**Problem:** All items of a kind have the same picture. The texts have no links, no tables and no dice to click. Spells
have no attack, save or damage.

**Build:**

- Choose an icon of Foundry for each item from its data. The code has no list of names from the books.
- Keep the format of the texts, and link to the 5etools website of the user.
- Add a script macro that takes the picture, the text, the activities and the effects of each entry from Plutonium.

**Accept when:**

- Each item has a picture, and an installed Foundry has all of them.
- The texts link only to the website that the user chose as the source of the rules data.
- The macro keeps the values of the character, and no total counts twice.
- A person ran the macro in a running Foundry with Plutonium.

**Start:** `shared/foundry.js`, `shared/foundry-text.js`, `shared/foundry-pictures.js` and
`client/src/foundry/plutonium-macro.js`.

## Comments

2026-12-27:

- The code is ready, with tests in `test/unit/foundry-look.test.js`. The macro runs there with stand-ins for Foundry and
  Plutonium. What Plutonium does comes from reading its version 2.21.0.

Steps for the person, with Foundry v14, `dnd5e` 6.1 and Plutonium:

1. Make a level 5 wizard and a level 5 paladin with a shield and a bag with contents. Prepare spells, spend some uses,
   and write a note to an item. Use a 5etools website as the source.
2. Export both. Import each file into a new character. All items have a picture. A link in a text opens the website. A
   click on dice in a text rolls them.
3. Write down the armor class, the hit points, the speeds, the scores, the saves and the initiative.
4. Copy the macro from the export dialog into a script macro, and run it. It asks for the character, and names the
   entries that it did not find.
5. Compare the values with step 3. They are the same.
6. The spells have the pictures and the texts of Plutonium. An attack spell and a spell with a save roll in the chat.
7. Prepared spells, spent uses, quantities, the contents of the bag and the note are as before.
8. Run the macro again. Nothing changes.
9. Export the actor from Foundry and load the file in the app. The character is the same.
10. If all steps pass, set the status to `done` and correct "Open points" in `docs/FOUNDRY.md`.

2026-12-27, test in Foundry 14.371 with `dnd5e` 6.1.2 and Plutonium 2.21.0, one world for each rules version:

- Steps 1 to 9 passed with 17 characters. A script made the import and compared the values. A player without the rights
  of the DM ran the macro and chose the character in the dialog.
- The test found these mistakes, and they are corrected:
  - All skills used Dexterity, because the file did not name the ability of a skill.
  - Half the proficiency bonus, auras and own modifiers were not in the skills and saves.
  - Foundry did not know a proficiency with only some weapons.
  - A worn thing of the type "loot" lost "equipped" and "attuned".
  - The macro gave a bag, a tinderbox and clothes the state "equipped", and left a rage turned on.
- Not tested: homebrew, the pictures that Plutonium loads from the internet, and Foundry v13.

# NPCs of the DM

**Status:** ready-for-agent

The words **NPC**, **DM**, **Encounter** and **Edition** have the meaning of `GLOSSARY.md`. The reasons for the store
of its own and for the full copy are in `docs/adr/0004-npcs-are-not-homebrew.md`.

## Problem

A DM can put only monsters of the game data into an encounter. For an own figure, the initiative has a line with a
name, an initiative, hit points and an armor class. This line has no attacks and is gone after the fight. The other
way is a homebrew file. The DM writes it outside the app, and all players can look it up.

## Solution

The page "Prepare" gets a list "NPCs". The DM copies a monster or starts with an empty form, changes the values and
sees the stat block at once. After that, the NPC works like a monster in the planner and in the initiative. The
players see only what they see of a monster.

## User stories

1. As a DM, I want to copy a monster and change it, so that I have an own figure in a minute.
2. As a DM, I want to start from an empty form, so that I can build a figure that no book has.
3. As a DM, I want to see the finished stat block while I type, so that I find mistakes at once.
4. As a DM, I want the same NPCs in each of my parties, so that a figure can come back in the next campaign.
5. As a DM, I want a private note on an NPC, so that its goal and its secret stand beside its values.
6. As a DM, I want to copy an NPC, so that I can make a second one that is a little different.
7. As a DM, I want to put an NPC into an encounter, so that the planner counts it in the difficulty.
8. As a DM, I want to put an NPC straight into the initiative, so that I can use it without a plan.
9. As a DM, I want to open the stat block of an NPC in the initiative, so that I read its attacks in the fight.
10. As a DM, I want fields for the attack bonus, the reach and the damage, so that I do not write the sentence myself.
11. As a DM, I want a field for the rest of an attack, so that a condition or a second effect is not lost.
12. As a DM, I want saves, skills and passive Perception from the scores, so that I do not compute them.
13. As a DM, I want to overwrite a computed value and take it back, so that the app helps and does not stop me.
14. As a DM, I want to put a spell into a text as a link, so that I can read it in the fight.
15. As a DM, I want a second name for the players, so that the initiative does not give a secret away.
16. As a DM, I want to show the real name during a fight, so that the surprise works at the table.
17. As a DM, I want a picture of a monster on an NPC, so that the players know who it is.
18. As a DM, I want to choose a target challenge rating, so that a figure fits a stronger or a weaker group.
19. As a DM, I want to see old and new values side by side, so that I take only what I want.
20. As a DM, I want a warning before I delete an NPC that an encounter has, so that I do not break my preparation.
21. As a DM, I want my NPCs in the backup, so that they are safe.
22. As a DM with a phone, I want to change an NPC there, so that I can prepare on the way.
23. As a player, I want to see an NPC in the initiative like any other figure, so that nothing gives it away.
24. As a DM, I want to give an NPC a sidekick class and a level, so that it can travel with the party.
25. As a DM, I want the app to compute a new level of a sidekick, so that I do not change ten values by hand.
26. As a DM, I want a hint when a sidekick is behind the party, so that I do not forget its level.
27. As a DM, I want to share a sidekick with a player, so that I have one figure less to run.
28. As a player, I want to see the stat block of a shared sidekick and change its hit points, so that I can play it.

## Decisions

**Ownership and storage**

- An NPC belongs to a DM and is there in each party where this person is the DM. No other user can read it, also not
  an admin in the app.
- Each NPC has a version number, as an encounter has. A second tab with an old state gets a message and does not
  overwrite.
- There are limits for the number of NPCs of a DM (200) and for the texts of one NPC (the limits of a stat block).
- The NPCs are in the backup of the server and in the file of "Save all to a file". Old files load as before.
- In the static edition and in the hosted edition, a player at the table can call none of the routes for NPCs.

**Values**

- An NPC has its own rules version. A copy takes it from the monster, and an empty form takes it from the party. An
  NPC works in each party. A label shows when the versions differ. The app converts nothing.
- The field names follow the 5etools format, so that a later export is easy. The same function that builds the stat
  block of a monster builds the one of an NPC.
- An attack has fields for the kind, the bonus, the reach or range, up to three parts of damage with their types, and
  a field "Extra" for the text after the damage. The app writes the sentence in the form of the rules version.
- A copy reads the attacks into these fields. An attack that does not fit stays free text. With the data of version
  2.42.0, about 95 of 100 attacks with an attack roll fit, and about a third of all have extra text.
- The app computes saves, skills, passive Perception and the initiative from the scores and the challenge rating. An
  overwritten value has a mark and a way back. A copy starts with the values of the book, and they count as
  overwritten when they differ from the computed ones.

**In the fight**

- An encounter and a combatant name an NPC by its id, in a field of its own beside the key of a monster. The stored
  word `npc` for the kind of a combatant means each figure without a player. It is older than the term NPC and stays.
- The hit points, the armor class and the initiative of a combatant are a copy. A later change of the NPC does not
  change them. The stat block shows the new state.
- The name for the players is optional. The app puts it in the place of the name before an answer leaves for a player.
  "Show the real name" counts for one fight.
- A deleted NPC stays in an encounter with its name and its challenge rating and the label "deleted". It still counts
  for the difficulty. It does not go to the initiative.

**Target challenge rating**

- The values come from the monsters in the data of the operator, for the rules version of the NPC. The table
  `msbcr.json` of 5etools does not fit: at challenge rating 3 it has 101 to 115 hit points, and the monsters have
  about 60 on average.
- The app multiplies a value of the NPC by the ratio of the averages of both challenge ratings. For an empty form, it
  suggests the average itself.
- The app changes hit points, armor class, attack bonus, damage, save DC and the proficiency bonus. It lists numbers
  in free text for the DM and does not change them.

**Sidekicks**

- A sidekick is an NPC with one of the sidekick classes of the data and a level. The app reads the classes and their
  features from the data and has no text or table of them.
- The app uses only the rules with sidekick classes. The older rules with a fixed table for each level are not a part
  of this. The classes have the label of the 2014 rules and also work in a party with the 2024 rules.
- The base can be any NPC. With a challenge rating above 1/2, the app warns and does not stop the DM.
- A new level changes hit points, proficiency bonus, attack bonuses, save DCs and features. The DM chooses skills,
  saves, the role, ability scores and spells. The DM sees old and new values before the change.
- The level does not rise by itself. When the average level of the party is higher, the app says so and offers the
  step.
- The DM can share a sidekick with one player or with the whole party. They then see the stat block and change the hit
  points. Only the DM builds it and gives it levels. The private note never goes to a player.
- The planner counts a sidekick as a character of its level. In the initiative, the players see the hit points of a
  shared sidekick.

## Tests

- The main seam is the HTTP API, as for encounters. The static edition and the hosted edition run the same code, so
  one test there covers the rules of all editions.
- Pure functions have unit tests: the check of an NPC, the attacks in both directions, the computed values and the
  target challenge rating.
- Each ticket has one way through the browser, and its dialogs are in the walk of the phone pages.
- A test makes sure that no answer and no live event for a player has an NPC, its note or its real name. The table of
  the static edition has the same test.
- Tests use only the synthetic fixtures. A check with real data goes into the tests that need `FIVETOOLS_DIR`.

## Not in this work

- Persons without a stat block. The notes of a party have them.
- NPCs as companions of a character. A stat block that the DM shows to the players, except for a shared sidekick.
- Death saves, feats and own equipment of a sidekick.
- A real choice of spells with slots.
- An upload of pictures.
- The export of a single NPC and the import from another DM.
- Templates with roles such as "Leader".

## Order

- Step 1: tickets 01 to 03. The DM copies a monster, changes it and uses it in a fight.
- Step 2: tickets 04 and 05. The empty form with computed values, and spells in texts.
- Step 3: tickets 06 and 07. The name for the players and the picture.
- Step 4: tickets 09 to 13. Sidekicks.
- Step 5: ticket 08. The target challenge rating.

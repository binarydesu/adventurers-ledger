# Decisions of the owner

This page has the small decisions that still count, one line for each. A decision that is hard to change has its own
document with the reasons in [adr](adr). Ask the owner before you change something that contradicts this page.

Up to version 0.10.1, the reasons were in the tickets in the folder `.scratch`. They are in the history of the
repository.

## Project

- The project says openly how it uses AI. The history of the commits stays as it is.
- The static edition, the page of a 5etools site, is the most important one. The hosted edition and the server edition are
  extras ([ADR 0006](adr/0006-other-editions-are-extras.md)).
- The static edition is a prototype until two real game evenings without lost data.
- The hosted edition is a prototype until a test of its own. Version 1.0 does not wait for this test.
- Free rules (SRD) under the license CC BY 4.0 may be in the repository, only for the demo of the hosted edition. All other
  content of the books stays out, also in tests.
- A hosted build has no demo, so that nobody has the free rules twice. Only the public page of this project has it.
- A character of the demo works in the app with the full data.
- There is at most one release in two weeks. Lost data and security problems are the exception.
- Version 1.0 is complete: new functions still come before it. The stop for new functions comes after 1.0. See
  [VERSIONS.md](VERSIONS.md).
- The game evenings before 1.0 use the static edition, as a page of a 5etools site. There are two, at least one week apart,
  with an update of the page between them, and one practice of the change of the browser of the DM.
- The static edition has no character editor and no crest editor for now. It has an own picture or the initials. Drawings
  that a character already has stay. The code of the editors stays for the other editions.
- New extras far from the core wait until after these game evenings. What was planned before 2027-01-01 stays in, also the
  use of more parts of the 5etools site.
- From the first game evening on, the players use a fixed state of the app, not each new state of `main`.
- Long parts and parts that are hard to read get a rewrite, also before 1.0. The owner agrees to the plan first.
- The app must work well and look right on all devices, so on a computer, a tablet and a phone, and in all common
  browsers. This is a goal for each change. [FEATURES.md](FEATURES.md#what-version-1-promises) says what is tested.
- Partner content and homebrew in the 5etools format must always work, now and in each later version. They count as much
  as the official books.
- The app supports the 2014 rules as fully as the 2024 rules, also with partner content and homebrew. A change that depends
  on the rules needs tests for both versions.
- `npm run test:realdata` must pass before each release. It never runs on GitHub, because it needs a 5etools copy.
- The export to Foundry VTT supports version 14 only.
- The zip of the static edition has no script that changes the 5etools site. The project publishes no image of a 5etools
  site.

## Rules engine

- When a new version changes the id of a decision, the engine does not move old answers. The player answers again. An
  old answer stays stored and has no effect.
- A character gets a feature of a subclass at its own level, if it has the subclass by then. A feature from before the
  choice gives a warning.
- The spells of items do not count for the prerequisite of a feat. A warning tells the player what to do.
- The player adds resistances and immunities by hand if no rule of the data gives them always.
- The values of counters come from the text of the rules, not from the files for Foundry VTT. The tests
  with real data compare the counters with these files.
- A counter with more spent uses than its maximum has 0 uses left. The stored value stays until somebody changes the
  counter or rests.
- The app never gives ammunition back after a fight.
- Damage at 0 hit points marks one failed death save. The player marks the second one after a critical hit.

## Character sheet

- There is one box "Actions" for a turn, with the groups action, bonus action, reaction and other. The tab "Spells" is
  for preparing and reading.
- The box "Actions" hides nothing. A line without a check mark in "Choose actions" is a small button below its group.
- Effects and conditions stand in the line "On you", because they change values on every tab. Red is bad for the
  character, green is good, and orange is neither.
- There is no box "Favorites", because the box "Actions" has the same rows. Only forms, companions and the monsters of
  the DM have a star.
- The name is "effect" in every text. "Buff" is not a second name for it.
- "Ignore conditions" counts for one roll.
- The name of a weapon mastery in the row of an attack is plain text, not a button with a frame. A click opens the rule.
- A mark of a weapon mastery, such as Vex, is a reminder with the attacker and the end. It stands in a group "Effects", apart
  from the conditions. Topple uses the condition Prone.
- The pick of an armor model is a part of the play state. It is no open decision.
- The inventory has no groups for equipped and other items, because a click on the shield would move its row away. Only bags
  are groups.

- A change of something that exists saves itself. Only a new thing, such as an own item or an NPC, has one button to confirm
  it.

- The lists of items, monsters and NPC spells start with a filter for the rules version. It is a default and blocks
  nothing. It uses the rule of the shop: the 2024 rules leave out what has a newer print, and the 2014 rules have nothing
  from a book of the 2024 rules. An entry that neither version takes shows under both.

## Own items

- The dialog first asks what the item is. A template from the data is optional, and the form has the last word.
- The rules of an item count while it is equipped, and attuned if it needs that.
- The engine turns these rules into the fields that an item of the data has. So all calculations have one way.

## Party and initiative

- The DM cannot apply a rest or a new level without the player.
- An NPC belongs to a DM and is there in each party of this DM. No other user can read it, also not an admin in the app.
- The app converts no NPC between the rules versions. A label shows when the versions differ.
- There are no templates with roles for NPCs. The DM selects a target challenge rating and takes the values that fit.
- The hit points, the armor class and the initiative of a figure in a fight are a copy. A later change of the NPC does
  not change them.
- The players can see a gap in the numbers of monsters. A number never changes, because the DM and the players would
  then talk about different monsters.
- The name for the players and the real name have numbers of their own. One number for both would tell the players what
  the stranger is.
- The backup file of the editions without a server has the running fight, but no id of a character of a player. A player
  is there with only the name, and the name finds the row again when the player joins.
- A value that changed here without a connection and also on the server waits. The DM selects which one counts.
- The size of the group does not change the number of monsters by itself.
- The DM switches weapon mastery on or off for the whole party, not for one character. The default is on.

## Pages without a server

- With a connection, the page always comes from the web server first. A fault in the service worker then cannot keep an
  old version.
- The characters stay in the database of the browser. In a 5etools site, the storage of the site gets only a copy: "Load
  State from File" replaces that storage without a question.
- The invite link has the settings of the party and the names of the homebrew, not the homebrew files. A file is too long
  for a link. The app loads the files from the homebrew repository after one click.
- The app has no login for a cloud service. A folder that a cloud program copies does the same in Chrome and Edge.
- The app asks for a new file 7 days after the first change that no file has. In Safari without an app icon, it asks after
  one day, because Safari can delete the data of a page after 7 days.
- The app does not store the finished rules data when a file did not load or when broken homebrew stayed out.

## Builder and level-up

- The builder keeps its own way: a character is a list of decisions, and the app computes the rest.
- 2014 rules: a fixed skill or tool from two places opens a decision for another one. The 2024 rules have no such rule, so
  the app only shows a note.
- The hit points of a level are the average or a roll. There is no maximum for each level and no own formula.
- A number in the rules is a limit: the player cannot select more spells, skills or options than the rules give. A missing
  requirement is only a warning, because the DM can allow an exception.
- A missing requirement for a second class is a warning. It does not stop the player.
- A missing prerequisite of a feat or an option is a warning too. What the data does not have and what the app cannot
  check gives no warning, because a wrong warning is worse than a missing one.

## Play on the sheet

- In a Wild Shape form, the whole sheet has the values of the form, not only a box beside it. Items merge with the form and
  do not count. The ability scores Intelligence, Wisdom and Charisma keep what items give.
- There are three rules for the damage of a critical hit and no more: the one of the books, Perkins (one set of the dice counts
  as its highest number) and double everything. The books are the default. The DM chooses for the whole party, also for the
  monsters. More dice that only a critical hit has, such as Brutal Critical, roll once under each rule.
- An effect whose time is over ends by itself, and "On again" brings it back. The app does not ask before.
- What lasts longer than 1 minute has no duration, because nobody counts so many turns. A rest ends it.
- A state that the player can extend each turn, such as the rage of the 2024 rules, does not end by itself.
- Cover is a switch of the player, because the app does not know the map. A rest ends it. Total cover is no switch, because
  no attack can target the character.
- Coins have weight. Who carries more than the capacity gets a mark, and the speed stays, because the DM decides how strict
  the table is. The variant "Encumbrance" of the 2014 rules changes the speed and the rolls. The 2024 rules do not have it.
- The app shows how far a character jumps. It does not count the feet of movement in a turn.

## The static edition and the 5etools site

- The static edition uses the filter and the texts of the 5etools site, so that nobody maintains them twice. The hosted edition
  and the server edition keep the filter and the texts of the Ledger.
- Some parts stay with the Ledger also there: the texts with the values of the character, the initiative, the ability scores,
  and the filters of lists that the site does not have, such as weapon masteries and the search for homebrew.

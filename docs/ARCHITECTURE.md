# Architecture

Adventurer's Ledger has four layers. Each layer has one task, and the rules engine has no dependency on
the other layers.

```
5etools data (folder or URL)
        |
  [1] Data layer (server/data)      load, cache, resolve _copy/_mod/_versions, merge homebrew
        |   compendium (one JSON bundle, gzip + ETag)
  [2] Rules engine (shared/engine)  character = decisions only -> evaluate() -> sheet + open decisions
        |
  [3] Server (server)               accounts, storage, parties, live updates, dice, initiative, images
        |
  [4] Client (client)               React web app: roster, builder, sheet, party, initiative, print
```

## 1. Data layer

- `loader.js` reads files from a folder or over HTTP. HTTP mode uses an on-disk cache, conditional
  requests (ETag and Last-Modified), at most four parallel requests and back-off on HTTP 429 and 5xx.
- `copy.js` re-implements the 5etools inheritance rules (`_copy`, `_mod`, `_versions`).
- `compendium.js` merges all files into one normalized bundle for the client. It adds source metadata,
  edition markers (2014 or 2024) and a monster index for the initiative tracker.
- `shared/engine/data-check.js` checks every entry at the end of the build, before the engine reads it. It has one
  table with the form of each field (`data-check/fields.js`). A value with a clear meaning is repaired. A value that
  the engine cannot read is taken out, and the entry keeps a note in `_check`. The build returns a report for the
  5etools data and for each homebrew file. If 5etools adds a field or changes a form, add it to this table.
  `npm run test:realdata` fails until the table knows it.
- `shared/engine/core-values.js` asks whether the engine still finds the values that a sheet needs, such as spell slots.
  It counts how many official entries of a kind have the value, for each rules version. When there are much fewer than
  usual, the bundle has the name in `meta.missing`, and the client shows it above each page. When the engine reads a new
  field, add a check there and a text `data.missing.<name>`.
- If new 5etools data has less than half of the entries of a list, the server keeps the previous bundle.
- `shared/monster-stat.js` makes one small stat block for each monster (companion cards, Wild Shape forms). It copies only known fields and cuts every text to a size limit. It also makes the stat block of an NPC, on the server and in the browser. The server sends one stat block per request (`/api/data/monster`), never all of them. It also makes one short row for each monster. The monster browser gets all rows in one compressed answer (`/api/data/monsters?list=1`) and filters them in the browser.
- `monsterListAnswer` in `server/data/monster-stat.js` makes the list for the monster browser: one short row for each monster, and beside it the numbers and words of the filters. Each word stands in the answer once, and the monsters name its number.
- `game-tables.js` reads the tables of the encounter planner and the loot generator from the books and from `loot.json`:
  experience points, encounter budgets, treasure. It finds a table by its caption. The repository has no copy of the
  numbers. A table that is missing is null. The client then shows only the benchmark, or no loot suggestions.
- `build-process.js` runs the build in a separate process with memory and time limits. Homebrew that breaks
  a build goes into quarantine, and the server keeps the previous bundle.

## 2. Rules engine

The engine is plain JavaScript without framework or server code. It runs in the browser, in Node.js and in tests.

- A character stores only decisions: species, background, class levels, ability score method and values,
  and the answers to choices (`choices`) and option pools (`pools`). Nothing derived is stored.
- `evaluate(character, index)` computes the complete sheet. It also returns the list of open decisions.
  Each decision has a stable id, a type and its valid options. A note of the data check becomes a warning.
- `evaluate.js` has only the order of the steps: species, background, class levels, feats and optional features, items,
  ability scores, proficiencies, sheet. Feats and optional features can give more of each other, so the engine reads them
  in rounds. The order counts, because a step can offer only what the steps before it have given.
- `collect/` has the steps and the collectors. A collector owns one part of what the character has, for example
  `DecisionList`, `Proficiencies`, `Increases`, `GrantedSpells` or `LastingValues`. `collectors.js` makes all of them.
  `rules.js` has what never changes during an evaluation. `species.js`, `background.js`, `class-levels.js`, `feats.js` and
  `optional-features.js` read the data and fill the collectors. `grants.js` reads the fields that all kinds of entries share.
- `sheet/` computes the values. `buildSheet` gets the collected values as `Facts`. It knows the collectors only through them.
- `decisions.js` is the only module that writes the answers to Choices and Pools: `answer`, `pick`, `fill` and `open`.
  The builder and the random character still set the ability scores and the level list themselves.
  `answer`, `pick` and `fill` run `evaluate` themselves and return the next character with a fresh result. `open` reads a result.
- The builder, the level-up dialog and the randomizer all work on this list of decisions.
  A new rule in the engine therefore appears in every part of the interface without extra code.
- `text-grants.js` reads what an optional feature gives only in its text, such as "You have proficiency in the Stealth
  skill". It knows whole sentences with a fixed form. A field of the data always counts before the text.
- `fixed-values.js` reads what the text of a feature of a class or a subclass always gives. It finds out what a sentence
  depends on, and `sentence-values.js` reads the value of the sentence. They read only resistances, immunities, senses, speeds, hit points for each level and
  formulas for the armor class. A value after an action, a time, a state or a choice gives nothing. For hit points and
  armor class, the text wins over a row of `curated.js`. `text-effects.js` has the sentences for bonuses to initiative,
  saving throws and armor class. Feats, traits and options use the same readers.
- Homebrew says the same values in many other words. `value-wording.js` changes such words to the words of the books, and
  `proficiency-wording.js` does this for proficiencies. The readers know only the words of the books. `value-clauses.js`
  splits a sentence with several values into one sentence for each value.
- `item-values.js` brings the text of an item into the form of a feature, and the same readers find its values. The words
  "While wearing this cloak" stand for an item in use, so the values count only for an active item. `addItemValues` in
  `collect/inventory.js` adds them. A field of the data counts first. A choice in the text of an item stays text.
- `item-limits.js` looks at the fields of an item with a bonus, such as `bonusAc`. If each sentence about the bonus gives it
  only for a time, against something or for one roll, the field does not count, and the sheet has a note with the condition.
- `spell-growth.js` reads how the dice of a spell grow with a higher slot, when the data has no tag for it. `casting.js` asks
  it first and then reads the tags. Words that do not say which dice grow give nothing. In a list of options, the dice of each
  option grow.
- `only-text.js` finds the values that stand only in the text of a feature. It calculates the character with and without
  the feature. A value that `promises.js` finds in the text, and that changes nothing on the sheet, is only text. The tab
  "Features" does this work in small steps after it is on the screen.
- `text-numbers.js` calculates the formulas in a text, such as "8 plus your Wisdom modifier and Proficiency Bonus". The
  words stay, and the number stands behind them. A formula with an unknown part gets no number. The rows of the actions
  show the save DC, the healing, the temporary hit points and the damage from the same module.
- `hit-damage.js` reads the extra damage of a hit, such as "an extra 1d8 radiant damage", and the dice with a name of their
  own, such as "Superiority Die". The player knows when the damage counts, so it changes no attack. `sheet.hitDamage` has it
  for the rows below the attacks. Damage that a companion or another creature deals is not in it.
- `moment-bonuses.js` reads the bonuses that count only for a moment or under a condition, such as "+2 to AC until the end of
  your turn". They change no number. `sheet/moment-notes.js` writes them into `sheet.rollNotes`, and leaves out each value
  that the sheet already has from the same feature.
- `weapon-bonus.js` reads the bonus that a feature gives to one weapon, such as "the weapon gains a +1 bonus to attack and
  damage rolls". The sheet does not know which weapon it is. `collect/states.js` makes a switch from it, with an option for
  each weapon. Of several such bonuses for one weapon, only the best one counts.
- `companion-notes.js` reads what a feature gives to a companion. The sheet does not know which companion it is for, so it
  changes no stat block. `sheet.companionNotes` has the sentences for the tab "Companions".
- `named-options.js` finds the named options of a text, such as "choose one of the following options" with a list. `chooseNamedOptions`
  in `collect/trait-choices.js` makes a Decision of them. A picked option is a feature with the name of the option, so all
  readers work on it. The readers of the feature itself do not get the texts of the options (`ownEntries`).
- `text-spells.js` reads the spells that a feature gives only in its text, such as "You can cast the haste spell without
  expending a spell slot", and the picks from the spellbook. The field `additionalSpells` of the data comes first.
  `GrantedSpells.addFromTexts` adds the rest. `withFeatureCounters` in `counters.js` ties such a cast to the counter of its
  feature. A cast without a counter stays text, because only the text says when the character can do it.
- `text-proficiencies.js` reads the proficiencies and the Expertise that a class feature gives in its text. A choice in
  the text, such as "one skill of your choice", becomes a Choice of the builder. `Grants` counts them after all fields.
- A subclass feature can name other features, and these can name more. `collect/subclass-features.js` follows the
  references to the end.
  Such a feature is `nested`. When the text binds it to a form or a pick, it has a `state` and changes no number.
- `modes.js` has the Modes of features, for example the model of an armor. A Mode is play state: `state.modes` has the
  value for each id. The options come from the data. The sheet applies only the option in use, and a Mode never opens a
  Decision. `sheet.modes` has the Modes of the character. `sheet.idleCounters` has the counters of the options that are
  not in use, so that a rest gives their uses back.
- `text-states.js` reads the states of a feature, such as a rage, with their values, their options and the rest that ends
  them. `state-words.js` has the words around a value, `state-sentence.js` reads the values of a sentence, and
  `state-picks.js` reads what the player picks. `text-rolls.js` reads what a text says about rolls: advantage, the lowest roll and repeated rolls.
  `roll-hints.js` reads the advantage that counts only for a moment or under a condition, and it always gives a note.
  Advantage without a condition goes to `sheet.rollMods`, and the rest goes to `sheet.rollNotes` for the player. `collect/states.js` makes one switch for each state, and the
  play state keeps them in `state.modes` with the ids `state-…` and `pick-…`. `sheet.states` has the switches. A sentence
  with a condition that the app cannot check gives no value.
- `moment-bonuses.js` and `moment-values.js` read what counts only for a moment: the first one bonuses with a number, the
  second one all other values, such as a resistance, a speed or extra damage. They keep the words of the condition.
  `sheet/moment-notes.js` adds them to `sheet.rollNotes`, but only when no other reader has the value of this feature.
- `moment-amounts.js` reads the hit points and the damage that a text gives at a moment, such as "temporary hit points equal
  to your Charisma modifier + your warlock level". `sheet/amount-notes.js` adds the amount of this character to
  `sheet.rollNotes`. What the rows of the actions or the damage of the hits show gets no note.
- `moment-saves.js` reads the saving throws that a text makes others roll, with the DC of this character. `sheet/save-notes.js`
  adds them to `sheet.rollNotes`. A row of the actions that shows the DC gets no note. A feature without a DC of its own, such as
  a maneuver, has the one that another feature gives for its class.
- `word-values.js` reads the abilities that a text gives in words only, such as "see normally in darkness" or "understand all
  spoken languages". `roll-extras.js` reads what a text adds to the dice of a roll. `sheet/word-notes.js` adds both to `sheet.rollNotes`.
- `later-dice.js` reads a larger die that a later feature gives to an earlier one. The notes and the effects of spells then
  have the larger die. `more-uses.js` reads the additional uses that a feature or a worn item gives to another feature.
- `item-stock.js` reads what an item holds until it is used up, such as the uses of a healer's kit. `item-uses.js` takes it
  only if the item has no other limit. `uses/item-charges.js` reads the charges that stand in two sentences, also for an item
  that a feature makes, such as an infusion.
- `item-score-picks.js` reads the ability scores that only the text of a worn item gives. If the player chooses the score, it
  makes a Mode with the id `item:<entry>:increase` or `item:<entry>:decrease`.
- `spell-hit-dice.js` reads the Hit Dice that a spell lets the caster roll. `spell-list-picks.js` reads the spells that a
  feature lets the player learn from the list of another class, from names in the text or from one school of magic.
- `infused-items.js` puts the text of an infusion into the words of a state. The infusion is then a switch on the sheet,
  because the sheet cannot know which item has it. `free-book-spells.js` reads the spells that a feature adds to a spellbook for free.
- `cast-levels.js` reads the level at which a feature or an item casts a spell. `spell-amounts.js` reads the amounts of a
  spell that have no dice, such as "70 hit points".
- `spell-holders.js` finds the items that hold one spell of choice, besides the spell scrolls. The text can name the classes. The entry of the inventory has
  the spell (`entry.spell`), and the character casts it like the other spells of its items.
- `attack-boosts.js` reads what changes only some attacks: a lower attack roll for more damage, and one better weapon.
  `sheet/attacks.js` computes the rows once, finds the rows that fit the words, and then computes these rows again.
- `favored.js` reads the favored enemies and terrains of a ranger. `collect/favored-picks.js` makes the Decisions, and the
  notes for the rolls name what the player chose.
- `spell-effects.js` has the effects of spells on a character. The table `SPELL_EFFECTS` in `curated.js` counts first.
  `spell-values.js` reads any other spell with the reader of the states. `spell-sentences.js` has the forms of a sentence that only
  spells have, such as "your speed is halved".
- `text-uses.js` reads how often a character can use a feature, when only the text says it. The folder `uses` has the
  sentences. `wording.js` changes the words of homebrew to the words of the books, the rules know only these, and
  `read-part.js` puts the sentences of a text together. A text that is not clear gives no counter. It also reads pools of dice, and features with several named parts that each have their own uses.
  `uses/table-pools.js` reads the pools whose number stands in a table of the text or of the class.
  Each of these parts has a counter with its name at the end of the id.
- `item-weapon-text.js` finds the weapon that an item is by its text alone, such as "this +1 dagger". The item then has the values of this weapon.
- `item-uses.js` reads how often a character can use an item, such as "until the next dawn". The id of such a counter is
  the id of the charges, then `#` and the name of the part. The spells of an item with a number of uses for each day or
  rest have a counter too, from the field `attachedSpells`.
- `counters.js` has all sources of the counters, such as rages and the charges of a wand. `buildCounters` gets plain
  values and returns the list for `sheet.resources`. `counterOwner` says what the id of a counter belongs to. ADR 0003
  tells why these ids must stay the same. The module also says how many uses are left, and it is the only one that
  changes the spent uses in a play state: by hand, for a cast, after a rest and with a new day. `rest.js` leads the
  rest, and `casting.js` leads the cast. A granted spell with a free use names its counter, and `countersNamed` finds the
  counter that a feature or a spell names. Two origins of one spell have two counters, and a list of spells that
  shares its uses has one.
- `shared/variants.js` has the kinds and values of the variants of the rules that a party can play. `evaluate` gets them as
  `sourcePolicy.variants`. `skills.js`, `proficiency.js`, `more-abilities.js`, `rest.js` and `spell-points.js` have the rules.
- `mastery-rules.js` reads the values of a weapon mastery from its text: the damage on a miss, the saving throw and the end
  of an effect that lasts. A text that is not clear gives no value. `weapon-mastery.js` has the choices of the player.
  `areMasteriesOff` says if the variant of the party switches them off. `shared/mastery-marks.js` changes the marks of a character
  (`state.masteryMarks`) and of a combatant (`masteryMarks`). `server/initiative-view.js` gives the players only the shown
  name of an attacker.
- `spell-points.js` has the variant "spell points": the pool and the costs from the spell slots, and the only functions
  that change `state.spellPoints`. `state.slotsUsed` does not change with the variant, so the slots come back after it.
- `species.js` finds a species that the player builds from a list of traits. The engine then opens the Pool
  `species:traits`. The Pools `extra:options` and `extra:feats` are for what the DM gives. They have
  `optional`, so they are never an open Decision.
- `shared/avatar.js` and `shared/crest.js` pick the parts of the pictures. The drawings are in `client/src/lib`. A new
  value of a part needs an entry in the parts, a drawing and a name in `en.js`. The unit tests check all three.
- `class-list.js` adds and removes classes and their levels. The ids of many answers have the level of the character. If a
  level in the middle goes, the later answers move down with their levels.
- `rule-text.js` finds the feature or the feat behind a decision, so that the builder can show its text.
- `plan.js` holds the plan for later levels. The field `plan` of a character has only what the plan adds. The character
  always comes first, and `evaluate` computes a planned level from both. `takePlan` moves the answers of a new level into
  the character and names the ones that are no option any more.
- `encounter.js` rates a fight and suggests monsters. `loot-generator.js` rolls treasure in the form of a loot drop. Both
  get the tables as an argument. `shared/encounter-plan.js` checks an encounter that the server stores.
- `shared/roll-table.js` reads the die and the lines of a table. A roll with `lines` gets the text of the line with the
  result as `text`. The server rolls, so it also picks the line.
- `shared/npc/npc.js` checks an NPC and copies a monster to one. The fields have the names of the 5etools format, so
  `npcMonster` gives an entry like one of the bestiary. `shared/npc/npc-text.js` shows the texts of an NPC as plain lines for
  the form, with the tags in square brackets, and reads them back. It also puts a spell into such a text.
  `shared/npc/npc-attack.js` reads the sentence of an attack into fields, only when it can write the same sentence again. It
  writes the sentence in the 2014 or the 2024 form.
- `shared/npc/npc-values.js` computes the values of an NPC that follow its scores, its challenge rating and its hit dice. An NPC
  stores the values, the proficiencies (`prof`) and the keys of the values that the DM has overwritten (`own`). `parseNpc`
  computes all other values again, so a change of a score needs no other change. An NPC without `own` is from before these
  fields. It keeps its values, and the ones that differ from the computed ones count as overwritten.
- An encounter and a combatant name an NPC with `npcId`, in the place of the key of a monster. Name, challenge rating, hit
  points, armor class and bonus are copies. `server/initiative-view.js` builds a combatant without a player field
  by field for the players, so the id stays with the DM.
- `shared/npc/npc-names.js` has the name for the players (`playersName`). `shownTo` gives the name and the picture that the
  players get before and after the DM shows the real name (`revealed`). `maskName` takes the real name out of the texts of a
  roll. The page of the DM does this before it sends the roll, because the server does not know which NPC rolls.
- The picture of an NPC (`token`) is the path of a picture of the data. `parseNpc` checks it with `IMAGE_PATH_RE` of
  `shared/util.js`, as every other picture.
- `shared/npc/npc-rating.js` gives the old and the new values of an NPC for another challenge rating. The averages are the
  part `monsterAverages` of `/api/data/game-tables`. `server/data/monster-averages.js` computes them once for each build,
  from all official monsters. `shared/npc/npc-numbers.js` finds the save DCs and the other numbers in the texts.
- `shared/npc/sidekick.js` gives an NPC the levels of a sidekick class and takes the last one back. It reads what a level gives
  from the sentences of the features, because the data has no fields for it. Both ways change the values of the NPC by the
  same differences, so a start at level 10 is the same as ten steps, and a value that the DM changed keeps the change. The
  NPC stores the class, what each level has changed and the texts of its features (`shared/npc/sidekick-data.js`), so it works
  without the class in the data. For a class that casts spells, a level also stores the numbers of cantrips, spells and slots,
  and the role with its ability and its spell lists. The list of the spells belongs to the sidekick and not to a level.
  `shared/npc/npc-numbers.js` finds the texts with numbers that no such change touches.
- `shared/npc/sidekick-share.js` has what a party stores of a sidekick: whom the DM shares it with, and the hit points. Both
  belong to the party, so a change of a player gives the NPC no new version. `playerCard` builds what a player gets, field
  by field with `copyStat` of `shared/monster-stat.js`. The static edition reads the card with the same function again.
  `server/sidekicks.js` asks for each answer and each live event who has access, and it stores the access nowhere else. A
  new field of an NPC goes to no player until `copyStat` or the card names it.
- A sidekick in the initiative is a combatant with `sidekick: true` and `npcId`. The list has only its place, its value and its
  conditions. `server/initiative-view.js` takes the name, the hit points and the armor class from the card for each answer,
  and the server does not take them from a list that the page sends. So the page of the DM changes the hit points at the
  card, and the undo of such a step goes there too. A sidekick that stops to travel with the party stays in the fight as a
  monster with its last values.
- Source policies (allow list or block list) and the ruleset (2014 or 2024) filter every option list. `rules-version.js` decides alone which entries belong to a ruleset, and `core-books.js` knows the core books.
- `rule-differences.js` has each rule that is different in 2014 and 2024, with both answers. The other modules do not compare the ruleset themselves.

Other tools that read 5etools data can use the engine. [engine/README.md](engine/README.md) shows how.

## 3. Server

- Node.js built-in modules only. No npm packages at run time.
- JSON document store with atomic writes. A group-sized installation needs no database.
- `server/api.js` registers the routes. Each subject has a file, for example `accounts.js`, `characters.js`, `parties.js`
  and `dice-log.js`. `server/api-helpers.js` makes one object with what they share: the user of the request, the rights,
  the limits, and the form of a character and a party for the client.
- `shared/dm-docs.js` lists the kinds of documents that belong to a DM and to no party: the NPCs (ADR 0004,
  `server/npcs.js`) and the roll tables (`server/roll-tables.js`, `shared/dm-tables.js`). Both stores and both kinds of
  backup read this list.
- A save sends only the fields that changed (`PATCH /api/characters/:id`). `shared/character-fields.js` has the list
  of all fields and the merge. It knows no rules, so the server does not run the rules engine. A new part of a
  character needs an entry in that list, or the app never saves it. `test/unit/save-merge.test.js` checks this.
  - Each change has the old value, the new value and its age. The server stores the time and the sender of the last
    change of each field next to the character (`times`). These times never leave the server.
  - The newest value of a field wins. The sender gets a notice about each value that got lost.
  - `client/src/lib/save-queue.js` keeps the changes until the server confirms them.
- `client/src/lib/parts.jsx` loads the pages and the rare dialogs only when somebody needs them. The roster and the sheet
  come with the app. A module that the app imports in the normal way is in the first file again, so look at the sizes of
  the build after a new import. The static edition stays one file.
- `shared/leveling.js` says which level a character may reach. The party stores the rule, the experience points of each
  level from the game data and the released level of each member. So the server checks a save without the game data. It
  drops only the change of the levels, with a notice, and the other changes of the save count.
- Server-sent events push party changes, rolls and initiative to the browsers.
- `client/src/lib/party-fight.js` has the running fight for the sheet of a player. `shared/fight-line.js` makes the line at the lower
  edge from it, and `client/src/lib/used-actions.js` the start of the own turn.
- `client/src/lib/init-sync.js` keeps the initiative of the DM and the one of the server in step. An open change stays in the
  session storage (`client/src/lib/init-draft.js`), which builds it again field by field. A new field of a figure needs an
  entry there. `test/unit/field-lists.test.js` fails when this entry is missing. `shared/initiative-clash.js` says when an open change would overwrite a newer value of the server.
- The image proxy fetches 5etools images on demand and caches them. Players never need credentials for the
  data source.
- [SECURITY.md](../SECURITY.md) describes the protections.

## 4. Client

- React with a small hash router and a small i18n layer. Vite builds it.
- The styles follow the 5etools look: compact tables, the 5etools color scheme, a night mode.
- A service worker (`client/public/sw.js`) makes the app installable. It caches the app shell and up to 400 images, but no other API data.

## The editions without a server

In the static edition and in the hosted edition, the browser also does the work of layer 1 and layer 3.
[EDITIONS.md](EDITIONS.md) shows how the three editions work and how the build separates them.
[STATIC.md](STATIC.md) and [HOSTED.md](HOSTED.md) explain the store in the browser, the direct connection of a party, the 5etools site around the page and the service worker.

## Builder flow

The builder takes ideas from D&D Beyond and from the Plutonium Charactermancer for Foundry VTT:

- Fixed order of steps (class, background, species, ability scores, equipment, spells, details, review),
  but free navigation between the steps.
- Every step shows how many decisions are open. The review step is a checklist with links.
- A live preview of the main values.
- A dice button on every decision, and one button that fills all open decisions.
- Level-up is a separate dialog that shows only the new decisions. The plan page shows the same for a later level.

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
  table with the form of each field. A value with a clear meaning is repaired. A value that the engine cannot read
  is taken out, and the entry keeps a note in `_check`. The build returns a report for the 5etools data and for each
  homebrew file. If 5etools adds a field or changes a form, add it to this table. `npm run test:realdata` fails
  until the table knows it.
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
- `decisions.js` is the only module that writes the answers to Choices and Pools: `answer`, `pick`, `fill` and `open`.
  The builder and the random character still set the ability scores and the level list themselves.
  `answer`, `pick` and `fill` run `evaluate` themselves and return the next character with a fresh result. `open` reads a result.
- The builder, the level-up dialog and the randomizer all work on this list of decisions.
  A new rule in the engine therefore appears in every part of the interface without extra code.
- `text-grants.js` reads what an optional feature gives only in its text, such as "You have proficiency in the Stealth
  skill". It knows whole sentences with a fixed form. A field of the data always counts before the text. For the features
  of classes and subclasses, it reads only resistances, immunities, senses and speeds that are always on. A value after an
  action, a time, a state or a choice gives nothing.
- A subclass feature can name other features, and these can name more. `processSubclass` follows the references to the end.
  Such a feature is `nested`. When the text binds it to a form or a pick, it has a `state` and changes no number.
- `modes.js` has the Modes of features, for example the model of an armor. A Mode is play state: `state.modes` has the
  value for each id. The options come from the data. The sheet applies only the option in use, and a Mode never opens a
  Decision. `sheet.modes` has the Modes of the character. `sheet.idleCounters` has the counters of the options that are
  not in use, so that a rest gives their uses back.
- `text-uses.js` reads how often a character can use a class feature, when only the text says it. A text that is not
  clear gives no counter.
- `counters.js` has all sources of the counters, such as rages and the charges of a wand. `buildCounters` gets plain
  values and returns the list for `sheet.resources`. `counterOwner` says what the id of a counter belongs to. ADR 0003
  tells why these ids must stay the same. The module also says how many uses are left, and it is the only one that
  changes the spent uses in a play state: by hand, for a cast, after a rest and with a new day. `rest.js` leads the
  rest, and `casting.js` leads the cast. A granted spell with a free use names its counter, and `countersNamed` finds the
  counter that a feature or a spell names. Two origins of one spell have two counters, and a list of spells that
  shares its uses has one.
- `shared/variants.js` has the kinds and values of the variants of the rules that a party can play. `evaluate` gets them as
  `sourcePolicy.variants`. `skills.js`, `proficiency.js`, `more-abilities.js`, `rest.js` and `spell-points.js` have the rules.
- `spell-points.js` has the variant "spell points": the pool and the costs from the spell slots, and the only functions
  that change `state.spellPoints`. `state.slotsUsed` does not change with the variant, so the slots come back after it.
- `species.js` finds a species that the player builds from a list of traits. The engine then opens the Pool
  `species:traits`. The Pools `extra:options` and `extra:feats` are for what the DM gives. They have
  `optional`, so they are never an open Decision.
- `shared/avatar.js` and `shared/crest.js` pick the parts of the pictures. The drawings are in `client/src/lib`. A new
  value of a part needs an entry in the parts, a drawing and a name in `en.js`. The unit tests check all three.
- `plan.js` holds the plan for later levels. The field `plan` of a character has only what the plan adds. The character
  always comes first, and `evaluate` computes a planned level from both. `takePlan` moves the answers of a new level into
  the character and names the ones that are no option any more.
- `encounter.js` rates a fight and suggests monsters. `loot-generator.js` rolls treasure in the form of a loot drop. Both
  get the tables as an argument. `shared/encounter-plan.js` checks an encounter that the server stores.
- `shared/roll-table.js` reads the die and the lines of a table. A roll with `lines` gets the text of the line with the
  result as `text`. The server rolls, so it also picks the line.
- `shared/npc.js` checks an NPC and copies a monster to one. The fields have the names of the 5etools format, so
  `npcMonster` gives an entry like one of the bestiary. `shared/npc-text.js` shows the texts of an NPC as plain lines for
  the form, with the tags in square brackets, and reads them back. It also puts a spell into such a text.
  `shared/npc-attack.js` reads the sentence of an attack into fields, only when it can write the same sentence again. It
  writes the sentence in the 2014 or the 2024 form.
- `shared/npc-values.js` computes the values of an NPC that follow its scores, its challenge rating and its hit dice. An NPC
  stores the values, the proficiencies (`prof`) and the keys of the values that the DM has overwritten (`own`). `parseNpc`
  computes all other values again, so a change of a score needs no other change. An NPC without `own` is from before these
  fields. It keeps its values, and the ones that differ from the computed ones count as overwritten.
- An encounter and a combatant name an NPC with `npcId`, in the place of the key of a monster. Name, challenge rating, hit
  points, armor class and bonus are copies. `server/initiative-view.js` builds a combatant without a player field
  by field for the players, so the id stays with the DM.
- `shared/npc-names.js` has the name for the players (`playersName`). `shownTo` gives the name and the picture that the
  players get before and after the DM shows the real name (`revealed`). `maskName` takes the real name out of the texts of a
  roll. The page of the DM does this before it sends the roll, because the server does not know which NPC rolls.
- The picture of an NPC (`token`) is the path of a picture of the data. `parseNpc` checks it with `IMAGE_PATH_RE` of
  `shared/util.js`, as every other picture.
- `shared/npc-rating.js` gives the old and the new values of an NPC for another challenge rating. The averages are the
  part `monsterAverages` of `/api/data/game-tables`. `server/data/monster-averages.js` computes them once for each build,
  from all official monsters. `shared/npc-numbers.js` finds the save DCs and the other numbers in the texts.
- `shared/sidekick.js` gives an NPC the levels of a sidekick class and takes the last one back. It reads what a level gives
  from the sentences of the features, because the data has no fields for it. Both ways change the values of the NPC by the
  same differences, so a start at level 10 is the same as ten steps, and a value that the DM changed keeps the change. The
  NPC stores the class, what each level has changed and the texts of its features (`shared/sidekick-data.js`), so it works
  without the class in the data. For a class that casts spells, a level also stores the numbers of cantrips, spells and slots,
  and the role with its ability and its spell lists. The list of the spells belongs to the sidekick and not to a level.
  `shared/npc-numbers.js` finds the texts with numbers that no such change touches.
- `shared/sidekick-share.js` has what a party stores of a sidekick: whom the DM shares it with, and the hit points. Both
  belong to the party, so a change of a player gives the NPC no new version. `playerCard` builds what a player gets, field
  by field with `copyStat` of `shared/monster-stat.js`. The static edition reads the card with the same function again.
  `server/sidekicks.js` asks for each answer and each live event who has access, and it stores the access nowhere else. A
  new field of an NPC goes to no player until `copyStat` or the card names it.
- A sidekick in the initiative is a combatant with `sidekick: true` and `npcId`. The list has only its place, its value and its
  conditions. `server/initiative-view.js` takes the name, the hit points and the armor class from the card for each answer,
  and the server does not take them from a list that the page sends. So the page of the DM changes the hit points at the
  card, and the undo of such a step goes there too. A sidekick that stops to travel with the party stays in the fight as a
  monster with its last values.
- Source policies (allow list or block list) and the ruleset (2014 or 2024) filter every option list.

This separation makes the engine a candidate for reuse in other tools that read 5etools data.

## 3. Server

- Node.js built-in modules only. No npm packages at run time.
- JSON document store with atomic writes. A group-sized installation needs no database.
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
- `shared/leveling.js` says which level a character may reach. The party stores the rule, the experience points of each
  level from the game data and the released level of each member. So the server checks a save without the game data. It
  drops only the change of the levels, with a notice, and the other changes of the save count.
- Server-sent events push party changes, rolls and initiative to the browsers.
- `client/src/lib/init-sync.js` keeps the initiative of the DM and the one of the server in step. An open change stays in the
  session storage (`client/src/lib/init-draft.js`), which builds it again field by field. A new field of a figure needs an
  entry there. `shared/initiative-clash.js` says when an open change would overwrite a newer value of the server.
- The image proxy fetches 5etools images on demand and caches them. Players never need credentials for the
  data source.
- [SECURITY.md](../SECURITY.md) describes the protections.

## 4. Client

- React with a small hash router and a small i18n layer. Vite builds it.
- The styles follow the 5etools look: compact tables, the 5etools color scheme, a night mode.
- A service worker (`client/public/sw.js`) makes the app installable. It caches the app shell and up to 400 images, but no other API data.

### Static edition

`vite build client --mode static` builds the client without a server. The name `@backend` then means `client/src/backend/static.js` and not `client/src/backend/server.js`. Both files have the same exports.

- A worker runs `buildCompendium` of the server in the browser. `FetchLoader` reads the files from `data/` of the site.
- The first build leaves out the bestiary. A second build reads it when a page asks for monsters.
- The API of the server (`server/api.js`) runs in the browser, so both editions have the same routes, rules and checks. `client/vite.config.js` replaces the modules of Node and `server/http.js` with the small files in `client/src/backend/static`. `ledger.js` gives the API its store, its data and its user.
- The documents are in IndexedDB (`db.js`, `store.js`). One request is one step. When another tab saved in between, the step runs again.
- `ledger.js` also makes the file of "Save all to a file" and loads it. A party in the file has no keys and no members. `server/backup-party.js` checks the parts of a party, for this file and for the backup of the server.
- `client/src/lib/keep-data.js` knows how safe the data is in the browser, and `KeepDataDialog.jsx` shows it. `db.js` sends the event `ledger:saved` after each change. Then the module asks the browser once for persistent storage, and writes the file in the folder of the user. The handle of the folder is in a small database (`file-store.js`). The module never writes a file without content.
- `site-source.js` says where the data of the site is. `site-content.js` reads homebrew and the blocklist through the scripts of the 5etools site. The worker checks them like an upload. When homebrew breaks the build, the build runs again without it.
- `client/ledger.html` has the frame of a 5etools page and loads its scripts and styles. `client/public-static/css/ledger/site.css` takes these styles back inside `#ledger-app`. The ID makes its rules stronger than the classes of the site.
- The build puts `#ledger-app` before each selector of the app, so the styles of the app do not reach the site. Open dialogs with `portalRoot()`, because they get no styles outside `#ledger-app`.
- `client/src/lib/edition.js` has the switches of the editions. The build leaves out the pages of the other editions.
- The files lie in `js/ledger` and `css/ledger`, because the service worker of 5etools keeps these folders for use without a connection. Their names have no hash, so the page generator of 5etools can name them and an update replaces them.

A party over a direct connection has these parts:

- `peer.js` connects two browsers with the PeerJS library of the 5etools site. `channel.js` proves on both sides that they know the same secret, and sends JSON messages.
- `table-host.js` runs in the browser of the DM. It gives the requests of a player to the API, with the player as a normal user.
- In the hosted edition, `table-host.js` also tells a new player where the rules data of the DM is, and sends the homebrew files (`sharing` in `hosted-source.js`). The page asks through `/api/local/invite/source` and `/api/local/invite/homebrew`. One answer has at most 8 MB of homebrew, so the page asks again until it has all files.
- `/api/parties/look` gives the name, the rules version and the allowed books of the party behind an invite. The page "New character" uses it in all editions.
- `tables.js` runs in the browser of a player. The own document of the character stays the one that counts. The table gets a copy without the journal, and can change only the play state, the inventory and the coins. `counts.js` adds up coins and quantities that changed on both sides. `answers.js` builds what comes from the table again, field by field.
- `live.js` sends the live events to the pages, to the other tabs and to the players.
- `test/table-pair.mjs` connects several of these apps in one process for tests.

### Hosted edition

`vite build client --mode hosted` builds the parts of the static edition as a page of its own. The page works in any folder of a web server and has no 5etools site around it. These points are different:

- `client/hosted.html` is the page. The header and the night mode are the ones of the server edition. A policy in the page takes the place of the security headers, because a static web server does not send them.
- The name `@source` says where the data is. It means `site-source.js` in the static edition and `hosted-source.js` in the hosted edition. Both files have the same exports.
- `client/src/pages/GameData.jsx` is the first page. The user enters an address or picks a ZIP file. The page also has the homebrew files, the list of a homebrew repository (`HomebrewBrowser.jsx`, which the server edition uses too) and the backup, and it works without rules data. After each change, the page loads again, so no part keeps old data.
- For an address, `FetchLoader` reads the files from the other host. The host must allow this (CORS).
- `built-data.js` keeps the finished rules data for the next start, packed, beside the data files. It counts only with the same build of the data worker, the same source and the same homebrew files. The name of the worker file has a hash, and this hash names the build. The part with the monsters belongs to one bundle.
- For an address, a check runs in the background after the start, at most once a day (`CHECK_EVERY`). After a check that did not work, the next one comes after one hour at the earliest. It asks with `HEAD` for the state of each file and of `changelog.json`, which has the versions of 5etools. When something is different, the worker builds the data again. The user gets a message only when the result is different too.
- For a ZIP file, `zip.js` reads the list at the end of the file and then only the wanted files. So the size of the ZIP file does not matter for the memory. `data-files.js` keeps these files, still packed, in a second database. The database of the characters stays separate.
- `client/hosted-sw.js` is the service worker. `scripts/hosted-sw.mjs` writes the list of the files and their hashes into it at the end of the build. Each version has a cache of its own. The names of the caches have the folder of the page in them, because the test page lies in the folder of the real page. A start with a connection asks the web server first. Without one, the version starts that ran last with a connection.
- The worker loads pictures with CORS and keeps only what it can read. Chrome counts about 7 MB of storage for each picture that it cannot read, also when the picture has only 100 KB.
- `client/src/lib/edition.js` has three switches. `STATIC` means "no Ledger server". `IN_SITE` means "a page of a 5etools site". `HOSTED` means "a page of its own".

## Builder flow

The builder takes ideas from D&D Beyond and from the Plutonium Charactermancer for Foundry VTT:

- Fixed order of steps (class, background, species, ability scores, equipment, spells, details, review),
  but free navigation between the steps.
- Every step shows how many decisions are open. The review step is a checklist with links.
- A live preview of the main values.
- A dice button on every decision, and one button that fills all open decisions.
- Level-up is a separate dialog that shows only the new decisions. The plan page shows the same for a later level.

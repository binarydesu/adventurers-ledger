# Maintenance

This page is for a person who takes over the code. It says how the parts work together, how to make the usual changes, what can break from outside, and where to look when something fails.

Read in this order:

1. [CONTRIBUTING.md](../CONTRIBUTING.md): start the app and run the tests.
2. [DEVELOPING.md](DEVELOPING.md): the first changes by hand, with the static edition as the example.
3. This page.
4. [EDITIONS.md](EDITIONS.md) and [ARCHITECTURE.md](ARCHITECTURE.md): the three editions and the details of each layer. [GLOSSARY.md](../GLOSSARY.md) has the terms, such as Decision, Choice and Pool.

Most source files start with a comment that says what the file does and why. Read that comment first.

## Five ideas that explain most of the code

1. **A character stores decisions, not results.** The document has "class: fighter, 5 levels" and "skill choice: Athletics". It does not have the armor class. `evaluate(character, index)` computes everything else, each time.
2. **The rules run in the browser.** The server checks the form of a character, the rights and the levels that a party allows. It does not compute the sheet.
3. **The data comes from outside.** The repository has no game content, only the free rules for the demo of the hosted edition. The app reads 5etools files at run time, brings them into one form, and calls the result the compendium.
4. **All editions run the same API.** The static edition and the hosted edition run `server/api.js` in the browser. The build replaces the modules of Node with small stand-ins.
5. **All input is untrusted.** This includes requests, homebrew, files that a player loads, and the messages of another browser. Each entry point checks types and limits, and copies only known fields.

## Follow one click

A player types "-5" into the hit point field on the sheet. This happens:

| Step | File |
|---|---|
| 1. The field reads the text as damage. | `client/src/lib/hp-input.js`, `client/src/components/HpField.jsx` |
| 2. The sheet makes a new character document and calls `update`. | `client/src/components/sheet/HitPoints.jsx`, `client/src/pages/Sheet.jsx` |
| 3. `update` shows the new document at once and finds the changed fields. | `client/src/lib/character.js`, `diffFields` in `shared/character-fields.js` |
| 4. `evaluate` runs again, and React draws the new values. | `shared/engine/evaluate.js` |
| 5. The queue waits a moment, then sends only the changed fields. It tries again when the network fails. | `client/src/lib/save-queue.js` |
| 6. The API checks the rights, merges the fields and validates the result. | `PATCH /api/characters/:id` in `server/characters.js` |
| 7. The store writes one JSON file. | `server/store.js` |
| 8. A live event tells the party page. | `server/live.js`, `client/src/lib/live.js` |

In the static edition and in the hosted edition, step 6 runs in the same tab, step 7 writes to IndexedDB, and step 8 goes over the direct connection. The files are in `client/src/backend/static`.

## The rules engine from the inside

Start with the function `evaluate` in `shared/engine/evaluate.js`. It has only the order of the steps, and this order counts: a step can use only what the steps before it have found.

| Part | Where |
|---|---|
| 1. What never changes during one evaluation: the character, the data, the level, the variants | `collect/rules.js` |
| 2. The collectors. Each one owns one part of what a character has: Decisions, features, proficiencies, spells and so on. | `collect/collectors.js` |
| 3. Species, background, class levels, feats and optional features fill the collectors. | the modules of `collect` with these names |
| 4. The items, and the ability scores with everything that raises them | `collect/inventory.js`, `collect/ability-scores.js` |
| 5. Features that have a curated rule | `collect/named-features.js`, `curated.js` |
| 6. Expertise and Weapon Mastery | `expertise.js`, `weapon-mastery.js`, `mastery-rules.js` |
| 7. The values of the sheet. Each module computes one part: armor class, attacks, spells and so on. | `sheet/sheet.js` |

Three methods occur in many modules:

- `decisions.choose(...)` registers a Choice and returns the stored answer, or null while it is open.
- `grants.add(...)` reads the usual fields of an entry, such as proficiencies, languages and resistances.
- `notes.add(...)` adds a note that the player sees.

A rule can come from three places. Look in this order:

1. **A field of the data**, such as `skillProficiencies`. The modules of `shared/engine/collect` read it, most fields in `grants.js`.
2. **A curated table** in `shared/engine/curated.js`. It has what 5etools says only in prose, such as "Tough gives 2 hit points for each level". The key is the English name of the feature.
3. **The text of an entry.** `text-grants.js`, `text-uses.js` and `actions.js` read a few fixed sentence forms. For class features, `fixed-values.js` reads resistances, immunities, senses, speeds, hit points and armor class that are always on. `text-proficiencies.js` reads the proficiencies and the Expertise that a class feature gives, and `Grants` adds them like the ones of a field. `text-effects.js` reads bonuses to initiative, saving throws, checks, spells and armor class for both. `item-values.js` and `item-uses.js` do this for items, `item-limits.js` leaves out the field of a bonus that the text gives only for a time, and `test/realdata/item-texts.test.js` counts what they find. If one is missing, look at the sentence there first.

   If the books know the sentence in other words, add a row to `value-wording.js` or `proficiency-wording.js`, not a new form to a reader. A row must not take away a word that limits the value, such as "while" or "nonmagical". Read the new hits in their texts before you keep the row. No value is better than a wrong one.

   The sentences about the uses of a feature are in the folder `shared/engine/uses`:

   | You want to add | File |
   |---|---|
   | Other words for a sentence that the books have | `wording.js` |
   | A new form of a sentence with a limit | `rules.js`, for a spell `casting.js` |
   | A pool of dice or points, or a number of things that a feature makes | `pools.js` |
   | A sentence that changes the uses of another feature | `other-features.js` |
   | A sentence that looks like a limit and is none | `no-limit.js` |
   | A value that the number of uses depends on | `amounts.js`, and `basisValue` in `shared/engine/counters.js` |

   A sentence with the words of a limit that no rule reads makes the uses unclear, and the feature gets no counter. `test/unit/uses-wordings.test.js` has one example for each form. `test/unit/uses-growth.test.js` has the numbers that grow or depend on a value of the character.

What no reader applies stays only in the text, and the sheet says so (`only-text.js`). `promises.js` finds the values that a sentence names. It must not use the readers, because it checks them. `test/realdata/only-text.test.js` counts the share of these values that is on the sheet, and it fails when the share becomes smaller. `LIST=1` prints each value that is only text. When a new reader makes the share larger, raise the limits in `LEAST`.

All readers get their sentences from `feature-text.js`. It goes through the entries, takes the tags away, puts the sentence into the usual words and limits the depth and the length. `READING` in this module has the settings of each reader. `natural-weapons.js`, `text-grants.js`, `fixed-values.js` and `actions.js` go through the entries on their own, because the order of the paragraphs or a reference counts there. They use the same limits. `damage-words.js`, `ability-words.js`, `number-words.js` and `pick-words.js` have the parts of the patterns that several readers need.

A feature can let the player choose named options of its text. `named-options.js` finds them, and each picked option is then a feature of its own. So a reader needs no code for options.

Attacks have the most rules that stand only in a text. Each module knows one kind of sentence:

| Module | What it reads |
|---|---|
| `natural-weapons.js` | Bites, claws and horns of a trait or a feat. `natural-weapon-forms.js` has the sentences. |
| `feature-weapons.js` | Weapons that a feature creates, such as a blade of psychic energy |
| `better-strikes.js` | Features that improve the unarmed strike |
| `weapon-options.js` | A trait that lets the player choose one natural weapon |
| `turn-attacks.js` | Bonus actions and reactions that attack with a weapon of the character. `attack-sentence.js` reads the sentence, `own-attack.js` knows who attacks, and `attack-weapon.js` finds the weapons. |
| `spell-attacks.js` | Spell attacks that a feature gives without a spell |
| `attack-words.js` | The different words for the same thing, such as "do damage" and "deal damage". The modules for weapons of the body and of features then see one form. |
| `level-dice.js` | The dice that grow with the level or with empty hands |
| `attack-limits.js` | Whether the attack belongs to another creature, and whether its damage counts only for some targets |
| `attack-reach.js` | How far an unarmed strike or a natural weapon reaches |
| `attack-action.js`, `attack-time.js` | The action that an attack takes, and the time for which it exists |

`sheet/attacks.js` makes the rows of the attacks from them, and `sheet/action-rows.js` puts them into the action list. A sentence without a known form gives nothing: a missing attack is better than a wrong one. To add a form, look first if `attack-words.js` can turn it into a known form. If not, write its example sentence above the pattern, and add a test with this sentence. Then run `node scripts/compare-readers.mjs origin/main` with `FIVETOOLS_DIR`. It shows each other text that the new form changes.

### Words of the 5etools data

| In the data | Meaning |
|---|---|
| `PHB`, `XPHB` | Source ids: the Player's Handbook of 2014 and of 2024 |
| `tough\|xphb` | A key: name and source in lower case. `entKey` in `shared/util.js` makes it. |
| `_copy`, `_mod`, `_versions` | An entry that copies another one with changes. `server/data/copy.js` resolves it. |
| `{@spell fireball}` | A link in a text. `client/src/components/Entries.jsx` draws it. |
| `entries` | The text of an entry, as strings and nested objects |
| `TST`, `TS1` | Invented sources of the test data |

## How to make the usual changes

Write the test first, and see it fail. All tests use the synthetic data of `test/fixtures/make-fixtures.mjs`.

### A feature gives a wrong number

1. Reproduce it in a unit test. `test/unit/engine.test.js` has examples. `fixtureIndex()` in `test/helpers/helpers.mjs` gives the test data.
2. Find out which of the three places above must know the rule.
3. For a feature that the data has only as text, add one row to a table in `curated.js`. `SPELL_EFFECTS` has the ready-made effects of spells, also the ones on one weapon (`onWeapon` and `boost`), `FLAT_EFFECTS` has fixed bonuses, `FEATURE_RESOURCES` has counters, and `AC_FORMULAS` has armor class. `STRIKE_COLUMNS` has the class columns with a die for the unarmed strike. `SHARED_BY_CLASSES` has the counters that several classes share. Only `shared/engine/counters.js` reads `FEATURE_RESOURCES`, `RESOURCE_COLUMNS` and `SHARED_BY_CLASSES`. Its tests are in `test/unit/counters.test.js`, and they need no index. `text-uses.js` reads the uses of a class feature from its text. A row in `FEATURE_RESOURCES` wins over the text, so use a row to correct a counter. For hit points and armor class, the text wins over a row. Set `ruleset` if the rule differs between 2014 and 2024. `FEATURE_MODES` has the features with a Mode: what the player changes during play, such as the model of an armor. One row gives the feature a list on the sheet, and `modes.js` reads the options from the data.
4. If you have a 5etools copy, run `npm run test:realdata`.

To see the result of the engine without the app, save this as `try.mjs` in the main folder and run `node try.mjs`. Do not commit the file.

```js
import {fixtureIndex} from "./test/helpers/helpers.mjs";
import {evaluate} from "./shared/engine/evaluate.js";
import {newCharacter} from "./shared/character.js";

const {idx} = await fixtureIndex();
const hero = {...newCharacter({name: "Try"}), levels: [{class: "fighter|tst", hp: null}]};
const result = evaluate(hero, idx);
console.log(result.sheet.hp, result.sheet.ac.value);
console.log(result.choices.filter(c => c.missing).map(c => c.id));
```

### A new field of a character

1. Add the default to `newCharacter` and the check to `validateCharacter` in `shared/character.js`. For the play state, these are `newState` and `validateState` in `shared/character-state.js`. An old document without the field must still load.
2. Add the name to a list in `shared/character-fields.js`. Without this step, the app never saves the field. The comments there explain the four kinds of lists.
3. If only the owner may see it, add it to `PRIVATE` in the same file.
4. Add the text `conflict.field.<name>` to `client/src/i18n/en.js`.
5. Run `npm run test:unit`. `field-lists.test.js` fails when step 2 is missing, and `save-merge.test.js` when step 4 is missing. Add the field to the example in `test/helpers/full-character.mjs`.
6. If the field must survive an export to Foundry VTT, add it to the flag in `shared/foundry/export.js` and `shared/foundry/import.js`.

Increase `SCHEMA_VERSION` and use `migrate` only when an existing field changes its meaning.

### A new field of a party

1. Set it in a route of `server/parties.js`, and add it to `partyView` in `server/api-helpers.js` when a page needs it.
2. Decide if a backup has it. If yes, add it to `partyContent` and to `PARTY_CONTENT` in `server/backup-party.js`. The trash also reads `PARTY_CONTENT`. A key or a secret never goes into a backup.
3. Test it in `test/server/backup.test.js` and `test/unit/party-backup.test.js`.
4. A new kind of document that belongs to a DM and to no party needs a line in `shared/dm-docs.js`. Then both backups have it. It also needs its routes, as in `server/roll-tables.js`, and a name in `BackupPanel.jsx` and `LocalBackup.jsx`.

### A new route of the API

1. Add it in the file of its subject, such as `server/parties.js` or `server/treasury.js`. For a new subject, make a file and register it in `server/api.js`. Copy the form of a route beside it: check the user, check the access to the object, limit the rate, read the body, validate, save, publish the live event.
2. Answer "not found" when the user has no access to the object.
3. Add a server test. Test also what a stranger, a player and the DM of another party get.
4. The editions without a server serve only paths below `/api/data`, `/api/characters`, `/api/parties`, `/api/trash`, `/api/npcs` and `/api/roll-tables` (`ROUTES_RE` in `client/src/backend/static/ledger.js`).
5. If a player at a table gets a new field or a new live event, add it to `client/src/backend/static/answers.js`. Without this step, the server edition works, and the other editions drop the field without a message. `field-lists-table.test.js` finds this when the test sends the field.

### A new page or a new text

1. Add the address to `client/src/lib/router.js` and the page to `client/src/App.jsx`.
2. Put each text into `client/src/i18n/en.js`.
3. Use the switches of `client/src/lib/edition.js` only where the editions must differ. `STATIC` means "no Ledger server". `IN_SITE` means "a page of a 5etools site". `HOSTED` means "a page of its own".
4. Open dialogs with `portalRoot()`. In the static edition, the styles count only inside `#ledger-app`.

### A new data file or a new data field

1. For a new file, add it to `STATIC_FILES` in `server/data/loader.js`, and read it in `server/data/compendium.js`.
2. For a field that the app removes until now, take it out of `STRIP_PROPS` in `server/data/entries.js`.
3. Add the form of the field to the table in `shared/engine/data-check/fields.js`.
4. Add an example with invented content to the test data.

## When something outside changes

The app depends on things that others change. These are the usual reasons for a repair without a change of your own.

| What changes | What you see | What to do |
|---|---|---|
| 5etools adds or changes a field | "Data check of the 5etools data" on the **Admin** page lists it. `npm run test:realdata` names the field. | Add it to `data-check/fields.js`. If it matters for a character, read it in the engine. |
| 5etools changes the format of a value | A line above each page names the values that the app does not find, such as spell slots | Read the new format in the engine. `shared/engine/core-values.js` has the list of these values. |
| 5etools renames a file or a list | "far fewer entries than before", or a failed build. The server keeps the old data. | Change `loader.js` and `compendium.js`. |
| 5etools renames a feature | A bonus or a counter is missing | Change the name in `curated.js`. |
| A new book appears | A source shows only its id | Add it to `shared/source-names.js`. To keep invite links short, also add its id at the end of `client/src/backend/static/invite-sources.js`. |
| 5etools changes its page frame, scripts or styles | The static edition looks wrong or does not start | `client/ledger.html`, `client/public-static/css/ledger/site.css`, `site-content.js` |
| 5etools changes or removes `lib/peerjs.js`, a new PeerJS version works in another way, or the PeerJS broker is down | No table opens. Characters still work. | `client/src/backend/static/peer.js` |
| GitHub changes GitHub Pages or its actions | The last job of the workflow `ci.yml` fails. The old page stays online. | `.github/workflows/pages.yml` |
| A linked GitHub repository moves or is gone | "Use GitHub" or the homebrew list fails. `npm run test:links` names the address. | Change the address in `client/src/lib/public-repos.js`. For the mirror, also change `docs/server/README.md`, `docker-compose.yml` and `portable/ledger.env.example`. |
| D&D Beyond changes the official sheet | "Official sheet" refuses the file. `npm run test:sheet` fails. | Add an edition to `shared/pdf/sheet-fields.js`. |
| Foundry VTT or `dnd5e` changes its format | The import into Foundry fails or loses values | `shared/foundry/export.js`, and the steps in [FOUNDRY.md](FOUNDRY.md) |
| The Foundry module Plutonium changes its interface | The macro in the export dialog stops with a message | `client/src/foundry/plutonium-macro.js` |
| Node.js ends the support of a version | Security updates stop | See "Update Node.js and packages" |

## When something fails

| Symptom | Where to look |
|---|---|
| "Internal error (ref 1a2b3c4d)" | Search the server log for the ref. The stack is there. |
| "Client not built" | Run `npm run build`. |
| The data does not load | The log lines with `[data]`, and **Admin > Data source** |
| A homebrew file has no effect | **Homebrew** page: is it switched off or in quarantine? The data check lists its problems. |
| A value on the sheet is wrong | The notes in the builder and "Not applied by the app" on the Features tab. Then a unit test. |
| A change goes away after a reload | The field is missing in `shared/character-fields.js`, or the server refused it. Look at the answer of `PATCH`. |
| The hosted edition says that the data source gives no answer | Open the address in a tab. If it opens, the host does not send `Access-Control-Allow-Origin`. The browser console names the reason. |
| It works in the server edition only | `answers.js`, `node-shims.js`, or a path outside `ROUTES_RE` |
| An assignment such as `obj.toString = ...` fails | The server freezes `Object.prototype`. Use a `Map` or `Object.create(null)`. `LEDGER_UNFROZEN=1` switches this off, only to find the place. |
| A browser test fails | The trace in `test-results`. Open it with `npx playwright show-trace <file>`. The tests of a file run in order, so look at the first failure. |

The log marks its lines: `[security]` for sign-ins and accounts, `[audit]` for changes of an admin or an uploader, `[data]` for the data build, `[store]` for files, `[backup]` for backup and restore, `[homebrew]` for homebrew files, `[setup]` for the first start, `[config]` for a setting that does not count, `[server]` for the start and the end.

### The files of the server

Everything is in `STORAGE_DIR` as plain JSON. You can read it with an editor. Stop the server before you change a file by hand, because the server keeps all documents in memory.

| Path | Content |
|---|---|
| `characters/<id>.json`, `parties/<id>.json`, `homebrew/<id>.json`, `npcs/<id>.json`, `rollTables/<id>.json` | One file for each document |
| `trash/<id>.json` | Deleted characters and parties. The server deletes each one after 30 days. No backup has them. |
| `users.json`, `sessions.json`, `settings.json` | Accounts, sessions, and settings with the password of the data source |
| `cache/` | Data and images from the source. You can delete it while the server is stopped. The server loads it again. |
| `pre-restore/` | Copies that the server made before a restore |

## Regular work

### Update Node.js and packages

At run time, the server needs only Node.js, and the client needs only `react` and `react-dom`. The hosted edition also ships `peerjs`. All other packages are tools for the build and the tests.

1. Run `npm outdated` and `npm audit`.
2. Update one package at a time. Read its release notes when the first number changes.
3. After an update of Vite, build and test all editions. `client/vite.config.js` depends on details of Vite for the static edition and the hosted edition.
4. After an update of Playwright, run `npx playwright install chromium webkit firefox`. It brings new browsers. Change their numbers in `docs/FEATURES.md` ("What version 1 promises") and in `docs/hosted/README.md` ("Browsers").

The Node.js version is in several places: `engines` in `package.json`, `Dockerfile`, `deploy/5etools-image/Dockerfile`, `portable/start.sh`, `portable/start.ps1`, and the workflows in `.github/workflows`. Change them together.

### Make a release

[VERSIONS.md](VERSIONS.md) says when a release is due and which number it gets.

1. Set the version in `package.json` and `package-lock.json`.
2. Rename "Unreleased" in `CHANGELOG.md` to the version and the date. Write the part "In short" below it. It becomes the text of the release on GitHub. Run `node scripts/engine-modules.mjs`: it writes `docs/engine/MODULES.md` again.
3. Run all tests: `npm run lint`, `npm test`, `npm run build && npm run test:e2e`, `npm run build:static && npm run test:static`, `WITH_DEMO=1 npm run build:hosted && npm run test:hosted`, and with a 5etools copy `npm run test:realdata`. Also test the update from the last release: `node scripts/build-older.mjs v<last version> <folder>`, then `OLDER_LEDGER=<folder> npm run test:static -- update`.
4. If the pages look different, make new pictures for the README: `npm run build:static && node test/screenshots.mjs`. Look at the files in `docs/screenshots`, at the pages in `docs/guide` and at `client/preview.png`, the picture in the preview of a link.
5. Build the packages: `node scripts/package-portable.mjs` and `node scripts/package-site.mjs`. They are in `release/`.
6. Make sure that the packages have the correct README. Start the portable package once from a new folder. Open the static edition once in a 5etools site.
7. Commit, and push the work branch. Start the workflow "CI" by hand on this branch: "Actions", "CI", "Run workflow". Type the tag of the last release into the field for the older version, so that the run also tests the update in Firefox and WebKit. Start the workflow "All editions" on this branch too. Push to `main` only after both are green. Start the workflow "Monkey test" on this branch too, with 30 minutes, and look at each problem that it finds. The owner tries the version on the test page before that. See "Test page".
8. Wait for the run of "CI" on `main`. Then start the workflow "Release": "Actions", "Release", "Run workflow", branch `main`. It makes the tag `v<version>` and the release. You can also push the tag yourself. The workflow stops when the newest run of "CI" or of "All editions" for this commit is not green.
9. After a new minor version, for example 1.1.0, run `node test/old-files/make.mjs v1.1.0` and commit the new folder. It has the files that this version saves. `test/server/old-files.test.js` loads the files of all versions with the code of today. The script stops when a character can have a field that its characters do not use. Then add the field in the script. Do not change the folder of an older version.

### Automatic checks

The workflows in `.github/workflows` run only on GitHub. GitLab does not read them, and the repository has no `.gitlab-ci.yml`. On GitLab, nothing runs by itself, so run the tests before each merge.

If you use the workflows on GitHub, know these things:

- `ci.yml` starts on a push to the branch `main` and on each pull request. It runs all browser tests of the static edition in each browser, and a part of the tests of the other two editions in Chromium. No job waits for another one. If one job fails, "Re-run failed jobs" repeats only this job.
- `all-editions.yml` runs all browser tests of the hosted edition and the server edition in all browsers, each night and by hand. It is not a part of `ci.yml`, so a problem that it finds stops no push and no new page. Look at it in the morning. A release needs a green run for its commit.
- `browser-tests.yml` has the steps of one edition in one browser. The two workflows above call it.
- A test can fail only now and then. Then start `ci.yml` by hand and type a part of the name of its file into the field `repeat`, for example `evening`. The run repeats only these tests, 30 times in Firefox and 30 times in WebKit. The field `repeat_edition` selects the edition: `static`, `hosted`, or `e2e` for the server edition. When an evening fails, the message has the data of both browsers and the messages of their connection.
- `monkey.yml` starts each night and by hand. It is not a part of `ci.yml`, so a problem that it finds stops nothing. See "Monkey test".
- `release.yml` starts on a tag `v*`, or by hand on the branch `main`. By hand, it takes the version from `package.json` and stops when the tag exists. It builds the portable package, the zip of the static edition and the Docker image. The release on GitHub has both zip files.
- `pages.yml` puts the hosted edition on GitHub Pages. `ci.yml` calls it after its tests, for the branch `main` only. The page is the build that the tests used. When a test fails, the old page stays online. Before the first run, select **Settings > Pages > Source: GitHub Actions** in the repository. Without this setting, the last step fails.
- `test-page.yml` puts a branch online for a test, before a release. See "Test page".

### Monkey test

The monkey test presses random buttons, types random values, closes dialogs, goes back and loads the page again. So it finds orders of steps that nobody thought of. It starts with random characters of both rules versions, on a phone, a tablet and a computer, and also with a DM and a player at one table. It uses only the synthetic data of the tests, and it reaches no other server.

After each step, these rules must hold: no error on the page or in the console, no empty page, no text such as "NaN" or "undefined", and each dialog closes. After a reload, the characters and the open sheet are the same.

1. Build the edition, and start the test: `npm run build:static && npm run test:monkey -- --minutes 10`. `--edition hosted` and `--edition server` test the other editions.
2. If it finds a problem, it plays the steps again and leaves out the steps that the problem does not need. Then it prints the seed, the steps in words, and the command that repeats them. `test-results/monkey/<edition>` has a file with the steps and a picture for each problem, and `report.txt` with all pages that it saw.
3. Repeat the problem: `npm run test:monkey -- --replay test-results/monkey/static/<seed>.json`. Add `--show` to watch it. The seed alone repeats the whole walk: `npm run test:monkey -- --seed <seed>`. The same seed gives other steps after a change of the pages or of the test data, so keep the file.
4. Write a normal test for the problem, and see it fail. Then correct the problem.

"It did not come again" means that the problem depends on the time, for example on a slow answer. The steps are then only a hint.

The workflow `monkey.yml` does this each night, 10 minutes for each edition. Its summary has the problems, and "Artifacts" has the files. For a longer run before a release, start it by hand: "Actions", "Monkey test", "Run workflow".

The rules are in `test/monkey/checks.mjs`, and the steps are in `test/monkey/steps.mjs`. `test/static/monkey.spec.js` puts faults into the page and checks that the monkey finds them.

### Count what the app applies

`scripts/rule-coverage.mjs` counts how much of the rules text the app applies. The numbers stand apart for each rules version, and for official books, partner content and homebrew. Use it before and after a change of the engine that must not lose a value.

1. Before the change: `FIVETOOLS_DIR=/path/to/5etools HOMEBREW_DIR=/path/to/files node scripts/rule-coverage.mjs --save /path/outside/before.json`. The result has names from the books, so keep it outside the repository.
2. After the change: the same command with `--compare /path/outside/before.json`. It names each value that the app does not apply any more, and each new one. It ends with an error when a value is lost. Look at the names and not only at the sum, because a gain can hide a loss.

The official books take about 1 minute with 4 processor cores. All files of the public homebrew repository take about 20 minutes, and each worker needs about 3 GB of memory. `--workers 2` uses less of the computer. `--every 10` takes only each 10th entry, always the same ones. `--kinds` shows the numbers for each kind of value, and `--list` names each value that is only text. The same code and the same data always give the same numbers. The first line has a fingerprint of the data, and `--compare` stops when it is different.

The count takes each feature, trait, feat and option. It finds the values that the text names, and it calculates a character with and without the feature. A value counts when the sheet changes in the right place.

| Column | Meaning |
|---|---|
| `full`, `part`, `only text` | The sheet has all kinds of values that the text names, some of them, or none |
| `after a choice` | The feature opens a decision that can give the rest. The count cannot judge this. |
| `no value` | The text names no value that the count knows |
| `unknown` | The count cannot take the feature out of the data, or the entry has an error |
| `in full` | `full` as a share of `full`, `part` and `only text` |
| `of the values` | The share of the kinds of values that is on the sheet |
| `of lasting values` | The same for values that count at all times, such as a resistance. Values for a moment, such as extra damage on a hit, do not count here. |

The numbers are not exact in these points:

- The count shows that something changes, not that the number is right. The unit tests check the numbers.
- One kind counts once for each feature. If a text gives two resistances and the sheet has one, the count sees no gap.
- A rule in unusual words stays in `no value`. This column also has texts without a rule, such as the introduction of a subclass.
- A value that counts only for a moment is on the sheet when "Notes for rolls and values" names it with its condition.
- Some sentences look like a value and are none, such as an action of another creature.
- Spells of a subclass count when the sheet has them, also when they come from a field of the data and not from the text.
- Spells, items, backgrounds and sidekicks do not count. The list below has them.
- Each character has level 20, and each decision takes its first option.

`promises.js` finds the values in a sentence, and `test/helpers/rule-coverage.mjs` adds uses, actions and spells. A change of these two files changes the numbers without a change of the app. Then store the result again.

Some values stay text on purpose, for example a value of another creature or one that only the DM can decide. `test/helpers/text-on-purpose.mjs` names each of them with its reason. The count does not call them missing, and the list shows the reason in `onPurpose`. There are few reasons, and the file explains them. Before you add an entry, read the text of the feature. If a reader can find the value, change the reader.

A value behind a Decision counts too. The count answers each Decision, Mode and state with options of the feature, and looks at the sheet after each answer. A feature with a list of options is complete only if each option is on the sheet.

### List every rules text

`scripts/rule-list.mjs` writes a list of all rules texts with what the app applies of each one. Use it to find what is open, and to see the effect of a change in seconds.

`FIVETOOLS_DIR=/path/to/5etools HOMEBREW_DIR=/path/to/files node scripts/rule-list.mjs --out /path/outside`

The list also has spells, items, magic variants, backgrounds and the features of sidekicks. The states are the ones of the table above. The folder gets one file for each origin: `official.json.gz`, `partner.json.gz` and `homebrew.json.gz`. The files have the texts of the books. Keep them outside the repository and do not share them. The script refuses a folder in the repository.

The script keeps the lines of the last run. An entry counts again only in these cases:

- Its data changed, or the official books changed.
- The code changed, and a reader of `test/helpers/text-readers.mjs` gives another result for one of its texts.
- One of the files that say what counts changed: `promises.js`, `only-text.js`, `rule-coverage.mjs`, `text-on-purpose.mjs` or `rule-list.mjs`.

| Run over the official books, 4 processor cores | Time |
|---|---|
| First run, or `--all` | 90 seconds |
| After a change of a reader | 12 to 27 seconds |
| Without a change | 3 seconds |

While you work on one kind of rule, `--open` counts again only the entries that missed a value.

A change outside of the readers, such as in `shared/engine/collect`, does not show in the results of the readers. The last line of the script then says how many entries have a result from older code. Run it with `--all` before you trust the numbers or finish the work.

`--find "wild shape"`, `--book XPHB`, `--kind item` and `--state text,part` show some lines of the list. `--texts` also shows their texts.

The list is not exact in these points:

- A spell counts by its row on the sheet: attack, saving throw, dice and the growth at higher levels. An effect on other creatures does not count.
- An item counts for a character who uses it. A score that an item sets and most effects of potions do not count as a value yet.
- A sidekick is an NPC. Its proficiencies, scores, attacks, armor class and spells count when a level changes them. For all other values, the text in the stat block is enough. After a change in `shared/npc`, run the script with `--all`.

### Legal notice and privacy notice

The hosted edition can have a page `legal.html` with a legal notice (Impressum) and a privacy notice. The last line of each page then links to it. The text is in `client/legal-page.html`. Name, address and email of the operator are not in the repository. The build takes them from the environment:

1. In the repository, select **Settings > Secrets and variables > Actions > New repository secret**.
2. Create `LEGAL_NAME`, `LEGAL_ADDRESS` and `LEGAL_EMAIL`. The address can have more than one line.
3. Start the workflow "CI" on the branch `main`, or push to it.

- Without these values, the page and the links are not in the build. With only a part of them, the build stops.
- The values are public on the page. They are secrets only so that the log of a run does not show them.
- The privacy notice describes a page on GitHub Pages with the broker of PeerJS. When you use another web server or another broker, or when the app connects to a new host, change the text.

### Test page

The test page is the hosted edition of a branch. It lies in the folder `test/` beside the real page, for example `https://<owner>.github.io/adventurers-ledger/test/`. Everybody who knows the address can open it. The header shows "Test page" and the commit.

1. Push the branch.
2. Start the workflow "Test page" on GitHub: "Actions", "Test page", "Run workflow", branch `main`. Enter the name of the branch that you want to test.

- The test page has its own storage in the browser. It does not read or change the characters of the real page. `client/src/lib/test-page.js` does this. To test with your characters, use "Save all to a file" on the real page and load the file on the test page.
- The real page stays the same. The workflow builds it again from the last good commit of `main`.
- The next push to `main` removes the test page. Its data stays in the browser. Start the workflow again to get the page back.
- The workflow does not run the tests. Run them before you start it.

### Service worker of the hosted edition

`client/hosted-sw.js` keeps the page in the browser of each visitor. A fault there stays with the visitors, so know these points before you change it.

- With a connection, the page always comes from the web server. The kept version is only for a start without an answer, or for an error of the web server. Never change this order.
- The browser looks for a new `sw.js` at each start. The worker takes the new version only when all files load and their hashes are right. When one file fails, the old version stays, and the next start tries again.
- The new worker waits until no page is open. Do not call `skipWaiting`: in Chrome, a page that starts at the wrong moment then stays empty. The old worker can start the new version without a connection, because it finds the files of all versions.
- To take the worker away, build a version without `sw.js` and without the call of `register`. At the next start with a connection, the old worker sees that the script is gone. It then deletes its caches and removes itself.
- Do not change files after the build when the worker has them in its list: `index.html`, `assets/` and `lib/peerjs.js`. `test-page.yml` changes only the manifest, which is not in the list.
- `test/hosted/offline.spec.js` tests all of this with two versions of the page.

## Why it is built this way

Know the reason before you change one of these points.

| Decision | Reason | Change it when |
|---|---|---|
| No npm packages at run time, except React, and PeerJS in the hosted edition | Fewer updates and a smaller risk from foreign code. The app must still start after years without care. | A package replaces much own code and is well maintained |
| JSON files, no database | A play group has little data. Backup is a copy of a folder. | Many groups share one server. All documents are in memory. |
| Only decisions are stored | A corrected rule corrects every character. Nothing can contradict. | Never without a plan for all old characters |
| The newest value of a field wins | The player and the DM can change a character at the same time without a question | Two changes of one number must add up on the server too. The static edition does this for coins and quantities (`counts.js`). |
| The rules run in the browser | The sheet reacts at once, and the server stays small | The server must check rules, not only the form |
| The editions without a server run the real API | One set of rules and checks for all editions | The stand-ins for Node become larger than an own backend |
| Rule texts are read with fixed sentence forms | A missing bonus is better than a wrong one | 5etools gets a field for it |

## Weak points

- The tests in one file of `test/static` build on each other. After one failure, the later tests of the file do not run.
- The curated rules depend on English feature names. Data in another language gets no curated rules.
- There is no type check. The linter finds errors and long lines and functions, but it does not check the rest of the style. The style is: tabs, double quotes, a space before the parentheses of a function definition, comments in short English sentences.
- The Foundry export has no automatic test inside Foundry. The open points are in [FOUNDRY.md](FOUNDRY.md).
- `npm run test:links` and `npm run test:sheet` need the network, so no automatic check runs them. Run them before each release.
- `npm run test:realdata` needs a 5etools copy, so no automatic check runs it. Run it after each change of the engine or the data build.

Open work is in [GitHub Issues](https://github.com/binarydesu/adventurers-ledger/issues). `CLAUDE.md` and `docs/agents` are instructions for coding agents. The hard rules in `CLAUDE.md` count for people too.

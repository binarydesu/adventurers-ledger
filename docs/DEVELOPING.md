# Develop the static edition by hand

This page is for a person who writes the code without a coding agent. It takes the static edition, the page in a 5etools
site, as the example. It explains the ideas in the code, shows how to work with it each day, and goes through example
changes. [STATIC.md](STATIC.md) explains the parts of this edition.

Most of the code is the same in all editions. A change of a rule or a page that you make here also comes to the server
edition and to the hosted edition.

## 1. What you need

| Tool | What for |
|---|---|
| Node.js 22 or newer | Server, build and tests |
| Git | Versions |
| An editor | The project has no special settings. Set it to tabs. |
| A browser with developer tools | The app itself |

You must know JavaScript modules, `async` and `await`, and the basics of React (components, `useState`, `useEffect`).
You do not need TypeScript, a CSS framework or a state library, because the project has none.

You do not need a copy of 5etools for most changes. The tests write invented data: a class "Fighter" of the source
`TST`, a species "Testling" and so on. For a change of the styles, the menu or the homebrew, get a copy of 5etools too.
Keep it outside of this repository.

## 2. Set up

```sh
npm ci
npm test
npx playwright install chromium
```

`npm test` takes one to two minutes. If it is green, your computer is ready.

### Work with invented data

Open two terminals. In the first one, start a build that runs again after each change:

```sh
npx vite build client --mode static --watch
```

In the second one, start the small test site:

```sh
node test/static/site-server.mjs
```

Open `http://127.0.0.1:8098/ledger.html`. After a change, wait for the line "built in" in the first terminal. Then load
the page again.

### Work in a real 5etools site

Give the test server the folder of your 5etools copy:

```sh
node test/static/site-server.mjs /path/to/5etools
```

The server takes `ledger.html`, `js/ledger` and `css/ledger` from your build, and all other files from the 5etools copy.
It changes nothing in the copy. The page then has the real menu, the real styles and the real data.

If the copy has a service worker, the browser can show old files. In the developer tools of Chrome, select
"Application", "Service workers", "Bypass for network".

## 3. The map

```text
shared/          code for the server and the browser
  engine/        the rules of the game
  npc/           NPCs and sidekicks
  foundry/       export to and import from Foundry VTT
  pdf/           PDF files and the official sheet
server/          the API, the storage, the accounts
  data/          reads 5etools files and builds the rules data
client/demo/     the demo of the hosted edition: the free rules (srd/) and invented characters
client/src/      the React app
  pages/         one file for each page
  components/    parts of pages, in folders by area
  lib/           code of the browser without a picture on the screen
  backend/       the connection to the server, or the code that takes its place
  i18n/en.js     all texts
test/            unit, server, browser and real-data tests
scripts/         start, build and packages
  srd/           makes the free rules of the demo
```

The imports go in one direction. `shared` imports nothing from `server` or `client`. `server` imports only from
`shared`. `client` imports from `shared`, and in the editions without a server also from `server`.

The parts of the static edition are in these places:

| Place | Content |
|---|---|
| `client/ledger.html` | The page with the frame of the site |
| `client/public-static/css/ledger/site.css` | The border between the styles of the site and of the app |
| `client/src/backend/static.js` | The entry: data, requests, pictures |
| `client/src/backend/static/site-source.js`, `site-content.js` | What the app reads from the site |
| `client/src/backend/static/site-hover.js`, `site-manager.js`, `site-encounters.js`, `site-roller.js` | The parts of the site that the pages use: hover windows, the windows for homebrew, the lists of the Bestiary and the dice roller |
| `client/src/backend/static/` | Store, API and direct connection in the browser |
| `client/vite.config.js` | The build, with the changes of names and styles |
| `test/static/` | The browser tests and the small test site |

Each file starts with a comment that says what the file does. Read this comment before the code.

To find the code of something on the screen:

1. Search the text in `client/src/i18n/en.js`. You get a key such as `clocks.title`.
2. Search the key in `client/src`. You get the component.
3. Look for `get(`, `post(`, `patch(` or `useApp()` in the component. You get the source of its data.

## 4. Three objects that you must know

### The character

`newCharacter()` in `shared/character.js` shows the form. A character has only what the player decided, for example:

```js
{
	name: "Try",
	ruleset: "2024",
	species: {key: "testling|tst"},
	levels: [{class: "fighter|tst", hp: null}],
	choices: {"L1:class:skill:0": ["athletics", "survival"]},
	pools: {mastery: ["longsword|tst"]},
	inventory: [{id: "a", ref: "chain mail|tst", qty: 1, equipped: true}],
	state: {hp: {current: null, temp: 0}},
}
```

There is no armor class and no attack bonus in it. `state` has what changes during play, such as hit points and used
slots.

A key such as `chain mail|tst` is the name and the source in lower case. The function `entKey` in `shared/util.js` makes
it.

### The index

`createIndex(bundle)` in `shared/engine/data-index.js` makes maps from the rules data: `idx.spells`, `idx.items`,
`idx.classes` and so on. The keys are the ones from above.

### The result

`evaluate(character, idx)` in `shared/engine/evaluate.js` computes everything else. It is a pure function: the same
input gives the same result, and it changes nothing.

| Part of the result | Content |
|---|---|
| `sheet` | All values: `hp`, `ac`, `attacks`, `spellcasting`, `resources` and so on |
| `choices`, `pools` | The decisions. `missing: true` means that the player must still decide. |
| `features` | The features that the character has |
| `warnings` | Notes for the player |

### Try it

Save this file as `try.mjs` in the main folder and run `node try.mjs`. Do not commit the file.

```js
import {fixtureIndex} from "./test/helpers/helpers.mjs";
import {evaluate} from "./shared/engine/evaluate.js";
import {newCharacter} from "./shared/character.js";

const {idx} = await fixtureIndex();
const hero = {
	...newCharacter({name: "Try"}),
	levels: [{class: "fighter|tst", hp: null}, {class: "fighter|tst", hp: null}],
};
const {sheet, choices, warnings} = evaluate(hero, idx);
console.log("hit points", sheet.hp.max, "armor class", sheet.ac.value);
console.log("open", choices.filter(c => c.missing).map(c => c.id));
console.log("counters", sheet.resources.map(r => [r.name, r.max]));
console.log("notes", warnings);
```

The output starts with `hit points 16 armor class 10`. Change the character and run the file again. This is the fastest
way to understand the engine.

## 5. How data moves

A page never writes to the database directly. For a character, the way is:

1. A component calls `update(nextCharacter)` or `setState(change)`, which come from `useCharacter` in
   `client/src/lib/character.js`.
2. The screen shows the new character at once, and `evaluate` runs again.
3. `diffFields` in `shared/character-fields.js` finds the fields that changed.
4. `client/src/lib/save-queue.js` collects these fields and sends them with `PATCH /api/characters/:id`.
5. `request()` in `client/src/backend/static.js` takes this request. It does not go to a network.
6. `client/src/backend/static/ledger.js` runs the route of `server/api.js`. The route checks the access, merges the
   fields with `mergeChanges` and validates the result.
7. `client/src/backend/static/store.js` writes the document into IndexedDB.
8. `client/src/backend/static/live.js` tells the page, the other tabs and the players at the table.

In the server edition, step 5 sends the request to the server, and steps 6 to 8 run there.

For other data, such as notes or clocks, a page loads with `get` and saves with `post`, `put` or `del` from
`client/src/lib/api.js`. The hook `usePageLoad` in `client/src/lib/page-load.js` handles the error of a load, and
`PageWait` in `client/src/components/ui.jsx` shows it with a button "Try again".

## 6. Example: a rule that is only in the text

*A class feature gives one hit point for each level, and the sheet does not count it.*

5etools has fields for many things. Everything else is only in the text of the feature, and a table in
`shared/engine/curated.js` tells the engine what it means.

1. Write a test in `test/unit/engine.test.js` that builds a character with this feature and checks `sheet.hp.max`. Run
   it and see it fail:

   ```sh
   node --test test/unit/engine.test.js
   ```

2. Add one row to `FLAT_EFFECTS`:

   ```js
   {feature: "Second Wind", origin: "class", cls: "fighter", hpPerClassLevel: 1},
   ```

3. Run the test again. With this row, `try.mjs` prints `hit points 18`.

The other tables work in the same way:

| Table | For |
|---|---|
| `FLAT_EFFECTS` | Bonuses to armor class, hit points, speed, initiative and attacks |
| `FEATURE_RESOURCES` | Counters with uses and a rest that gives them back |
| `AC_FORMULAS` | Other ways to compute the armor class |
| `FEATURE_MODES` | A choice that the player changes during play |
| `SPELL_EFFECTS` | Effects such as Bless |

If a feature is different in 2014 and 2024, set `ruleset`. If a rule is different, add a question with both answers to
`shared/engine/rule-differences.js`, and ask it with `ruleFor`. It has the conditions and exhaustion too. Write a test for each of the two.

If the engine must read a new field of the data, look at `evaluate` in `evaluate.js`. This function calls all parts in their order. The parts are in `shared/engine/collect`, and
`grants.js` there reads the fields that all kinds of entries share.

## 7. Example: a new field of a character

*A character gets a motto.*

1. In `validateCharacter` in `shared/character.js`, read the field. Old characters do not have it, so it must be
   optional:

   ```js
   ...optional("motto", c.motto ? str(c.motto, 80, "motto") : null),
   ```

   Without this line, the server removes the field.

2. In `shared/character-fields.js`, add `"motto"` to the list `WHOLE`. Without this step, the app never sends the field.

3. In `client/src/i18n/en.js`, add the name for the message that two devices changed the same field:

   ```js
   "conflict.field.motto": "Motto",
   ```

4. Add the input to a page. It calls `update({...char, motto: value})`.

5. Run the tests:

   ```sh
   node --test test/unit/save-merge.test.js test/unit/i18n.test.js test/server/old-files.test.js
   ```

   `old-files.test.js` loads characters that older versions saved. It fails if your change breaks them.

`shared/character-fields.js` has four kinds of lists. Take the one that fits:

| List | For | Example |
|---|---|---|
| `WHOLE` | One value | `name` |
| `MAPS` | An object. Each key is saved alone. | `choices` |
| `LISTS` | Objects with an `id`. Each object is saved alone. | `inventory` |
| `SETS` | Texts without an order | `favorites` |

If only the owner may see the field, add it to `PRIVATE` in the same file.

## 8. Example: a new function of a party

The clocks of a party are the smallest complete example. Copy their form:

| Step | File | What to see there |
|---|---|---|
| Form and limits | `shared/clocks.js` | One function checks the input for all editions |
| Routes | `server/clocks.js` | Check of the access, limit of the rate, body, validation, save, live event, answer |
| Registration | `server/api.js` | `registerClocks(router, …)` |
| Backup | `server/backup-party.js` | Without an entry in `PARTY_CONTENT`, the backup and the trash lose the data |
| Direct connection | `client/src/backend/static/answers.js` | Without an entry, the field never gets to a player at a table |
| Page | `client/src/components/party/Clocks.jsx` | Form, list and buttons |
| Texts | `client/src/i18n/en.js` | `clocks.…` |
| Tests | `test/server/notes.test.js`, `test/unit/static-table.test.js`, `test/e2e/party.spec.js` | The API, the direct connection, the page |

Two rules for each route:

- Check the access again after `await readJson(…)`. The party can change while the body arrives.
- If a user has no access to an object, answer "not found". Then nobody learns that the object exists.

## 9. Example: something from the 5etools site

*The app must read one more thing from the site.* For example, 5etools gets a new list that the user sets on a page of
the site.

1. Look in the source code of 5etools for a function that gives the value. Look for `globalThis.<name> =` in `js/`. Do
   not read the storage of the site directly, because its form can change.
2. Make sure that `client/ledger.html` loads the script with this function. If not, add the line with `vite-ignore`, in
   the same order as in another page of 5etools:

   ```html
   <script type="module" src="js/utils-brew.js" vite-ignore></script>
   ```

3. Read the value in `readSiteContent` in `client/src/backend/static/site-content.js`. This function runs after the
   scripts of the site. Use `?.` and `try`, because an older site does not have the function:

   ```js
   blocklist = site.ExcludeUtil?.getList() || [];
   ```

4. If the data build needs the value, send it to the worker in `build` in `client/src/backend/static.js`. Check it there
   in `data-worker.js`, because the user can load files of anybody.
5. Add a stand-in with the same name to `writeSite` in `test/static/site-server.mjs`, and write a test in
   `test/static/static.spec.js`.
6. Look at the result in a real 5etools site (part 2 of this page).
7. Add the new point of contact to the table in [STATIC.md](STATIC.md).

The hosted edition has the same function `readContent` in `hosted-source.js`. If both must have the value, change both
files.

## 10. Example: styles in the site

*A button looks correct in the test site, but not in the real one.*

1. Open the page in a real 5etools site and select the button in the developer tools.
2. Look which file wins:

| The rule comes from | What to do |
|---|---|
| `css/main.css` or `css/bootstrap.css`, without `!important` | `site.css` must take it back. Look if the button is inside of `#ledger-app`. A dialog outside of it needs `portalRoot()`. |
| `css/main.css` with `!important` | Add a rule for this class to the block `@layer vetools` in `site.css` |
| `css/ledger/ledger.css` | Change `client/src/styles.css`. This also changes the other editions. |

3. Add the same rule of the site to `css/bootstrap.css` or `css/main.css` in `writeSite` in
   `test/static/site-server.mjs`. Then a test can find the fault again.

Write normal selectors in `client/src/styles.css`, such as `.btn`. The build puts `#ledger-app` before them. For the
night mode, write `html.night .btn`. The build changes it for the site.

## 11. Example: a new page or dialog

1. Add the address to `ROUTES` in `client/src/lib/router.js` and the page to `Page` in `client/src/App.jsx`.
   Import the page with `part()` and `lazyComponent()`, as the others there. Then the first start does not load it.
2. Take the parts from `client/src/components/ui.jsx`: `Modal`, `Confirm`, `PageWait`, `Spinner`, `Banner`, `Icon`,
   `IntField`. They handle the focus, the keyboard and small screens.
3. Put all texts into `client/src/i18n/en.js`, and use `t("key")`. If the code uses an unknown key,
   `test/unit/i18n.test.js` fails.
4. Write the styles in `client/src/styles.css`. Use the variables such as `--c-link`, because they also have the colors
   of the night mode.
5. Look at the page with a width of 320, 390 and 1280 pixels.
6. Add the page or the dialog to `test/helpers/phone-pages.mjs`. This test finds text that is cut off.

A page that the 5etools site has already, such as a list of spells, does not belong into the static edition. If the
function is not possible in all editions, use the switches in `client/src/lib/edition.js`: `STATIC`, `IN_SITE` and
`HOSTED`.

## 12. Run the tests that you need

| You changed | Run |
|---|---|
| One module | `node --test test/unit/<name>.test.js` |
| One test by its name | `node --test --test-name-pattern "text of the name" test/unit/<name>.test.js` |
| A route | `node --test test/server/*.test.js` |
| A page | `npm run build:static && npm run test:static`, and `npm run build && npm run test:e2e` |
| Something in `client/src/backend/static` | `npm run build:static && npm run test:static`, and `WITH_DEMO=1 npm run build:hosted && npm run test:hosted` |
| One subject of the server edition | `npm run build && npm run test:e2e -- inventory` |
| One browser test of a party | `npm run test:static -- table.spec.js` |
| The stored documents, or the messages between the browsers | `node scripts/build-older.mjs <commit> <folder>`, and `OLDER_LEDGER=<folder> npm run test:static -- update` |
| The engine or the data build, with a 5etools copy | `FIVETOOLS_DIR=/path/to/5etools npm run test:realdata` |

The browser tests use the finished build. If you forget the build, you test the old code.

`test/e2e` has one file for each subject, for example `inventory.spec.js` or `npcs.spec.js`. Each file starts a server of
its own with empty storage, so three files run at the same time. Run one file, or one test by a part of its name:

```sh
npm run test:e2e -- inventory
npm run test:e2e -- -g "a pointer drag"
```

`flow()` at the top of a file makes what its tests need: the account, the character "Ser Test" and the party "Friday
Group". Its description and the helpers are in `test/helpers/flows.mjs`. A new test must also pass when it runs alone. If
tests build on each other, put them into one `test.describe` with the mode "serial", and run the whole group.

The tests in one file of `test/static` build on each other: each test uses what the tests before it made. Run the whole
file:

```sh
npm run test:static -- static.spec.js --headed
```

If a browser test fails, look at the picture and the trace in `test-results`:

```sh
npx playwright show-trace test-results/<folder>/trace.zip
```

Look at the first failure only. The later ones often follow from it.

## 13. Find a fault

| Place | How |
|---|---|
| Page | Developer tools of the browser. The files of the build have no readable names. For readable code, add `--minify false` to the build with `--watch`. |
| Data build | It runs in a worker. Select `data-worker.js` in the developer tools, or write `console.log` into `server/data/compendium.js`. |
| Engine | `try.mjs` from part 4, with `console.log` in the engine |
| Characters | Developer tools, "Application", "IndexedDB", `adventurers-ledger` |
| Homebrew does not show | The page "Roster" says which files the app found and which it does not use. In the console, `await BrewUtil2.pGetBrew()` shows what the site has. |
| Empty page | Look in the tab "Network" for a file with the status 404. `ledger.html` must be in the main folder of the site. |
| Party | Open the DM in one browser profile and the player in another one. Two tabs of one profile share the characters. |

## 14. The style of the code

There is no formatter. `npm run lint` finds errors, functions over 150 lines and lines over 160 characters. For the rest, write as the code around your change:

- Tabs, double quotes, semicolons.
- A space before the parentheses in a function definition: `function entKey (name, source)`. No space in a call.
- `const`, arrow functions for short functions, and early `return`.
- Names say what the value is. The words of the game are in `GLOSSARY.md`. Use them in the code too.
- A comment says why the code is so, or what a function gives back. It does not repeat the code.
- One place for each rule. Before you write a helper, search in `shared/util.js` and in the module of the area.

## 15. Traps

| Trap | What to do |
|---|---|
| The server freezes `Object.prototype`. An assignment such as `map["constructor"] = 1` then fails on a plain object. | Use a `Map` or `Object.create(null)` for names from outside. |
| Homebrew and the browsers of other persons can send anything. | Check the type and the limit of each value before you use it. |
| `server/api.js` also runs in the browser. | In this file and its imports, use only what `client/src/backend/static/node-shims.js` has. |
| A request goes out from the server. | Use `safeFetch` in `server/data/net-guard.js`. |
| The styles count only inside `#ledger-app`. | If a dialog must leave its place in the page, use `createPortal` with `portalRoot()` from `client/src/lib/page.js`. |
| The app starts before the scripts of the site are ready. | Read values of the site only in `readContent`, which waits for them. |
| The site scrolls a box and not the window. | Use `pageScroller()` from `client/src/lib/page.js`. |
| A new file in the build has a name of the site. | Put it into `js/ledger` or `css/ledger`. `scripts/package-site.mjs` stops for other places. |
| The service worker of the site gives old files. | Build it again after an update, or bypass it in the developer tools. |
| The id of a choice such as `L1:class:skill:0` is in the saved characters. | Never change such an id. |
| A test passes on your computer and fails on GitHub. | Wait in the test for what the user sees, not for a time. |

## 16. After a new version of 5etools

1. Update your copy of 5etools.
2. Run `FIVETOOLS_DIR=/path/to/5etools npm run test:realdata`.
3. Start `node test/static/site-server.mjs /path/to/5etools` and open the page.
4. Look at the header, the menu and the night mode.
5. Compare `client/ledger.html` with a normal page of 5etools, for example `statgen.html`. If the frame or the list of
   scripts is different, change `ledger.html`.
6. Add a homebrew file and a blocklist entry on the site. Load the Ledger again, and look at the numbers on the page
   "Roster".
7. Open a table and join it in another browser profile.

## 17. A day of work

1. Make a branch: `git switch -c my-change`.
2. Write a test that fails.
3. Change the code until the test is green.
4. Run the tests of part 12.
5. Look at the page in the browser, also in the night mode and in the size of a phone. After a change of the frame, the
   styles or the homebrew, look at it in a real 5etools site too.
6. Write one line for the user into the section "Unreleased" in `CHANGELOG.md`.
7. Commit. The first line says what is different after the change.
8. Push the branch and open a pull request. The workflow "CI" runs all tests in all browsers.

Open work is in [GitHub Issues](https://github.com/binarydesu/adventurers-ledger/issues).
`CLAUDE.md` and `docs/agents` are written for coding agents, but the hard rules in `CLAUDE.md` are also rules for
people.

Do not commit texts, tables or pictures from books, and do not commit passwords or private addresses. The repository is
public.

# Contributing

This page gets you from a fresh clone to a tested change. [CLAUDE.md](CLAUDE.md) has the hard rules in short form, for people and for coding agents.

To learn the code step by step, read [docs/DEVELOPING.md](docs/DEVELOPING.md). [docs/README.md](docs/README.md) lists all other documents.

## Start without your own data

You need Node.js 22 or newer. You do not need a 5etools copy: the tests write synthetic data.

```sh
npm ci
npm run build:static
node test/static/site-server.mjs
```

Open `http://127.0.0.1:8098/ledger.html`. This is the static edition with the synthetic data, without a login.

For the hosted edition, run `npm run build:hosted` (with the demo: `WITH_DEMO=1 npm run build:hosted`) and `node test/hosted/hosted-server.mjs`. Open `http://127.0.0.1:8096/adventurers-ledger/` and enter the address `http://127.0.0.1:8097/5etools/`.

For the server edition with hot reload, run `FIVETOOLS_DIR=/path/to/5etools npm run dev` and open `http://127.0.0.1:5173`. The first page creates the admin account.

## Find the right place

![The parts of the three editions](docs/overview.svg)

| You want to change | Look here |
|---|---|
| A rule that is different in 2014 and 2024 | `shared/engine/rule-differences.js` |
| Which entries and books belong to the 2014 or the 2024 rules | `shared/engine/rules-version.js` and `core-books.js` |
| A rule or a number on the sheet | `shared/engine`, entry point `evaluate.js` |
| A page | `client/src/pages` and `client/src/components` |
| A text | `client/src/i18n/en.js` |
| A route | The file of its subject in `server`, for example `characters.js`, `parties.js` or `accounts.js`. `server/api.js` registers all of them. |
| A right, or what a party or a character looks like for the client | `server/api-helpers.js` |
| The format of a character | `shared/character.js` and `shared/character-fields.js` |
| How the app reads 5etools data | `server/data` |
| The static edition, the hosted edition and the direct connection | `client/src/backend/static` |
| Where the hosted edition gets its data | `hosted-source.js`, `data-files.js`, `built-data.js` and `zip.js` in `client/src/backend/static`, page `client/src/pages/GameData.jsx` |
| The demo of the hosted edition | `client/demo`, `client/src/lib/demo.js`, the free rules in `scripts/srd`, tests in `test/unit/demo.test.js` and `test/hosted/demo.spec.js` |
| The service worker of the hosted edition | `client/hosted-sw.js`, `scripts/hosted-sw.mjs`, tests in `test/hosted/offline.spec.js` |

The static edition comes first ([ADR 0006](docs/adr/0006-other-editions-are-extras.md)). A change of a page, a rule or a route comes to the other editions too when that needs no more work. Use the switches of `client/src/lib/edition.js` where the editions differ.

## Make a change

1. Make a branch from the default branch.
2. Write a test that fails without your change. Then make the change. A change that depends on the rules needs tests for the 2014 rules and for the 2024 rules.
3. Run the tests that the table names.
4. Look at a changed page in a wide window, in the size of a tablet (820 pixels) and at a width of 390 pixels. `docs/UI-CHECKLIST.md` has the questions to ask.
5. Change the documents that the change touches. What all editions have is in `docs/FEATURES.md`. What only one edition has is in `docs/server`, `docs/static` or `docs/hosted`. A new feature in `docs/FEATURES.md` also needs an entry in `docs/FEATURE-TESTS.md`.
6. Add a line to the section "Unreleased" in `CHANGELOG.md`.
7. Open a merge request or pull request. Say what changes for the user and how you tested it.

| You changed | Run |
|---|---|
| Anything | `npm run lint` and `npm test` |
| A page of the server edition | `npm run build && npm run test:e2e`. For one subject, add the name of its file: `npm run test:e2e -- inventory`. |
| A page, the API or the static backend | `npm run build:static && npm run test:static`, and `WITH_DEMO=1 npm run build:hosted && npm run test:hosted` |
| Code of the rules, the PDF or the Foundry files, without a change of a result | `node scripts/compare-results.mjs origin/main`. It compares each value with the older code. With `FIVETOOLS_DIR`, it finds much more. |
| A pattern or a module that reads texts | `node scripts/compare-readers.mjs origin/main`. It shows each feature, trait, feat, option, item and spell from which the app now reads another value, also for all features of a class or a species together. Set `FIVETOOLS_DIR`, and `HOMEBREW_DIR` for a folder with homebrew. `test/unit/slow-patterns.test.js` tries each pattern with sentences that can make it slow. |
| The engine, and it must not lose a rule | `node scripts/rule-coverage.mjs`, before the change with `--save` and after it with `--compare`. It needs `FIVETOOLS_DIR`. See "Count what the app applies" in [docs/MAINTENANCE.md](docs/MAINTENANCE.md#count-what-the-app-applies). |
| What belongs to which rules version, or a list of options, without a change of a result | `node scripts/compare-offers.mjs origin/main`. It compares each list that a character or a shop offers in both versions. Set `FIVETOOLS_DIR`, and `HOMEBREW_DIR` for a folder with homebrew. |
| A field that the app saves | `node --test test/server/old-files.test.js`. It loads the files of older versions from `test/old-files`. |
| The rules or the data build, and you have a 5etools copy | `FIVETOOLS_DIR=/path/to/5etools npm run test:realdata`. `HOMEBREW_DIR=/path/to/files` adds your homebrew files to the check of the spell slots. |
| Links to GitHub repositories in the app | `npm run test:links`. It needs the network. |
| The official character sheet | `npm run test:sheet`. It loads the sheet from D&D Beyond into memory and fills it. |

The linter finds errors such as an unknown name, an unused import or a wrong hook. `eslint.config.mjs` has its rules. If a rule is wrong at one place, write a comment with the reason there. A function has at most 150 lines, and a line of code at most 160 characters. When the linter names a function, split it.

For the browser tests, the files that your change touches are enough on your computer. The CI runs all tests of the static edition in all browsers. Of the server edition it runs all tests in Chromium, without the walks over all pages on phones and tablets. Of the hosted edition it runs the start and the main functions. Wait until it is green for your last commit. The workflow "All editions" runs all tests of the other two editions each night. If you change something that only they have, start it by hand on your branch.

The browser tests need `npx playwright install chromium` once.

The CI runs the static edition in WebKit and Firefox too, and "All editions" does this with the hosted edition and the phone tests of the server edition. To do this on your computer, run `npx playwright install --with-deps webkit firefox` once, and then for example `PW_BROWSER=webkit npm run test:hosted`. A test that needs a function of Chromium says so with `onlyChromium` from `test/helpers/phone-pages.mjs`.

The computers of GitHub are slower than yours. Run a new browser test many times under load before you push it, for example `npm run test:hosted -- -g "name of the test" --repeat-each 10 --workers 4`. A test that fails one time in ten waits for the wrong thing: wait for what the user sees or for the saved value, not for a time.

## Use of AI

[README.md](README.md#how-this-project-uses-ai) says how this project uses AI. You can use AI for a contribution too. Say so in the pull request, understand each line, and test it.

## What does not go into the repository

- Game content: text, tables, pictures or data files from books, also not in a test or an example.
- Secrets, addresses of your own servers, and names from your own campaigns.
- New packages without a talk with the owner first.

Report a security problem in private. `SECURITY.md` says how. Do not describe it in an issue, a commit or a pull request.

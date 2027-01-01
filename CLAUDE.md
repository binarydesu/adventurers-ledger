# Adventurer's Ledger

Self-hosted D&D 5e character builder and party tracker for the 2014 and 2024 rules. It reads the 5etools data format.
Three editions come from the same code: the server edition, a static edition that is a page of a 5etools site, and a hosted edition that is a page of its own on any web server. First steps, a map of the code and the tests to run: `CONTRIBUTING.md`. A list of all documents: `docs/README.md`. Which edition to take and how they work: `docs/EDITIONS.md`, with the details in `docs/STATIC.md` and `docs/HOSTED.md`. Version plan: `docs/VERSIONS.md`. Recipes for the usual changes, outside dependencies and releases: `docs/MAINTENANCE.md`. Layers and the builder flow: `docs/ARCHITECTURE.md`. Threats and defenses: `SECURITY.md`. Changes per version: `CHANGELOG.md`.

## Hard rules

- The repository ships no game content, with one exception: `client/demo/srd` has the free rules (SRD 5.1 and SRD 5.2, CC BY 4.0) for the demo of the hosted edition. Only a hosted build with `WITH_DEMO=1` has the demo, and no other package has it. No other content of a book comes into the repository. Game data comes only from the 5etools source that the operator sets at runtime. Tests use the synthetic data that `test/fixtures/make-fixtures.mjs` writes. The script `scripts/srd/build.mjs` writes `client/demo/srd`. Change the script, not the files. Keep every local 5etools copy outside the repository, the release packages and the fixtures.
- The server uses Node built-ins only. The client uses `react` and `react-dom`. The hosted edition also ships the file of `peerjs`. Ask the owner before you add a dependency.
- `server/index.js` and `server/data/build-process.js` freeze `Object.prototype`. On a plain object, an assignment to an inherited name such as `toString` or `constructor` then fails. Use `Object.defineProperty`, `Object.create(null)` or a `Map`. Set `LEDGER_UNFROZEN=1` only to debug.
- Send all outbound HTTP through `safeFetch` in `server/data/net-guard.js`.
- Treat homebrew and 5etools data as untrusted input. The API never returns a data-source password.
- The static edition, the page of a 5etools site, comes first. Every change must work there, and it may use what only a 5etools site has. The hosted edition and the server edition are extras: they get what needs no more work, such as rules and calculations, and they still start and keep the data of the user. Fix security problems in all editions (`docs/adr/0006-other-editions-are-extras.md`). The static edition and the hosted edition run `server/api.js` in the browser, so `server/api.js` and the files that it imports use only the Node functions that `client/src/backend/static/node-shims.js` has.
- Every page and every function must work on a computer, a tablet and a phone, in Chrome, Edge, Firefox and Safari. Use nothing that only one browser has without a way for the others. Check a change in the sizes that `docs/UI-CHECKLIST.md` names. Name a device or a browser as tested only if a test or a person tested it.
- Partner content and homebrew in the 5etools format must always work, as well as the official books. A change of the rules or the data build must not read only the official sources. When you search the data for a missing rule, search partner content and homebrew too. What the app cannot apply, it names.
- A reported fault is an example of a kind of fault. Search the official books, partner content and homebrew of both rules versions for the same kind. Correct the kind in one place, and add a test for the kind, not only for the example.
- In a 5etools site, use the part that the site has, such as its filters or its dice roller, instead of a second one of our own.
- The 2014 rules count as much as the 2024 rules, also with partner content and homebrew. A change that depends on the rules needs tests for both versions. If a rule exists in only one version, a test shows that the other version does not get it.
- In the static edition and in the hosted edition, everything that comes over the direct connection of a party is untrusted. `client/src/backend/static/answers.js` builds it again field by field. A new field in an answer of the party API needs an entry there, or the pages of the players do not get it.

## Where things go

- Rules go in `shared/engine`, which has no dependency on the server or the client. The client imports it as `@shared/...` and runs `evaluate(char, idx)` in the browser. The server validates character documents with `shared/character.js`.
- `client/src/components` has one folder for each area. A part that several areas use is in the main folder. `shared/foundry`, `shared/npc` and `shared/pdf` have the modules of one subject. Helpers of the tests are in `test/helpers`.
- If you add or change a point where the static edition touches the 5etools site, change the table in `docs/STATIC.md`.
- Before you change a page or a dialog, read the rules in `docs/UI-CHECKLIST.md`. Add each new page and dialog to `test/helpers/phone-pages.mjs`.
- UI text goes in `client/src/i18n/en.js`. The game master is "the DM" in every text. `test/unit/i18n.test.js` fails when the code uses a key that `en.js` does not have. Translations: `docs/TRANSLATING.md`.
- Code that only one edition has: `client/src/backend/server.js` and `client/src/backend/static.js` stand behind the name `@backend`. `site-source.js` and `hosted-source.js` in `client/src/backend/static` stand behind the name `@source`. `own.jsx` and `site.jsx` in `client/src/edition` stand behind the name `@edition`: they have the parts of a page that the static edition takes from the 5etools site, such as the filter of the lists. Both have the same exports. The pages use the switches of `client/src/lib/edition.js`: `STATIC` (no server), `IN_SITE` (page of a 5etools site) and `HOSTED` (page of its own).
- The hosted edition has no button, preset or link for a copy of the 5etools data of others. `test/hosted` checks this. The owner decides about a change.
- `docs/server`, `docs/static` and `docs/hosted` have the README and the security page of one edition. The packages ship them, so they name only what this edition has, and they link only to each other. `docs/FEATURES.md` has what all editions share.
- Docs are English in ASD-STE100 style: short sentences, active voice, no semicolons, one name for one thing. The introduction in `README.md` is from the owner, in the words of the owner. The style does not count for it.
- A release changes the version in `package.json` and `package-lock.json` and adds a `CHANGELOG.md` section.

## Commands that need setup

- On your computer, run `npm run lint`, `npm test` and only the browser tests that your change touches. The CI runs all browser tests of the static edition in Chromium, Firefox and WebKit, and a part of the tests of the other two editions. The workflow "All editions" runs the rest each night and by hand. A change is ready only when the CI of its last commit is green: `gh api -X POST repos/{owner}/{repo}/actions/workflows/ci.yml/dispatches -f ref=<branch>` starts it for a branch.
- `FIVETOOLS_DIR=/path/to/5etools npm run test:realdata` tests the rules against real data. Without `FIVETOOLS_DIR`, every test skips.
- `npm run test:links` checks that the GitHub repositories in `client/src/lib/public-repos.js` are still there. It needs the network.
- `npm run test:sheet` loads the official character sheet from D&D Beyond into memory, checks its fields and fills it. `SHEET_PDF=/path/to/sheet.pdf` uses a local file. Never commit the sheet.
- Run `npm run build` before `npm run test:e2e`, because the e2e server serves `client/dist`. `E2E_PORT` sets the port. `PW_CHANNEL=chrome` uses the installed Chrome.
- `npm run build:static && npm run test:static` tests the static edition, with two browsers at one table. `node test/static/site-server.mjs` serves it with synthetic data on port 8098.
- `WITH_DEMO=1 npm run build:hosted && npm run test:hosted` tests the hosted edition. `node test/hosted/hosted-server.mjs` serves it on port 8096, with synthetic data on port 8097.
- `npm run build && node scripts/package-portable.mjs` writes the portable zip to `release/`.

## Agent skills

### Issue tracker

Tickets are GitHub Issues of this repository. They are public at once: create one only when the owner agreed. Do not describe a security vulnerability in a ticket. See `docs/agents/issue-tracker.md`.

### Triage labels

The tracker uses the five default roles as labels. See `docs/agents/triage-labels.md`.

### Domain docs

This repository has one context. `GLOSSARY.md` is the glossary. Where a skill says `CONTEXT.md`, use `GLOSSARY.md`. Do not create `CONTEXT.md`. ADRs go into `docs/adr/`. Smaller decisions of the owner are in `docs/DECISIONS.md`. See `docs/agents/domain.md`.

# Adventurer's Ledger

Self-hosted D&D 5e character builder and party tracker for the 2014 and 2024 rules. It reads the 5etools data format.
Layers and the builder flow: `docs/ARCHITECTURE.md`. Threats and defenses: `SECURITY.md`. Changes per version: `CHANGELOG.md`.

## Hard rules

- The repository ships no game content. Game data comes only from the 5etools source that the operator sets at runtime. Tests use the synthetic data that `test/fixtures/make-fixtures.mjs` writes. Keep every local 5etools copy outside the repository, the release packages and the fixtures.
- The server uses Node built-ins only. The client uses `react` and `react-dom` only. Ask the owner before you add a dependency.
- `server/index.js` and `server/data/build-process.js` freeze `Object.prototype`. On a plain object, an assignment to an inherited name such as `toString` or `constructor` then fails. Use `Object.defineProperty`, `Object.create(null)` or a `Map`. Set `LEDGER_UNFROZEN=1` only to debug.
- Send all outbound HTTP through `safeFetch` in `server/data/net-guard.js`.
- Treat homebrew and 5etools data as untrusted input. The API never returns a data-source password.

## Where things go

- Rules go in `shared/engine`, which has no dependency on the server or the client. The client imports it as `@shared/...` and runs `evaluate(char, idx)` in the browser. The server validates character documents with `shared/character.js`.
- UI text goes in `client/src/i18n/en.js`. `test/unit/i18n.test.js` fails when the code uses a key that `en.js` does not have. Translations: `docs/TRANSLATING.md`.
- Docs are English in ASD-STE100 style: short sentences, active voice, no semicolons, one name for one thing.
- A release changes the version in `package.json` and `package-lock.json` and adds a `CHANGELOG.md` section.

## Commands that need setup

- `FIVETOOLS_DIR=/path/to/5etools npm run test:realdata` tests the rules against real data. Without `FIVETOOLS_DIR`, every test skips.
- `npm run test:sheet` loads the official character sheet from D&D Beyond into memory, checks its fields and fills it. `SHEET_PDF=/path/to/sheet.pdf` uses a local file. Never commit the sheet.
- Run `npm run build` before `npm run test:e2e`, because the e2e server serves `client/dist`. `E2E_PORT` sets the port. `PW_CHANNEL=chrome` uses the installed Chrome.
- `npm run build && node scripts/package-portable.mjs` writes the portable zip to `release/`.

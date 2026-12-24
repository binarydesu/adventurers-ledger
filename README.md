# Adventurer's Ledger

A character builder, character sheet and party tracker for Dungeons & Dragons 5th edition.
It supports the 2014 rules and the 2024 rules. It reads all game data from a 5etools copy that you
choose. The app itself contains no game content.

Players build and play their characters in the browser. The Dungeon Master (DM) sees the party live and runs
initiative. [docs/FEATURES.md](docs/FEATURES.md) lists the features.

## Three editions

One repository builds all editions from the same code. A feature of the rules, the sheet or the party page comes to all of them.

![Both editions share the pages, the rules engine, the API and the data build. They differ in the backend, the storage, the parties and the source of the data.](docs/overview.svg)

The hosted edition is the static edition without the 5etools site around it.

| | Server edition | Static edition (prototype) | Hosted edition (prototype) |
|---|---|---|---|
| What it is | An own server with accounts | A page of a 5etools site, without a Ledger server | A page of its own, for example on GitHub Pages |
| Build | `npm run build` | `npm run build:static` | `npm run build:hosted` |
| Game data | A folder or an address that the admin sets | The data of the site | A ZIP or an address that each person selects |
| Characters | On the server | In the browser of each person | In the browser of each person |
| Parties | Over the server | Over a direct connection between the browsers | Over a direct connection between the browsers |
| Homebrew and blocklist | Upload and content list of the server | The ones that you set on the 5etools site | Homebrew files from the device, no blocklist |
| Package | `node scripts/package-portable.mjs` | `node scripts/package-site.mjs` | The folder `client/dist-hosted` |
| Install and use | [docs/server/README.md](docs/server/README.md) | [docs/static/README.md](docs/static/README.md) | [docs/hosted/README.md](docs/hosted/README.md) |
| Security | [docs/server/SECURITY.md](docs/server/SECURITY.md) | [docs/static/SECURITY.md](docs/static/SECURITY.md) | [docs/hosted/SECURITY.md](docs/hosted/SECURITY.md) |

Take the server edition if your group wants accounts and one place for all characters. Take the static edition if you
have a 5etools site and do not want to run a Ledger server. Take the hosted edition if you want neither of them.

## Development

```sh
npm ci
npm run dev                  # API on :8080, client with hot reload on :5173
npm test                     # unit and server tests with synthetic data
npx playwright install chromium
npm run test:e2e             # browser tests
npm run build:static && npm run test:static   # the static edition
npm run build:hosted && npm run test:hosted   # the hosted edition
FIVETOOLS_DIR=/path/to/5etools npm run test:realdata   # checks against your own 5etools copy
npm run test:sheet                                     # loads the official character sheet and fills it
npm run test:links                                     # checks that the linked GitHub repositories are still there
```

The tests use synthetic data. The repository never contains 5etools data.

| Folder | Content |
|---|---|
| `shared/engine` | Rules engine without framework: data index, character evaluation, randomizer, generators |
| `shared` | Character format, validation, dice |
| `server` | HTTP server, accounts, storage, live updates, data loader and build |
| `client` | React web app |
| `test` | Unit, server, browser and real-data tests |
| `portable`, `scripts` | Start scripts, packaging, backup |

[CONTRIBUTING.md](CONTRIBUTING.md) helps you with the first change. [docs/MAINTENANCE.md](docs/MAINTENANCE.md) is for a person who takes care of the code: how the parts work together, recipes for usual changes, and help when something fails. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the design.

## License

MIT, see [LICENSE](LICENSE). [NOTICE.md](NOTICE.md) lists third-party code.

Adventurer's Ledger is unofficial fan software. It is not affiliated with Wizards of the Coast or the 5etools project.

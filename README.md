# Adventurer's Ledger

A character builder, character sheet and party tracker for Dungeons & Dragons 5th edition, for the 2014 rules and the 2024 rules.
It runs in the browser, on a computer, a tablet or a phone.

- **Players** build a character step by step and play with the sheet.
- **The Dungeon Master (DM)** sees the party live, prepares encounters and runs the initiative.

The app contains no game content. It reads all game data from a 5etools copy that you choose.

**[Open the app](https://binarydesu.github.io/adventurers-ledger/)** · [Download](https://github.com/binarydesu/adventurers-ledger/releases/latest) · [Features](#features) · [Editions](#three-editions) · [Changes](CHANGELOG.md)

| Builder | Party |
|---|---|
| ![The builder with its steps on the left, a list of classes with a description in the middle, and the live preview of the character on the right](docs/screenshots/1-builder.png) | ![The page of a party with two characters, their hit points, armor class, passive values, spell slots and resources](docs/screenshots/3-party-table.png) |

The pictures show synthetic test data.

## Start

1. Open [the app](https://binarydesu.github.io/adventurers-ledger/). This is the hosted edition. It needs no account and no installation.
2. Choose your rules data: the address or a ZIP file of a 5etools copy. You do this once in each browser.
3. Create a character, or create a party and invite your players with a link.

Your characters are only in your browser. "How to keep them safe" on the page "Roster" shows how to keep them for a long time:

- Save all characters to a file from time to time.
- In Chrome and Edge, let the app save your changes automatically to a file in a folder that you choose.
- Install the page as an app.

The [README of the hosted edition](docs/hosted/README.md) explains the sources, the parties and the backup.

To run the app on your own server or in your own 5etools site, see [Three editions](#three-editions).

## Features

All editions have these features. [docs/FEATURES.md](docs/FEATURES.md) has the full list with the details. It also says [what version 1 promises](docs/FEATURES.md#what-version-1-promises) and which versions of browsers, Node.js, 5etools and Foundry VTT are tested.

### Build a character

- Guided steps, quick build, random character, or import of a character
- Levels 1 to 20, with more than one class
- A live preview, and a list of the decisions that are still open
- A dice button for each decision, and one click that fills all of them
- Ability scores by standard array, point buy, dice or by hand
- Lists with search and filters, and a window that compares options side by side
- Custom backgrounds, optional class features and a choice of the allowed sources
- Generators for names and backstories, and an editor for a picture in pixel art or a crest
- A private plan for later levels

### Play with the sheet

- Hit points, hit dice, death saves, rests, conditions and concentration
- One list for your turn: weapons, spells and features by action, bonus action and reaction
- Dice rolls with a click on an ability, a save, a skill or an attack
- Spells by level with slots, and a spellbook view for the next long rest
- Effects such as Bless and Guidance, which the values and the rolls count
- Inventory with bags, weight, coins, attunement and spell scrolls
- Companions and Wild Shape with a monster browser
- Favorites, custom modifiers and counters, and a private journal

### Play as a party

- Live view of all characters with hit points, armor class, passive values, spell slots and conditions
- Initiative for characters and monsters, which the players see too
- A dice log, shared and private notes, and clocks that show the progress of a danger or a plan
- A treasury with coins and loot that the players claim
- Levels free, by milestone or by experience points

### Run the game as the DM

- Encounter planner with the difficulty by the 2014 or the 2024 rules, and monsters that arrive in a later round
- NPCs from a copy of a monster or from an empty form, with a live stat block
- Sidekicks with a class and levels, which you can share with your players
- Stat blocks in the initiative, "Undo" for the last steps, and a note with the result of a fight
- Loot drops with a generator, an equipment shop and own roll tables
- Secret rolls that you can show to the players later
- Allowed sources and variants of the rules for each party, for example spell points

### Homebrew, print and export

- Homebrew in the 5etools format, with a data check that names what the app cannot apply
- Printable sheet, PDF and spell cards in the size of a trading card
- Fills your own copy of the official 2024 character sheet
- Export to Foundry VTT and import from it, see [docs/FOUNDRY.md](docs/FOUNDRY.md)
- A trash that keeps deleted characters and parties for 30 days

## Three editions

One repository builds all editions from the same code. A new feature of the rules, the sheet or the party page comes to all of them.

- Take the **hosted edition** if you want to start at once, or if you want one page for everybody.
- Take the **server edition** if your group wants accounts and one place for all characters.
- Take the **static edition** if you have a 5etools site and do not want to run a Ledger server.

| | Hosted edition (prototype) | Server edition | Static edition (prototype) |
|---|---|---|---|
| What it is | A page of its own on any web server, for example GitHub Pages | An own server with accounts | A page of a 5etools site, without a Ledger server |
| Characters | In the browser of each person | On the server | In the browser of each person |
| Parties | Over a direct connection between the browsers | Over the server | Over a direct connection between the browsers |
| Homebrew and blocklist | Each person adds homebrew files. There is no blocklist. | Upload and content list of the server | The ones that you set on the 5etools site |
| Install and use | [docs/hosted/README.md](docs/hosted/README.md) | [docs/server/README.md](docs/server/README.md) | [docs/static/README.md](docs/static/README.md) |
| Security | [docs/hosted/SECURITY.md](docs/hosted/SECURITY.md) | [docs/server/SECURITY.md](docs/server/SECURITY.md) | [docs/static/SECURITY.md](docs/static/SECURITY.md) |
| Build | `npm run build:hosted` | `npm run build` | `npm run build:static` |
| Package | The folder `client/dist-hosted` | `node scripts/package-portable.mjs` | `node scripts/package-site.mjs` |

![The server edition and the static edition share the pages, the rules engine, the API and the data build. They differ in the backend, the storage, the parties and the source of the data.](docs/overview.svg)

The picture does not show the hosted edition. It has the parts of the static edition, but each person chooses the source of the data.

## Development

You need Node.js 22 or newer.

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

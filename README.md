# Adventurer's Ledger

I wanted a character builder of my own, one that works without a license (Foundry VTT) and without a subscription (D&D Beyond). It should make it easier to build characters. It should also be a tool for DMs and players at the game evening, and that is why it works together with 5etools. [COMP/CON](https://compcon.app), the character builder for the Lancer RPG, was an inspiration.

D&D 5e character builder, sheet and party tracker for the 2014 and 2024 rules, with data in the 5etools format.

- **Players** build a character step by step and play with the sheet.
- **The Dungeon Master (DM)** sees the party live, prepares encounters and runs the initiative.

It runs in the browser. The goal is that every page works well and looks right on a computer, a tablet and a phone, in all common browsers. [Tested versions](docs/FEATURES.md#what-version-1-promises) shows what the tests cover today. The app contains no game content. It reads all game data from a 5etools copy that you choose.

**[Try the demo](https://binarydesu.github.io/adventurers-ledger/?demo#/c/demo-mara/sheet)** · **[Open the app](https://binarydesu.github.io/adventurers-ledger/)** · [Download](https://github.com/binarydesu/adventurers-ledger/releases/latest) · [Guide with pictures](docs/guide/README.md) · [All features](docs/FEATURES.md) · [Changes](CHANGELOG.md)

| Builder | Sheet |
|---|---|
| ![The builder with its steps on the left, the list of classes, and the preview of the character on the right](docs/screenshots/1-builder.png) | ![The sheet of a fighter with hit points, ability scores, skills and the list of actions](docs/screenshots/2-sheet.png) |

| Party | Initiative |
|---|---|
| ![The page of a party with two characters and their values](docs/screenshots/3-party-table.png) | ![The initiative with monsters and characters](docs/screenshots/5-initiative.png) |

The pictures show the static edition with the free rules (SRD 5.2, CC BY 4.0), see [NOTICE.md](NOTICE.md). The [guide](docs/guide/README.md) explains the functions with more pictures. The demo has the free rules of 2014 and 2024, so it needs no 5etools copy.

## Start

1. Open [the app](https://binarydesu.github.io/adventurers-ledger/). It needs no account and no installation.
2. Choose your rules data: the address or a ZIP file of a 5etools copy. You do this once in each browser.
3. Create a character, or create a party and invite your players with a link.

Your characters are only in your browser, so save them to a file from time to time. "How to keep them safe" on the page "Roster" shows more ways.

## What it does

- Builds characters from level 1 to 20 for both versions of the rules, and shows each decision that is still open. The goal is that the 2014 rules work as fully as the 2024 rules, also with homebrew and partner content.
- Puts weapons, spells and features for your turn into one list, by action, bonus action and reaction
- Counts effects such as Bless and Guidance in the values and in the rolls
- Shows the DM all characters live, and runs an initiative that the players see too
- Connects the browsers of a party directly, so a group can play without a server
- Plans encounters, NPCs, sidekicks and loot for the DM
- Changes the rules for a party, for example spell points or longer rests
- Reads homebrew and partner content in the 5etools format, and names what it cannot apply. The goal is that both work as well as the official books.
- Fills your own copy of the official 2024 character sheet, and exports to [Foundry VTT 14](docs/FOUNDRY.md)

[docs/FEATURES.md](docs/FEATURES.md) has the full list, the tested versions and [what version 1 promises](docs/FEATURES.md#what-version-1-promises).

## Three editions

- The **[static edition](docs/static/README.md)** is a page of your own 5etools site. (Prototype)
- The **[hosted edition](docs/hosted/README.md)** is one web page for everybody. It is the app behind the link above. (Prototype)
- The **[server edition](docs/server/README.md)** has accounts and one place for all characters of your group.

[docs/EDITIONS.md](docs/EDITIONS.md#which-edition-to-take) compares them.

## Help and feedback

- **Problems and ideas:** open an [issue](https://github.com/binarydesu/adventurers-ledger/issues/new/choose). Say which edition and which version you use. The version is at the bottom of each page.
- **Security problems:** report them in private, as [SECURITY.md](SECURITY.md) says.

[binarydesu](https://github.com/binarydesu) maintains the project in their free time. [docs/VERSIONS.md](docs/VERSIONS.md) shows what comes next.

## How this project uses AI

Everything in this repository is made with AI: Claude, a model from Anthropic, writes the code, the tests and the documents, and it made the icon too. My part is this:

- **Goals:** I decide what the app does. For example, the 2014 rules and homebrew must work as well as the 2024 rules and the official books.
- **Design:** I set how the app looks and feels. The page in a 5etools site looks like 5etools, lists have column headings, and text keeps a distance from the edges.
- **Maintenance:** I care that the project stays maintainable. I asked for a review of the whole project, for the split of large files and for readable code. I approve the plan before a large rebuild. I have looked at the code, but I do not have the skills to judge if it is good or bad.
- **Testing:** I mostly check the UI: if it is easy to build a character, and if all functions work the way I imagined them.
- **Releases:** I decide when a version comes out.

So far, I went through all of this alone. No group has played with the app yet, and there is no feedback from other DMs or players. If you try it, [tell me how it went](https://github.com/binarydesu/adventurers-ledger/issues/new/choose).

## Development

You need Node.js 22 or newer, and no 5etools copy. Run `npm ci` and `npm test`. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to make a change, and [docs/README.md](docs/README.md) lists all documents.

## License

MIT, see [LICENSE](LICENSE). [NOTICE.md](NOTICE.md) lists third-party code. Adventurer's Ledger is unofficial fan software. It is not affiliated with Wizards of the Coast or the 5etools project.

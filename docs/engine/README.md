# The engine without the app

This folder is for developers who want to use parts of Adventurer's Ledger in their own tool, with their own user
interface or with none. The engine reads data in the 5etools format and calculates characters for the 2014 and the 2024
rules. The repository and its code have the MIT license, see [LICENSE](../../LICENSE).

| Document | Content |
|---|---|
| This page | The parts, a first example, what you can take alone, and the limits |
| [DATA.md](DATA.md) | Build the rules data from a 5etools folder and homebrew, and make the index |
| [CHARACTER.md](CHARACTER.md) | The character document: the input |
| [RESULT.md](RESULT.md) | The result of `evaluate`: sheet, decisions, features, warnings |
| [PLAY.md](PLAY.md) | Functions that change a character: decisions, levels, rests, casting, counters, dice |
| [MODULES.md](MODULES.md) | Each module with its task and its exports. A script writes it. |

## The parts

```
data in the 5etools format (folder or URL) + homebrew
        |
  server/data      buildCompendium()   one JSON bundle          Node.js
        |
  shared/engine    createIndex()       lookup maps              any JavaScript runtime
        |
  shared/engine    evaluate()          sheet and decisions      any JavaScript runtime
        |
  shared/          PDF, Foundry files, stat blocks, NPCs        any JavaScript runtime
```

The folder `shared` imports nothing from outside of itself, no package and no module of Node.js. It needs Web Crypto
(`globalThis.crypto`) for random numbers. The folder `server/data` uses modules of Node.js.

## First example

You need Node.js 22 or newer. No package is necessary.

```sh
node scripts/engine-example.mjs
node scripts/engine-example.mjs /path/to/5etools --class Wizard --ruleset 2014 --level 3
```

Without a folder, [the script](../../scripts/engine-example.mjs) reads the free rules (SRD 5.1 and SRD 5.2, CC BY 4.0)
in `client/demo`. It does these steps:

```js
const built = await buildCompendium(new DataLoader({dir}), []);       // server/data
const idx = createIndex(JSON.parse(built.json));                      // shared/engine/data-index.js
const char = randomCharacter(idx, {ruleset: "2024", level: 5});       // shared/engine/random-character.js
const {sheet, choices, pools, warnings} = evaluate(char, idx);        // shared/engine/evaluate.js
```

## What you can take alone

A module needs the modules that it imports. The numbers are files and lines with all imports, measured in January 2027.

| You want | Entry module | Files | Lines |
|---|---|---|---|
| A dice parser and roller | `shared/dice.js` | 1 | 200 |
| A QR code | `shared/qr.js` | 1 | 300 |
| A small PDF writer | `shared/pdf/pdf.js` | 2 | 500 |
| Small, safe stat blocks from bestiary entries | `shared/monster-stat.js` | 2 | 600 |
| `_copy`, `_mod` and `_versions` of the 5etools format | `server/data/copy.js` | 3 | 1,000 |
| Lookup maps over a bundle | `shared/engine/data-index.js` | 4 | 1,000 |
| Rating of a fight and suggestions of monsters | `shared/engine/encounter.js` | 8 | 1,800 |
| A check and repair of 5etools and homebrew entries | `shared/engine/data-check.js` | 15 | 2,100 |
| Random treasure | `shared/engine/loot-generator.js` | 19 | 2,800 |
| What a cast can spend, and the dice of a spell | `shared/engine/casting.js` | 60 | 8,400 |
| Validation of a character document | `shared/character.js` | 80 | 11,600 |
| A character sheet as a PDF | `shared/pdf/sheet-pdf.js` | 70 | 10,900 |
| The complete rules | `shared/engine/evaluate.js` | 210 | 26,000 |

## Texts

The engine gives names from the data as they are. It gives its own words as keys, such as `choice.skills` or
`warn.attunement`, with `params`. The English texts are in `client/src/i18n/en.js`. That file has no imports:

```js
const text = (key, params = {}) => (en[key] || key).replace(/\{(\w+)\}/g, (all, name) => params[name] ?? all);
```

## Safety

Homebrew and 5etools data are untrusted input. If you take the engine, also do this:

- Call `Object.freeze(Object.prototype)` before you process data, as `server/data/build-process.js` does.
- Build the data in a separate process with limits for memory and time, if strangers can give you homebrew.
- Send each request to an address of a user through `safeFetch` in `server/data/net-guard.js`.
- Check each character that you get from outside with `validateCharacter` in `shared/character.js`.
- Escape each text from the data before you show it. Texts have 5etools tags such as `{@spell Fireball}`, see
  `shared/tags.js`.

## Limits

- There is no package and no single entry module. Take the folders `shared` and `server/data` with their paths, or
  import the files from a copy of the repository.
- The exports and the fields of the result are not a stable interface. They can change with each release. Use one
  version or one commit, and read [CHANGELOG.md](../../CHANGELOG.md) before you update.
- A character document has `schema: 1`. The app keeps old documents readable.
- The engine does not apply each rule as a number. Some rules are text on the sheet, and `warnings` names what the
  engine cannot apply.
- The repository has no game content, with the exception of the free rules in `client/demo`.

# The rules data

The engine does not read 5etools files itself. It reads one bundle that `buildCompendium` makes from them.

## Build the bundle

```js
import {DataLoader} from "../server/data/loader.js";
import {buildCompendium} from "../server/data/compendium.js";

const loader = new DataLoader({dir: "/path/to/5etools"});   // or {url: "https://example.org/", cacheDir: "..."}
const built = await buildCompendium(loader, brews, log, options);
```

| Argument | Content |
|---|---|
| `dir` or `url` | The root of a 5etools copy, or its folder `data`. With `url`, the loader can also get `user`, `pass`, `headers`, `imgUrl`, `cacheDir` and `refreshHours`. |
| `brews` | Homebrew documents: `[{id, name, data}]`. `data` is the parsed JSON of a homebrew file. |
| `log` | A function that gets progress messages. |
| `options.contentPolicy` | Sources and entries that the bundle leaves out, see `server/data/content-policy.js`. |

The result has these fields:

| Field | Content |
|---|---|
| `bundle`, `json` | The bundle as an object and as JSON text |
| `gzip`, `etag` | The compressed text and its tag, for HTTP |
| `sources` | One entry for each book, with `id`, name, `group` and `edition` |
| `warnings`, `report` | What the build could not read, and what the data check repaired or took out |
| `monsterIndex`, `monsterStats`, `monsterList` | The bestiary. It is not in the bundle. |
| `gameTables` | Tables for the encounter planner and the treasure generator |
| `imagePaths`, `imageUrls` | The pictures that the data refers to |

`buildCompendium` does these steps: it reads the files, adds the homebrew, resolves `_copy`, `_mod` and `_versions`,
checks each entry (`shared/engine/data-check.js`), applies the content policy and makes the bundle.

## The bundle

The bundle is plain JSON. A program can build it one time and load it later.

| Field | Content |
|---|---|
| `meta` | `builtAt`, `warnings`, `missing` (values that the build did not find), `brews` |
| `sources` | The books |
| `class`, `subclass`, `classFeature`, `subclassFeature` | Classes |
| `race`, `subrace`, `background`, `feat`, `optionalfeature` | Origins and options |
| `spell`, `item`, `baseitem`, `magicvariant`, `itemGroup` | Spells and items |
| `language`, `skill`, `condition`, `status`, `action`, `itemProperty`, `itemType`, `itemMastery` | Smaller lists |
| `names`, `life`, `levelXp`, `images` | Random names, backstory tables, experience points, pictures |

Entries keep the field names of the 5etools format. Names of fields that start with `_` are added by the build, for
example `_classes` of a spell.

## The index

```js
import {createIndex, getEntity, getAnyItem} from "../shared/engine/data-index.js";

const idx = createIndex(built.bundle);
getEntity(idx, "spell", "fireball|xphb");
getAnyItem(idx, "longsword|xphb");
```

The key of an entry is `name|source` in lower case. A subclass key is
`class name|class source|short name|source`. The index has one `Map` for each list, for example `idx.classes`,
`idx.spells` and `idx.spellsByClass`.

## In a browser

The static edition runs the same build in the browser. It puts `client/src/backend/static/node-shims.js` in the place of
the modules of Node.js, and `client/src/backend/static/site-source.js` in the place of the file loader. See
[STATIC.md](../STATIC.md).

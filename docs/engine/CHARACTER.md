# The character document

A character document holds only decisions. It holds no derived value: `evaluate` calculates all of them from the
document and the data.

```js
import {newCharacter, validateCharacter} from "../shared/character.js";

const char = newCharacter({name: "Ada", ruleset: "2024"});
const clean = validateCharacter(untrustedInput);    // throws ValidationError, drops unknown fields
```

An example after some decisions:

```json
{
  "schema": 1,
  "name": "Ada",
  "ruleset": "2024",
  "sourcePolicy": {"mode": "all", "list": []},
  "abilities": {"method": "standard", "base": {"str": 15, "dex": 13, "con": 14, "int": 8, "wis": 12, "cha": 10}},
  "species": {"key": "dwarf|xphb"},
  "background": {"key": "soldier|xphb"},
  "levels": [{"class": "fighter|xphb", "hp": null}],
  "subclasses": {},
  "choices": {"L1:class:skill:0": ["athletics", "history"]},
  "pools": {"mastery": ["longsword|xphb"]},
  "inventory": [{"id": "i1", "ref": "longsword|xphb", "qty": 1, "equipped": true}],
  "currency": {"cp": 0, "sp": 0, "ep": 0, "gp": 10, "pp": 0},
  "state": {}
}
```

| Field | Content |
|---|---|
| `ruleset` | `"2014"` or `"2024"` |
| `sourcePolicy` | The allowed books: `mode` is `all`, `whitelist` or `blacklist`, with source ids in `list` |
| `abilities` | `method` (`standard`, `pointbuy`, `manual`, `roll`) and the base scores |
| `species`, `background` | `{key}` with a key `name\|source` |
| `levels` | One entry for each character level: `{class, hp}`. `hp: null` means the fixed value. |
| `subclasses` | Class key to subclass key |
| `choices` | Answer of each Choice, by the id of the decision |
| `pools` | Keys of the entries of each Pool, by the id of the decision |
| `plan` | Levels and answers for later, see `shared/engine/plan.js` |
| `inventory` | Items: `{id, qty, equipped, attuned}` with `ref`, or `variant` and `base`, or `custom` |
| `customModifiers`, `customDefenses`, `effects`, `customResources` | What the player added by hand |
| `companions`, `actionList`, `favorites`, `details`, `journal` | Further parts of the sheet |
| `state` | The play state, see below |

The ids of decisions are stable. Do not make them yourself: read them from `choices` and `pools` of the result, and
write answers with the functions in [PLAY.md](PLAY.md).

## Play state

`newState()` gives the start values. `validateState` checks a state.

| Field | Content |
|---|---|
| `hp` | `{current, temp}`. `current: null` means full. |
| `deathSaves` | `{success, fail}` |
| `hitDiceUsed` | Spent hit dice, by die, such as `{"d10": 1}` |
| `slotsUsed`, `pactUsed` | Spent spell slots for levels 1 to 9, and spent pact slots |
| `resourcesUsed` | Spent uses of each counter, by counter id |
| `conditions`, `exhaustion`, `concentration`, `inspiration` | What the names say |
| `activeEffects`, `wildShape`, `companionHp`, `concentrationChecks` | Effects, forms and companions |

Some fields exist only for a character that uses them, such as `modes`, `spellPoints`, `cover` and `timers`.

# Functions that change a character

All functions are in `shared`. Some give a new document and leave the input as it is. Some change the play state that
they get. The tables name which is which.

## Decisions and levels

These give `{char, result}`: the next document and its evaluation. The input does not change. `opts` can have
`sourcePolicy`.

```js
import {answer, fill, pick, setLevel} from "../shared/engine/decisions.js";

let {char, result} = pick(newCharacter(), idx, "class", "fighter|xphb");
({char, result} = setLevel(char, idx, 3));
const open = result.choices.find(c => c.missing && c.options);
({char, result} = answer(char, idx, open.id, open.count > 1 ? [open.options[0].value] : open.options[0].value));
({char, result} = fill(char, idx));   // random answers for all open decisions
```

A Choice of the type `pick` takes a list, and the other types take one value. A Pool takes a list of keys.

| Module | Functions |
|---|---|
| `shared/engine/decisions.js` | `answer`, `pick`, `fill`, `setLevel`, `togglePrepared`, `open`, `asksFor`, `openByAge`, `fitsCaps` |
| `shared/engine/class-list.js` | `addClass`, `setClassLevel`, `removeClass` |
| `shared/engine/plan.js` | `atLevel`, `takePlan`, `planClass`, `planAnswers`, `tidyPlan`, `plannedLevel`, `hasPlan` |
| `shared/engine/random-character.js` | `randomCharacter`, `randomStartingEquipment` |
| `shared/engine/equipment.js` | `applyStartingEquipment`, `replaceStartingEquipment`, `equipmentLines`, `equipmentMissing` |

## Rest

`restState` gives a new play state. `sheet` is the sheet of the character as it is now.

```js
const state = restState(char, result.sheet, "long", {idx, newDay: true});
```

| Module | Functions |
|---|---|
| `shared/engine/rest.js` | `restState`, `restChanges`, `hitDiceRegained`, `hitDieHeal`, `newDaysOf` |

## Casting and counters

These change the `state` that you give them.

| Module | Functions |
|---|---|
| `shared/engine/casting.js` | `castChoices`, `defaultChoice`, `applyCast`, `canRitual`, `spellRolls` |
| `shared/engine/counters.js` | `usesLeft`, `spentUses`, `setSpent`, `spendUses`, `restCounters`, `newDayCounters`, `counterOwner` |
| `shared/engine/concentration.js` | `concentrationDc`, `noteHit`, `correctHit`, `closeCheck`, `setConcentration` |
| `shared/engine/damage.js` | `resistedDamage`, `applyHeal`, `applyDeathSave`, `hitWhileDown`, `diesAtOnce`, `withSameDamage` |
| `shared/engine/timers.js` | `setTimer`, `timeLeft`, `nextTurn`, `followTurns`, `endAtRest` |
| `shared/engine/modes.js` | `setMode`, `pickedMode` |

## Companions and Wild Shape

These give new objects.

| Module | Functions |
|---|---|
| `shared/engine/companions.js` | `companionHp`, `changeCompanionHp`, `wildShapeInfo`, `formProblems`, `startWildShape`, `damageWildShape`, `healWildShape`, `endWildShape` |

## Dice

```js
import {rollDice} from "../shared/dice.js";

rollDice("1d20+5", {mode: "advantage"});   // {expression, mode, total, parts, natural}
```

## Items, money and the table of the DM

| Module | Functions |
|---|---|
| `shared/engine/shop.js` | `priceOf`, `forSale`, `buy`, `giveBack`, `pay`, `receive` |
| `shared/engine/encounter.js` | `assess`, `suggestEncounters`, `budgets`, `benchmark` |
| `shared/engine/loot-generator.js` | `carriedLoot`, `hoardLoot`, `lootTables` |
| `shared/npc/npc.js` | `parseNpc`, `npcFromStat`, `emptyNpc`, `npcStat`, `npcMonster` |

## Files

| Module | Functions |
|---|---|
| `shared/pdf/sheet-pdf.js` | `buildSheetPdf` gives the PDF as a `Uint8Array`. Give it `t`, a function for the texts. |
| `shared/foundry/export.js` | `exportFoundryActor`, `foundryFileName` |
| `shared/foundry/import.js` | `parseFoundryText`, `importFoundryActor` |

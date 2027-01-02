# The result of `evaluate`

```js
import {evaluate} from "../shared/engine/evaluate.js";

const result = evaluate(char, idx, {sourcePolicy, form});
```

`evaluate` is a pure function: it reads the document and the index, and it changes neither. The two options are not
necessary. `sourcePolicy` replaces the one of the document and can have `variants` of the rules (`shared/variants.js`).
`form` is the stat block of a Wild Shape form whose values the sheet shows.

| Field | Content |
|---|---|
| `ruleset` | `"2014"` or `"2024"` |
| `sheet` | All derived values, see below |
| `choices`, `pools` | The decisions of the character, open and answered |
| `features` | Each feature, trait and feat: `name`, `source`, `origin`, `entries` |
| `warnings` | `{key, params}`: what the engine cannot apply, or a rule that the character does not meet |
| `pending`, `pendingChoices`, `pendingPools` | Numbers of open decisions |

## Decisions

A Choice asks for one answer or for a small number of answers. A Pool asks for a list of entries, such as prepared
spells. [GLOSSARY.md](../../GLOSSARY.md) has the terms.

| Field | Content |
|---|---|
| `id` | The stable id |
| `type` | For a Choice: `pick`, `alt`, `entity`, `ability`, `asi`, `name`, or `species`, `background`, `class`, `abilities` for a step that is still open |
| `kind` | The kind of the entries, such as `spell`, `feat` or `subclass` |
| `labelKey`, `params` | The text of the question |
| `options` | `[{value, label, source}]`. Some lists are calculated when you read them first. |
| `count`, `limit` | How many answers it asks for |
| `value` | The answers that count now |
| `missing` | True while the decision is open |
| `optional` | True for a decision that is never open |
| `origin` | What asks: species, class, feat and so on |
| `unmet` | Options whose prerequisite the character does not meet |

## The sheet

A value that is a sum comes with its parts, for example `ac.value` and `ac.parts`. A part is `{name, value}` for a name
from the data, or `{label, value}` for a word of the app. A field that only some characters have is marked with "some".

| Fields | Content |
|---|---|
| `name`, `ruleset`, `totalLevel`, `pb`, `pbDie` (some) | Basics and proficiency bonus |
| `species`, `background`, `classes` | Origin, and one entry for each class with level, subclass and hit die |
| `scores`, `mod` | Ability scores and modifiers |
| `saves`, `skills`, `passives`, `tools` | Totals with parts. Skills are keyed by their lower case name. |
| `ac` | `value`, `label`, `parts`, `candidates` (other formulas), `armor`, `shield` |
| `initiative`, `initiativeParts`, `initiativeDice` (some), `initiativeAdvantage` (some) | Initiative |
| `hp`, `hitDice`, `deathSave` | Hit points for each level, hit dice by die, death saves |
| `speed`, `speedWhole`, `speedZero`, `speedParts` | Speeds now and without load or conditions |
| `senses`, `resist`, `immune`, `vulnerable`, `conditionImmune`, `defenseSources` | Defenses, and what gives each one |
| `proficiencies` | `armor`, `weapons`, `weaponNames`, `tools`, `languages` |
| `attacks`, `attacksPerAction`, `attacksWithPact` (some) | One row for each attack: `toHit`, `toHitParts`, `damage`, `damageType`, `properties`, `mastery`, `critical` (some) |
| `criticalFrom`, `criticalRule`, `spellCritical` (some), `formCritical` (some) | Critical hits |
| `spellcasting` | `classes` (DC, attack bonus, numbers of spells), `slots`, `pact`, `points` (some), `other` (spells from features, some with `castLevel`), `itemSpells`, `missing` |
| `resources`, `modes` (some), `idleCounters` (some) | Counters: `{id, name, max, recharge, origin}`. `recharge` is `short`, `short1`, `long`, `day` or `none`. With `short1`, a short rest gives back one use, or `atShortRest` uses. `amount` is what a new day gives back, if that is not everything. An item has a mode when the player chooses the ability score that it changes. |
| `classDice`, `hitDamage` | Dice that grow with a class, and extra damage of a hit |
| `actions`, `standardActions` | Actions, bonus actions and reactions with their texts |
| `inventory`, `attunement`, `carry`, `jumps`, `falls`, `cover` (some) | Items, load and movement. An item that holds a spell has `scroll` |
| `effects`, `spellEffects`, `effectBonus`, `states` (some) | Effects that the player switches on, and states such as a rage |
| `rollMods`, `rollNotes` (some), `withoutEffect` (some) | Advantage and disadvantage, and notes for rolls and values. The `kind` of a note can also be `temp`, `heal`, `harm` or `less`: hit points, damage and less damage at a moment. With `penalty`, the value counts below zero. With `atLeast`, the total of the roll is at least the value. A note with the target `sight`, `language`, `magic`, `hitDice` or `dice` has an ability in words |
| `companionNotes` (some), `formTempHp` (some), `formName` (some) | Companions and Wild Shape |
| `exhaustion`, `masteries`, `textOwner` | Exhaustion level, weapon masteries, and the values that formulas in texts use |

To see the exact form of a field, evaluate a character and print the field:

```js
console.dir(evaluate(char, idx).sheet.spellcasting, {depth: 5});
```

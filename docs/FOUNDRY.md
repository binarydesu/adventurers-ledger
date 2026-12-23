# Foundry VTT export and import

This note describes how the app maps a character to a Foundry VTT actor of the `dnd5e` game system, and back.
The code is in `shared/foundry.js` (export) and `shared/foundry-import.js` (import).

## Target version

- Game system: `dnd5e` 6.1.1 (released 2026-11-16). It needs Foundry VTT v14.
- The system 5.3.x line (Foundry v13) reads the same file. The export uses the field forms that both lines accept.
  The 6.x data models migrate the older forms (`movement.walk`, `senses.darkvision`, `ac.calc: "flat"`) when they load an actor.
- The field names come from the system source at tag `release-6.1.1` (see Sources).
  Nobody tested the file in a running Foundry yet. See "Open points".

## Export

The export builds one JSON object: an actor of type `character` with embedded items.
Foundry reads it with "Import Data" in the context menu of an actor.

- Ids are 16 characters from `A-Za-z0-9`, made from the names. The same character gives the same ids.
- The actor has no picture. Foundry shows its default icon.
- All game text (descriptions of classes, features, spells and items) comes from the data index at run time.
  The repository contains none. 5etools tags become plain text. Tables and images are left out.
  A description has at most 4000 characters.
- Free text of the player is escaped before it goes into an HTML field.

### Field mapping

| Foundry field | Source in the app |
|---|---|
| `system.abilities.<ab>.value` | Final score (base score and all increases) |
| `system.abilities.<ab>.proficient` | Saving throw proficiency |
| `system.skills.<key>.value` | 0 none, 1 proficient, 2 expertise |
| `system.attributes.hp` | `max` is the computed maximum, `value` and `temp` are the play state |
| `system.attributes.ac` | `calc: "flat"` with the computed armor class |
| `system.attributes.movement`, `senses` | Speeds and senses in feet |
| `system.attributes.death`, `inspiration`, `exhaustion` | Play state |
| `system.attributes.spellcasting` | Spellcasting ability of the first caster class |
| `system.spells.spell1` to `spell9`, `pact` | `override` is the slot count, `value` is what is left |
| `system.details` | Alignment, age, height, weight, eyes, skin, hair, faith, appearance, personality (`trait`), ideals, bonds, flaws, backstory (`biography.value`) |
| `system.details.race`, `background`, `originalClass` | Ids of the species, background and first class items |
| `system.traits` | Size, languages, weapon and armor proficiencies, weapon masteries, resistances, immunities |
| `system.currency` | Coins |
| Item `race`, `background` | Species and background, with description |
| Item `class` | Name, `levels`, hit die, hit dice spent, spellcasting progression and ability |
| Item `subclass` | Name, `classIdentifier`, spellcasting progression |
| Item `feat` | Chosen feats (`type.value: "feat"`) and all class, subclass, species and background features |
| Item `spell` | Level, school, casting time, range, duration, components, `method`, `prepared` |
| Items `weapon`, `equipment`, `tool`, `consumable`, `loot` | Inventory with quantity, weight, price, `equipped`, `attuned` |
| Item `container` | Bags, with capacity and `weightlessContents`. The contents point to it with `system.container` |

A bag that is also a weapon or armor keeps that type. The export does not put its contents into it.
The importer reads `container` and `backpack` items as bags. A bag in a container goes outside and keeps its own contents.

The class item has no advancement. Foundry therefore asks for no choices when it reads the actor.
The hit point maximum and the armor class are fixed numbers, not formulas.
The token has a width, a height and a depth. The file names no core version, so Foundry migrates it like old data. One
migration computes the depth from the width and the height. Without these numbers, Foundry 14 refuses the actor.

### The flag of this app

The actor has a flag `flags["adventurers-ledger"]`. Foundry ignores it. It holds the decisions of the character:
ability score method and base scores, species, background, class levels with hit point rolls, subclass, all
answers to choices and pools, custom modifiers and resources, and three texts (allies, notes, player).
Each inventory item has a flag with its reference (`ref`, or `variant` and `base`). A spell scroll also has `spell`.
If the player changed them, the flag also has the own name (`name`), the own weight (`weight`) and the note (`notes`).
An own item has only `custom`, because its name, weight and text are in the item itself.
With these flags, export followed by import gives the same decisions.

## Import

The importer reads a file of up to 8 MiB with up to 800 items. Anything else is refused.
It reads every field by name, checks the type, and cuts text and numbers to limits.
It never copies keys from the file, so a key such as `__proto__` has no effect.

1. The flag of this app is checked with `validateCharacter`. A bad flag is ignored and reported.
2. Species and background go in with `pick`. Class levels come from the flag or from the class items.
3. With the flag, the stored answers go in through `answer`, in rounds, because an answer can open the next decision.
   A stored answer that is no decision of this character is dropped.
4. Without the flag, the importer answers open decisions with names that the actor lists: skills, languages,
   feats, spells, expertise and weapon masteries. A feat that another pick already grants does not fill a second decision.
5. Inventory items match by name against base items and magic items. An unknown item becomes a custom item (name, quantity, weight).
6. Play state (hit points, death saves, inspiration, exhaustion, spell slots, hit dice) goes into the character state.
7. `validateCharacter` checks the result. The server checks it again when it saves the character.

Matching by name prefers the source named in the file, then the ruleset, then the source policy.
The report lists names without a match, for class, subclass, species, background, feat, spell and item.

## Not mapped

- Pictures. The portrait is not exported. The importer ignores the actor picture.
- Activities (attack, damage and save rolls of items and spells), item damage, and active effects.
- Spells that only an item gives. The item itself is in the export.
- Advancement of classes, subclasses and species. Hit points are one number.
- Tool proficiencies, bastions, favorites, resources, group and vehicle actors, conditions, concentration.
- Uses of features (for example Second Wind). The features are items without a use counter.
- Ability score increases of a file without the flag. Foundry stores the final score.
  The importer keeps it as the base score. The decisions for increases stay open, and the report says so.
- Foundry compendium links. All items are plain copies without a source id.

## Sources

- https://github.com/foundryvtt/dnd5e/releases (releases 5.x and 6.x, Foundry version notes)
- https://github.com/foundryvtt/dnd5e/tree/release-6.1.1/module/data (data models of actors and items)
- https://github.com/foundryvtt/dnd5e/blob/release-6.1.1/module/config.mjs (skill, language, trait and spell keys)

## Open points

- A test in a running Foundry v13 and v14 is still open. Check the import of each item type and the slot counts.
- Spell activities and weapon damage would make items rollable in Foundry. They need a mapping of the 5etools damage and save data.
- The importer cannot tell which source gave a skill or a language. It fills decisions with the first fit.

Version notes: first version 0.3.0 (Unreleased).

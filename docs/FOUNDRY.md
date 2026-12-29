# Foundry VTT export and import

This note describes how the app maps a character to a Foundry VTT actor of the `dnd5e` game system, and back.
The code is in `shared/foundry/export.js` (export) and `shared/foundry/import.js` (import).
`shared/foundry/uses.js` finds the item of each counter, for both directions.
`shared/foundry/text.js` makes the texts, and `shared/foundry/pictures.js` chooses the pictures.
The macro for the module Plutonium is `client/src/foundry/plutonium-macro.js`.

## Target version

- Game system: `dnd5e` 6.1.1 (released 2026-11-16). It needs Foundry VTT v14.
- Only Foundry VTT 14 is supported. The owner decided on 2026-12-29 that there is no support for older versions.
  Notes on version 5.3 in this document explain where the form of a field comes from.
- The field names come from the system source at tag `release-6.1.1` (see Sources).
- A test in Foundry 14.371 with `dnd5e` 6.1.2 passed on 2026-12-27. It covered the import, the uses of features and free
  spells, the charges of wands, both rests, the initiative, the speeds, exhaustion, and the way back into the app.

## Export

The export builds one JSON object: an actor of type `character` with embedded items.
Foundry reads it with "Import Data" in the context menu of an actor.

- Ids are 16 characters from `A-Za-z0-9`, made from the names. The same character gives the same ids.
- The actor has no picture. Foundry shows its default icon. The items have pictures. See "Pictures, texts and links".
- All game text (descriptions of classes, features, spells and items) comes from the data index at run time.
  The repository contains none. Images are left out.
  A description has at most 8000 characters of HTML, and the one of a feature has at most 12000. A longer text ends
  after a whole paragraph.
- The first feature of a subclass often names other features by reference. Its item has the text of each of them once,
  under their names. The features of a choice are not in this text, because the chosen ones have an item of their own.
- Free text of the player is escaped before it goes into an HTML field.

### Field mapping

| Foundry field | Source in the app |
|---|---|
| `system.abilities.<ab>.value` | Final score (base score and all increases) |
| `system.abilities.<ab>.proficient` | Saving throw proficiency |
| `system.abilities.hon`, `san` | Honor and Sanity, only if the party plays with them |
| `system.skills.<key>` | `value`: 0 none, 1 proficient, 2 expertise. `ability`: always in the file, because Foundry takes Dexterity without it |
| `bonuses.check` of a skill, `bonuses.save` of an ability | What the total of the sheet has more than Foundry computes, such as half the proficiency bonus of a bard, an aura or an own modifier. Only when there is something |
| `system.attributes.hp` | `max` is the computed maximum without exhaustion, `value` and `temp` are the play state. See "Exhaustion and conditions" |
| `system.attributes.ac` | `calc: "flat"` with the computed armor class |
| `system.attributes.movement`, `senses` | Speeds and senses in feet, the speeds without exhaustion and without conditions. A speed or a sense of 0 is not in the file, but a walking speed of 0 is |
| `system.attributes.init.bonus` | The bonus to the initiative as text, only if there is one. See "Initiative" |
| `system.attributes.death`, `inspiration`, `exhaustion` | Play state |
| `system.attributes.spellcasting` | Spellcasting ability of the first caster class |
| `system.spells.spell1` to `spell9`, `pact` | `override` is the slot count, `value` is what is left |
| `system.details` | Alignment, age, height, weight, eyes, skin, hair, faith, appearance, personality (`trait`), ideals, bonds, flaws, backstory (`biography.value`) |
| `system.details.race`, `background`, `originalClass` | Ids of the species, background and first class items |
| `system.details.xp.value` | Experience points. 0 when the group does not count them, and an import of 0 gives none |
| `system.traits` | Size, languages, weapon and armor proficiencies, weapon masteries, resistances, immunities. Weapons by name or by property go into `weaponProf.custom`. Damage types and conditions that Foundry does not know go into the field `custom` of `dr`, `di` and `ci` |
| `system.currency` | Coins |
| Item `race`, `background` | Species and background, with description. The species also has the walking speed (`movement.walk`), because Foundry takes it when the actor has none (`module/data/actor/templates/attributes.mjs`) |
| Item `class` | Name, `levels`, hit die, hit dice spent, spellcasting progression and ability |
| Item `subclass` | Name, `classIdentifier`, spellcasting progression |
| Item `feat` | Chosen feats (`type.value: "feat"`) and all class, subclass, species and background features |
| Item `spell` | Level, school, casting time, range, duration, components, `method`, `prepared` |
| `system.uses` of an item `feat` or `spell` | The counter of the feature or of the free spell. See "Uses of features" |
| Items `weapon`, `equipment`, `tool`, `consumable`, `loot` | Inventory with quantity, weight, price, `equipped`, `attuned`. A thing that the character wears, or that can be attuned, is `equipment`, because Foundry forgets both for `loot` |
| `system.proficient` of a weapon | 1 when the character is proficient with this weapon, but not with all simple or all martial weapons. Foundry does not know such a proficiency |
| `system.uses` of an item of the inventory | The charges of the item. See "Charges of items" |
| Item `weapon` with `type.value: "natural"` | An attack without an item: a natural weapon, and the unarmed strike. See "Attacks without an item" |
| Item `container` | Bags, with capacity and `weightlessContents`. The contents point to it with `system.container` |

A magic item has a price of 0 when the data gives none. The export does not write the price of the plain item.
A bag that is also a weapon or armor keeps that type. The export does not put its contents into it.
The importer reads `container` and `backpack` items as bags. A bag in a container goes outside and keeps its own contents.

The class item has no advancement. Foundry therefore asks for no choices when it reads the actor.
The hit point maximum and the armor class are fixed numbers, not formulas.
The token has a width, a height and a depth. The file names no core version, so Foundry migrates it like old data. One
migration computes the depth from the width and the height. Without these numbers, Foundry 14 refuses the actor.

### Attacks without an item

- Each attack of the sheet that belongs to no item of the inventory is a weapon of the type "natural": a bite, claws, or the
  unarmed strike (`shared/foundry/attack-items.js`). It has an activity "attack" with the ability of the sheet. "Import
  Data" is an update, so Foundry makes no activity by itself (`_preCreate` of `WeaponData` in `dnd5e` 6.1.2). The damage is
  the die and `@mod`.
- A feature that attacks in its own way, such as a bite with a bonus action, has this attack as an activity. It spends a use
  of the feature when the feature has uses. An attack with a weapon of the inventory, such as a riposte, has the values and the
  magic bonus of the weapon that the player picked in the row. The extra dice of this weapon are not in the activity.
- An attack that exists only for a time, such as claws during a rage, names this time in the condition of its activation.
- Custom modifiers for attacks and damage are not in the file. The same is true for the weapons of the inventory.
- The importer reads no weapon of the type "natural" as a thing that the character carries. The sheet makes these attacks from
  the features.

### Pictures, texts and links

- Each item has an icon that Foundry itself ships. Rules choose it from the data: the damage type, the area, the
  school and the tags of a spell, the type and the base item of a piece of equipment, and words in the name of a feature.
  The code has no list of names of spells or features. `FOUNDRY_DIR=/path/to/foundry node --test
  test/unit/foundry-look.test.js` checks that an installed Foundry has all icons.
- Bold and italic text and tables stay. Dice in a text become inline rolls of Foundry, such as `[[/r 8d6]]{8d6}`.
- When the rules data comes from a 5etools website, the names of spells, items, conditions and other entries in a text
  are links to this website. The end of a description links to the page of its entry. Homebrew has no links. Without a
  website, the file has no links.
- `system.source` has the book and the page.

### The macro for Plutonium

The file alone does not have the rolls and the effects of spells and features. The module Plutonium can add them. The
export dialog has a script macro for this. The user copies it into Foundry and runs it after the import.

- Each item has a flag `entity` with the kind, the name and the source of its entry. The macro asks Plutonium for this
  entry with `pImportEntry` and the option `isTemp`, so nothing goes into the world before the last step.
- These values come from Plutonium: the picture, the text, the links, the activities, the effects, the advancement and
  the flags of Plutonium.
- These values stay: names, levels, hit dice, uses, prepared spells, quantities, what is worn or attuned, bags with
  their contents, own weights and own notes.
- The file has totals for the ability scores, the saves, the skills, the armor class, the hit points, the speeds, the
  senses and the initiative. The macro takes a change of such a total out of the effects of Plutonium, so nothing counts
  twice. An effect that has no other change is off. Advantage is no total, so it stays.
- An effect that lasts for a time, or that an activity starts, is off at first, for example a rage. The player turns it
  on. Effects that an activity puts on a target stay as they are.
- Weapons of a monk get the martial arts die and Dexterity from the enchantment of the feature "Martial Arts", as with
  each character from Plutonium. The player puts it on the weapon.
- An entry that Plutonium does not know stays as it was. The macro names these entries at the end. Homebrew must be
  loaded in Plutonium.
- The macro writes all items in one step with `importFromJSON`. When this fails, the actor stays as it was.
- The macro needs the right to use script macros. Players have it by default. It needs no right of the DM.
- A test in Foundry 14.371 with `dnd5e` 6.1.2 and Plutonium 2.21.0 passed on 2026-12-27, with 17 characters of both rules
  versions. The armor class, the hit points, the speeds, the initiative, all skills and all saves were the ones of the
  sheet, before and after the macro. The import of these actors into the app gave the same characters.

### Initiative

Foundry computes the initiative (`prepareInitiative` in `module/data/actor/templates/attributes.mjs`). It adds the
Dexterity modifier and the bonus of the actor. A world with the 2024 rules also takes 2 off for each level of exhaustion.
The bonus in the file is the initiative of the sheet without these two parts. It has feats, class features, items, custom
modifiers and active effects of the player as one number.

With the variant "Proficiency dice" of a party, the file has the fixed bonus. Foundry has its own setting for proficiency dice.

- Foundry adds the Alert feat, Jack of All Trades and Remarkable Athlete only when the actor has a flag for them
  (`flags.dnd5e`). The file has no such flag and no active effect, so nothing counts twice. If a player replaces an
  item of the file with one of a Foundry compendium, the player must correct the bonus.
- Version 5.3 stores the bonus in `init.bonus`. Version 6.x moves it to `init.roll.bonus`
  (`module/data/actor/templates/common.mjs`).
- The importer does not read the bonus. The feats, the items and the custom modifiers of the flag give it again.

### Exhaustion and conditions

The file has the level of exhaustion, and Foundry lowers the numbers by itself. The speeds and the hit point maximum in
the file are therefore without exhaustion.

| Rules of the world | What Foundry does |
|---|---|
| 2024 | It takes 5 feet off each speed for each level |
| 2014 | It halves the speeds from level 2, sets them to 0 from level 5, and halves the hit point maximum from level 4 |

- Versions 6.1.1 and 5.3 do the same (`prepareMovement` and `prepareHitPoints` in
  `module/data/actor/templates/attributes.mjs`, `conditionEffects` and `conditionTypes` in `module/config.mjs`, and the
  2014 rules of version 6.1.1 in `module/settings.mjs`).
- The rules of the world must be the rules of the character. Foundry keeps half a foot, and the sheet rounds down.
- `hp.value` is never more than the maximum of the sheet, which exhaustion can lower.
- The file has no conditions. The speeds are therefore those without a condition that stops movement, such as
  "grappled". A custom modifier or an active effect of the player stays in the speeds.
- The importer reads the exhaustion first, because it lowers the limit of the hit points.

### Heavy armor

Heavy armor that needs more Strength than the character has takes 10 feet off the speed. The speeds in the file have
this already. Version 6.1.1 takes 10 feet off again (`prepareMovement` in
`module/data/actor/templates/attributes.mjs`), and version 5.3.0 does not.

- When the character wears such armor, the actor has the flag `flags.dnd5e.ignoreArmorSpeedReduction`. Version 6 has it in
  the special traits of the actor. Version 5.3 does not know it and ignores it.
- A dwarf of the 2014 rules keeps the full speed in heavy armor. The file has the flag for this dwarf too.
- When the player takes the armor off in Foundry, the speed stays as it is in the file. The player must correct it.
- The importer does not read the flag. The rules of this app give the speed again.

### Uses of features

A counter of the sheet becomes `system.uses` of one item: `{max, spent, recovery}`. `max` is the computed maximum as
text, not a formula. `spent` is the number of spent uses, from 0 to the maximum.

| Counter comes back | `recovery` |
|---|---|
| On a short rest | `sr` with `recoverAll`. Foundry also reads `sr` at a long rest |
| One use on a short rest, all on a long rest | `lr` with `recoverAll`, then `sr` with `formula: "1"` |
| On a long rest | `lr` with `recoverAll` |
| Never by itself | An empty list |

- The counter of a feature goes to the item of this feature. Two classes can have a feature with the same name. Then the
  file has an item for each class, with the class in its flag (`classKey`), and each item has its own counter.
- The first feature of a subclass names other features in its text. Such a feature has an item of its own only when it
  has a counter that fits no other item. The other ones are only in the text.
- A counter without an item of its own, such as a class table column or an own counter of the player, goes to the
  feature with the same name. "Rages" goes to "Rage". The origin of the counter must fit the type of the item. An own
  counter fits each type.
- The points of two classes have a feature with another name. A small table names the feature that has them in the
  compendiums of `dnd5e`: "Ki" for the ki points and "Monk's Focus" for the focus points of a monk, and "Font of Magic"
  for the sorcery points of a sorcerer (`packs/_source/classfeatures` and `packs/_source/classes24`).
- The free uses of a spell go to the spell item, but only if its `method` is `innate`. Foundry makes an activity from
  the casting time of a spell, and this activity spends a use of the item at each cast. A character that also casts the
  spell with spell slots must not lose a free use then. The counter then goes to the
  feature that gives the spell, if this feature has an item.
- An item has one counter, and a counter goes to one item. The first counter of the sheet wins.
- A counter without an item and a counter without a limit are not in the file.

### Spell points

Foundry has no spell points. For a character of a party with this variant, the file has the feature "Spell Points" with
`system.uses`: `max` is the pool, `spent` is the number of spent points, and `recovery` is `lr` with `recoverAll`. The
flag of the item (`spellPoints`) has the levels from 6 up whose slot was made since the last long rest. The importer
reads both.

`system.spells` keeps the spell slots of the class, and the ones that were spent before the variant. Foundry spends them
at a cast and does not know the pool. The player changes the uses of the feature by hand.

### Charges of items

An item of the inventory with charges has `system.uses` too: `max` is the number of charges, and `spent` is the number
of spent charges.

| Item gets charges back | `recovery` |
|---|---|
| At dawn | `dawn`, with the number or the dice of the data as `formula`, or with `recoverAll` |
| At dusk | `dusk`, in the same way |
| At midnight | `day`, in the same way. Foundry has no period for midnight |
| On a short or a long rest | `sr` or `lr` with `recoverAll` |
| Never by itself, or in a special way | An empty list |

- Foundry gives `day`, `dawn` and `dusk` back at a long rest with a new day (`_getRestItemUsesRecovery` in
  `module/documents/actor/actor.mjs`). A world with the calendar of version 6 can do it when the time goes on.
- The Foundry types `loot` and `container` have no uses (`module/data/item/loot.mjs`, `container.mjs`). An item with
  charges that would be `loot` is therefore `equipment` of the type `wand`, `rod`, `ring`, `wondrous` or `trinket`
  (`miscEquipmentTypes` in `module/config.mjs`). The importer reads both types in the same way.
- A bag with charges stays a container. Its charges are in the file, but Foundry drops them.
- An item that needs attunement has its charges in the file also when it is not attuned. The sheet shows no counter then.
- A stack is one item with one counter. Two items with the same name have their own charges.
- The importer takes the number of charges from the data of this app, not from the file.

### The flag of this app

The actor has a flag `flags["adventurers-ledger"]`. Foundry ignores it. It holds the decisions of the character:
ability score method and base scores, species, background, class levels with hit point rolls, subclass, all
answers to choices and pools, custom modifiers and resources, custom resistances and immunities,
and three texts (allies, notes, player). It also holds the own effects of the player and which of them are on, because they
can change the maximum of the hit points.
If a feature has a Mode, such as the model of an armor, the flag also has its value. The file has the spent uses of the
option in use only.
If the party plays with Honor or Sanity, the flag also has these scores, their rolls and their changes during play.
Each item that comes from the data has the flag `entity`. See "The macro for Plutonium".
Each inventory item has a flag with its reference (`ref`, or `variant` and `base`). A spell scroll also has `spell`.
If the player changed them, the flag also has the own name (`name`), the own weight (`weight`) and the note (`notes`).
An own item has `custom` and `description`, its own text. Its name and weight are in the item itself. The description of the
item in Foundry also has the text of its template. If the item has a kind or does something by the rules, the flag also has
`rules`. An own weapon also has its damage, its magic bonus and its extra damage as fields of Foundry.
An own armor or shield has its armor class and its magic bonus.
With these flags, export followed by import gives the same decisions.

### What an export leaves out

These parts of a character are not in the file, not in the flag either. An import cannot bring them back. The JSON export
of this app has all of them.

- The picture, the crest and the drawn character, and the choice between them.
- The companions with their hit points, and an active wild shape.
- The journal, the favorites and the plan for the next levels.
- The changes of the list of actions: the rows that the player added or hid.
- The allowed sources of the character, and the list of what the starting equipment added.
- The conditions, the concentration and its open checks.
- The effects of spells that the player tracks, such as *Bless*.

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
6. Play state (hit points, death saves, inspiration, exhaustion, spell slots, hit dice, spent uses, spent charges) goes into the character state.
   Spent uses come from `system.uses.spent`. The importer finds the counter of an item with the rule of the export, also
   in a file without the flag. The maximum comes from the rules of this app, not from the file.
7. `validateCharacter` checks the result. The server checks it again when it saves the character.

Matching by name prefers the source named in the file, then the ruleset, then the source policy.
The report lists names without a match, for class, subclass, species, background, feat, spell and item.

## Not mapped

- The portrait. The importer ignores the actor picture.
- Activities (attack, damage and save rolls of items and spells), item damage, and active effects of Foundry. The macro for
  Plutonium adds them.
- Spells that only an item gives. The item itself is in the export.
- Advancement of classes, subclasses and species. Hit points are one number.
- Tool proficiencies, bastions, favorites, group and vehicle actors, conditions, concentration.
- Counters that fit no item in the file, for example the free use of a spell that the character also casts with slots,
  when the feature behind it has no item. An import then starts with no spent uses for them.
- Items for features without a counter that only the text of another feature names.
- Ability score increases of a file without the flag. Foundry stores the final score.
  The importer keeps it as the base score. The decisions for increases stay open, and the report says so.
- A bonus to the initiative of a file without the flag. The importer cannot tell whether a feat gave it.
- The quantity of a bag. Foundry allows only one, so two pouches in one line become one.
- A bonus to a plain ability check, such as half the proficiency bonus of a bard without a skill.
- Foundry compendium links. All items are plain copies without a source id. The macro for Plutonium can add links.

## Sources

- https://github.com/foundryvtt/dnd5e/releases (releases 5.x and 6.x, Foundry version notes)
- https://github.com/foundryvtt/dnd5e/tree/release-6.1.1/module/data (data models of actors and items)
- https://github.com/foundryvtt/dnd5e/blob/release-6.1.1/module/config.mjs (skill, language, trait and spell keys, rest types, recovery periods and equipment types)
- https://github.com/foundryvtt/dnd5e/blob/release-6.1.1/module/data/shared/uses-field.mjs (fields and recovery of uses)

## Open points

- The test in Foundry v14 did not check each item type, the slot counts, and the charges that the calendar of `dnd5e` gives back.
- The macro test ran without homebrew, and without the pictures that Plutonium loads from the internet.
- Without Plutonium, spells and weapons have no rolls. They need a mapping of the 5etools damage and save data.
- The importer cannot tell which source gave a skill or a language. It fills decisions with the first fit.

Version notes: first version 0.4.0.

# Backlog: gaps to the Foundry dnd5e character sheet

State: 2026-11-30. Ledger code: commit `9b9c1ff`.

## Summary

The largest gaps are in play, not in character creation. In dnd5e, the player can use things from the sheet.
A spell, an item or a feature spends its slot or use, and rests give them back. Ledger computes the numbers well,
but the player does most of this bookkeeping by hand.

Done: T1 to T5, and the attunement limit of T15. The summary above and the gap table describe the state before
these tickets. The next tickets by value are T6 to T9.

We take no code and no game content from dnd5e or from a module. The tickets describe behaviour only.

### Versions

- dnd5e game system 6.1.2 (`system.json`). It needs Foundry VTT 14.367 or later and is verified for version 14.
  We did not read the installed Foundry core version.
- Sheet modules: we found no module that replaces the character sheet. We read only module manifests.

## How dnd5e does it

Paths in this section are relative to the dnd5e system folder.

**Sheet layout**
- The header has the rest actions, inspiration and the XP progress (`templates/actors/character-header.hbs`).
- The side column has AC, hit points, hit dice, death saves, initiative, movement and Favorites
  (`templates/actors/character-sidebar.hbs`).
- Tabs exist for details, features, inventory, spells, effects, biography, special traits and bastion
  (`templates/actors/tabs/`).
- The sheet has a play mode and an edit mode (`lang/en.json` `DND5E.SheetModePlay`, `DND5E.SheetModeEdit`).
- Lists have search and filters (`dnd5e.mjs`, `ItemListControlsElement`, `BaseActorSheet`, `CharacterActorSheet`).
  Inventory filters include Action, Bonus Action, Reaction, Equipped and Magical. Spell filters include
  Concentration, Ritual and Prepared. Feature filters include Short Rest and Long Rest.

**Use during play**
- An item, spell or feature has "activities", for example attack, save, heal, cast, summon or transform
  (`lang/en.json` `DND5E.ACTIVITY`).
- The use dialog has parts for consumption, scaling, concentration and creation
  (`templates/activity/activity-usage-*.hbs`).
- Uses recover at a short rest, long rest, new day, dawn, dusk, initiative or turn. Recovery can give all uses,
  remove all uses or follow a formula. Some uses recharge on a die roll (`lang/en.json` `DND5E.USES.Recovery`,
  `templates/inventory/columns/uses.hbs`).
- Item rows have controls for equip, attune, prepare and quantity
  (`templates/inventory/columns/controls.hbs`, `quantity.hbs`).
- The short rest dialog lets the player choose and roll hit dice, or spend them automatically
  (`templates/actors/rest/parts/hit-dice.hbs`). Rest settings include "New Day" and the removal of temporary
  hit points. A rest writes a result message. A game master can send a rest request
  (`lang/en.json` `DND5E.REST`).
- The effects tab sorts effects into temporary, passive and inactive. The player can enable or disable an effect
  and switch conditions (`templates/shared/active-effects.hbs`, `lang/en.json` `DND5E.EFFECT`). A map links
  conditions to movement limits and to advantage or disadvantage (`dnd5e.mjs`, `DND5E.conditionEffects`).

**Creation and level-up ("advancement")**
- Advancement types: hit points, ability score or feat, grant items, choose items, modify items, scale value,
  size, subclass and traits (`lang/en.json` `DND5E.ADVANCEMENT`, `templates/advancement/`).
- A manager shows the steps one by one. It has Previous, Restart and Complete. If the player stops, it discards
  the choices (`DND5E.ADVANCEMENT.Manager`).
- The player takes the average hit points or rolls them (`templates/advancement/hit-points-flow.hbs`).
- A choice step can replace an earlier choice, if the advancement allows it
  (`templates/advancement/item-choice-flow.hbs`, `DND5E.ADVANCEMENT.ItemChoice.Replacement`).
- A scale value is a number or die that grows with the level, for example a class damage die
  (`DND5E.ADVANCEMENT.ScaleValue`).
- A lower class level deletes the choices of the removed level (`DND5E.ADVANCEMENT.Deletion.LevelDown`).

## Gap table

dnd5e paths are relative to the system folder. Ledger paths are relative to the repository.
Line numbers are for commit `9b9c1ff`.

| Feature | dnd5e (source) | Ledger today | Ticket |
|---|---|---|---|
| Cast a spell | One use dialog for slot, resource and concentration (`templates/activity/activity-usage-*.hbs`) | No cast action. The player sets slot marks and the "C" button separately (`client/src/components/SpellsTab.jsx:18-28`, `:174-181`). | T1 |
| Damage at higher levels | Scaling part of the use dialog (`activity-usage-scaling.hbs`) | A `{@scaledamage}` tag shows as plain text (`shared/util.js:199-200`, `client/src/components/Entries.jsx:75-82`). A search of `client/src` and `shared` finds no use of `scalingLevelDice`. | T1 |
| Prepare spells | Prepare control in the spell list (`templates/actors/parts/actor-spellbook.hbs`, action `prepare`) | The spellbook list is for reading only. The player changes spells in the builder (`SpellsTab.jsx:105-135`). | T2 |
| Rest | Dialog with hit dice and options (`templates/actors/rest/`) | One click applies the rest, with no question, summary or undo (`client/src/pages/Sheet.jsx:507-528`, `:560-561`). Each click on a die button spends one hit die (`:530-539`). | T3 |
| Class dice | Scale values (`DND5E.ADVANCEMENT.ScaleValue`) | The Martial Arts die changes attack rows (`shared/engine/evaluate.js:1757`). A search for "sneak" in `client/src` and `shared` finds nothing. | T4 |
| Item charges | Uses and recovery on items (`DND5E.USES`) | Resources come from class tables, feature rules, granted spells and custom entries (`evaluate.js:1819-1878`). Item charges have no counter. Recharge knows short, long, one per short rest and none (`:1875`). | T5 |
| Switchable effects | Effects tab (`DND5E.EFFECT.Category`) | Custom modifiers are whole numbers for one target. They have no off switch and no dice (`Sheet.jsx:413-433`, `evaluate.js:1196-1198`). | T6 |
| Conditions | Effect map (`dnd5e.mjs`, `DND5E.conditionEffects`) | The sheet stores and shows conditions (`Sheet.jsx:197-224`). `evaluate.js` does not read them. Exhaustion does change numbers (`:1318-1319`, `:1532-1535`). | T7 |
| Death saves | Own death save roll with outcomes (`dnd5e.mjs` `rollDeathSave`, `DND5E.DEATH.Outcome`) | The button rolls 1d20. The player sets the marks (`Sheet.jsx:603-611`). Healing clears them (`client/src/lib/hp-input.js`). | T8 |
| Damage types | Damage dialog shows resistance and immunity changes (`DND5E.DamageApplication`) | The hit point field takes a number with no type (`hp-input.js`). The sheet lists resistances as text (`Sheet.jsx:130`). | T8 |
| Critical hit, off-hand | Critical settings and attack modes with off-hand (`DND5E.CriticalHit`, `DND5E.ATTACK.Mode`) | The dice log marks a natural 20 (`client/src/components/DiceLog.jsx:8-14`). The attack row has no critical roll and no off-hand line (`Sheet.jsx:152-177`). | T9 |
| Ammunition | Choice in the attack roll (`dnd5e.mjs`, roll option `ammunition`) | The attack computation does not count ammunition (`evaluate.js:1751-1803`). | T12 |
| Search and filters on the sheet | List controls (`dnd5e.mjs`, `ItemListControlsElement`) | The "Add item" list and the spellbook have filters. The Spells tab has none (`SpellsTab.jsx:162-194`). Features have only open and close buttons (`Sheet.jsx:244-247`). The own inventory has no search (`:391-401`). | T10, T15 |
| Level-up (dnd5e is better) | Replace a choice, Previous, Restart (`DND5E.ADVANCEMENT`) | The level-up page shows hit points and new features, then the open decisions (`client/src/pages/LevelUp.jsx:62-81`, `:109-154`). It does not offer to replace a made choice. Maximum hit points are the only before and after number (`:135`). | T11 |
| Group rest and XP | `DND5E.REST.Request`, `DND5E.Award`, `DND5E.ExperiencePoints` | Member cards only show values (`client/src/pages/Party.jsx:146-175`). The character document has no XP field (`shared/character.js:35`, `:51-73`). | T13 |
| Favorites | `DND5E.Favorites`, `character-sidebar.hbs` | The sheet has no favorites list (`Sheet.jsx:614-634`). | T14 |
| Coins | Convert and transfer (`DND5E.CurrencyManager`) | The sheet has five number fields (`client/src/components/Coins.jsx:54-66`). | T15 |
| Attunement limit | A value with override (`DND5E.AttunementMax`, `DND5E.AttunementOverride`) | The limit is always 3 (`evaluate.js:1122`, `:1450`, `Sheet.jsx:401`). | T15 |

## Tickets

The order follows the value for players at the table. Sizes: S is small, M is medium, L is large.

Rules for all tickets:
- Put rule logic in `shared/engine` and test it with the synthetic fixtures.
- Put new text in `client/src/i18n/en.js`.
- Add each new character field to the validation in `shared/character.js`. Old characters must still load.
- Add no package.

Dependencies: the "New day" part of T5 and the player side of T13 use the dialog from T3.

### T1: Cast a spell from the sheet (M): done

**Value:** A player spends the correct slot and rolls the correct dice in one step.

**Build:** Add "Cast" to each spell row. A dialog offers the free spell slots and pact slots that fit.
It spends the choice, starts concentration and shows the damage or healing dice for that level.

**Accept when:**
- A level 1 spell cast with a level 2 slot lowers the free level 2 slots by one.
- A cantrip spends no slot. Its dice follow the character level.
- A second concentration spell replaces the first only after the player confirms.
- A spell with no dice that Ledger can scale shows its "higher levels" text.

**Start:** `client/src/components/SpellsTab.jsx` (`SpellTable`, slot panel), `shared/engine/spell-list.js`,
`shared/engine/concentration.js` (`setConcentration`), `client/src/components/Entries.jsx`, `shared/util.js` (`tagDisplayText`).
`client/src/components/SpellScroll.jsx` has a similar use dialog.

**Data:** Partly. The local copy has 1038 spells. 42 have `scalingLevelDice`, 143 contain `{@scaledamage}`,
14 contain `{@scaledice}` and 388 have `entriesHigherLevel`. So some spells can only show text.

**Open questions:** Does "Cast" roll at once, or does it only show roll buttons? When may the dialog offer a
ritual cast without a slot?

### T2: Prepare spells on the sheet (M): done

**Value:** After a long rest, a player changes prepared spells without the builder.

**Build:** Add a prepare switch and a counter to the spellbook dialog. It writes the same decision as the builder.

**Accept when:**
- A switch in the dialog changes the same choice that the builder shows.
- At the limit, the dialog does not accept one more spell.
- An "always prepared" spell has no switch.
- A read-only sheet shows no switches.

**Start:** `SpellsTab.jsx` (`SpellbookDialog`), `shared/engine/spell-list.js` (`prepareRule`, `preparableSpells`),
`shared/engine/evaluate.js` (pool `prepared`, near line 1621).

**Data:** No new data.

**Open questions:** Are the switches always open, or only after a long rest? For the 2024 Paladin and Ranger,
does Ledger block a second change, or only warn?

### T3: Safe rests with preview and undo (M): done

**Value:** A wrong click on a rest button no longer changes the sheet, and hit dice take one dialog.

**Build:** Open a dialog for each rest. It lists what returns and what ends. A short rest also rolls hit dice.
After the rest, offer "Undo". Undo is our own idea.

**Accept when:**
- The sheet does not change before the player confirms.
- The long rest preview names hit points, hit dice, slots, resources, exhaustion, concentration and Wild Shape,
  if they change.
- Each rolled hit die lowers the free dice by one and adds the roll plus the Constitution modifier, at least 0.
- "Undo" restores the exact earlier play state.

**Start:** `client/src/pages/Sheet.jsx` (`rest`, `spendHitDie`, rest buttons). Move the rest rules to a new file
in `shared/engine`.

**Data:** No new data.

**Open questions:** Must "Undo" work after a page reload?

### T4: Class dice on the sheet (S): done

**Value:** A player sees and rolls the current class die without a look into the class table.

**Build:** Show a small box near the attacks with Sneak Attack, Martial Arts, Rage Damage and Bardic Die.

**Accept when:**
- A Rogue sees the Sneak Attack value of the table row for the Rogue level.
- With two classes, each value uses its class level.
- A click on a die value rolls it.
- A character with none of these columns sees no box.

**Start:** `shared/engine/evaluate.js` (`tableValue`, `martialArtsDie`), `shared/engine/curated.js` (column list,
like `RESOURCE_COLUMNS`), `Sheet.jsx` (`AttacksPanel`).

**Data:** Yes for the columns "Sneak Attack", "Martial Arts", "Rage Damage" and "Bardic Die" in `classTableGroups`.
"Bardic Die" is in the XPHB Bard table, not in the PHB Bard table. The data build keeps these groups.

**Open questions:** Must the PHB Bard die come from a curated rule? Later, must Rage Damage add itself to attacks
while Rage is on (T6)?

### T5: Item charges (M): done

**Value:** A player counts the charges of a wand or staff and gets them back at the correct time.

**Build:** Show a counter for each item with charges, in the resources box and in its inventory row.
Add "New day" to the rest dialog.

**Accept when:**
- An active item with 7 charges shows a counter of 7. An item that needs attunement counts only when attuned.
- "New day" rolls a dice recharge amount and adds it, up to the maximum. A fixed number adds that number.
- A short rest does not change an item that recharges at dawn.
- The spent charges stay with the item when it moves into a bag.

**Start:** `evaluate.js` (`computeResources`, item loop near line 1123), `shared/character.js` (inventory entry and
`newState`), `Sheet.jsx` (`ResourcesPanel`, `InventoryTab`).

**Data:** Yes. `data/items.json` has 2607 items. 293 have `charges`, and 267 of these also have `recharge`.
Of all items with `recharge`, 285 say "dawn". 266 have `rechargeAmount`: 225 dice tags, 40 whole numbers and
1 other text. We did not check `data/magicvariants.json`.

**Open questions:** Does a long rest start a new day by default? Do spent charges stay when the item goes to the
party treasury?

### T6: Effects that you switch on and off (L)

**Value:** A player switches an effect such as Rage or Bless on, and the numbers and rolls follow.

**Build:** First slice: extend custom modifiers with a name, a switch, more than one target, a die or number and
advantage. Show the effects on the Main tab. Add ready-made effects later.

**Accept when:**
- A switched-off effect changes no number.
- A "+1d4" effect on attacks and saves adds the die to these rolls only.
- An effect that ends at a long rest is off after that rest.
- Old custom modifiers load and work as before.

**Start:** `Sheet.jsx` (`MOD_TARGETS`, `SettingsTab`), `evaluate.js` (`customMods`), `shared/dice.js`,
`shared/character.js`.

**Data:** Not needed for player-made effects. Ledger already reads some item bonus fields. For spells such as
Bless, we could not confirm an effect field in the main spell files. The local copy also has Foundry files with
`effects` entries: 83 in `data/spells/foundry.json`. `data/foundry-items.json` has them for 193 items and
18 magic variants. `data/class/foundry.json` has more. We only counted them. Ledger does not load these files
(`server/data/loader.js`, `STATIC_FILES`).

**Open questions:** Only player-made effects, or ready-made ones too? May Ledger read the Foundry files from the
data source of the operator?

### T7: Conditions change rolls (M)

**Value:** A player does not forget the disadvantage or the speed limit of a condition.

**Build:** Add a curated table for each rules year. It covers speed, attacks, ability checks, saves and
initiative. The sheet sets the roll mode and names the reason.

**Accept when:**
- With Poisoned, attack rolls and ability checks have disadvantage, and the roll label names the reason.
- With Restrained, the sheet shows speed 0.
- Advantage from the player plus disadvantage from a condition gives a normal roll.
- A condition with no table row changes nothing.

**Start:** `shared/engine/curated.js`, `evaluate.js` (`computeSheet`, `computeSpeed`),
`Sheet.jsx` (`modeOf`, `ConditionsPanel`).

**Data:** No. `data/conditionsdiseases.json` has 30 condition entries. Their fields hold text and references, not
rule values.

**Open questions:** Can the player ignore a condition for one roll?

### T8: Hit point box for death saves and damage types (S)

**Value:** The sheet does the small calculations that players often get wrong in combat.

**Build:** Apply the result of a death save. Accept a damage type in the damage input.

**Accept when:**
- At 0 hit points, a roll of 10 or more adds one success. A roll from 2 to 9 adds one failure.
- A natural 1 adds two failures. A natural 20 gives 1 hit point and clears all marks.
- "-10 fire" with fire resistance removes 5 hit points and says why. "-10" removes 10.
- The concentration save DC uses the damage after resistance.

**Start:** `client/src/lib/hp-input.js`, `client/src/components/HpField.jsx`, `Sheet.jsx` (`HpBox`, death saves),
`evaluate.js` (`applyResistances`), `shared/engine/concentration.js` (`noteHit`).

**Data:** Partly. Ledger already collects resistances and immunities. A resistance with a condition needs a
manual choice. We did not look for vulnerability data.

**Open questions:** Does damage at 0 hit points add a failure automatically?

### T9: Critical hits and off-hand attack (S)

**Value:** After a natural 20, a player rolls the correct damage with one click.

**Build:** Add a "Critical" damage roll to the attack row. Add an off-hand line for two light weapons.

**Accept when:**
- After a natural 20, the row of that attack offers "Critical".
- A critical "1d8+3" rolls "2d8+3".
- The off-hand line adds a negative ability modifier. It adds a positive one only with Two-Weapon Fighting.

**Start:** `Sheet.jsx` (`AttacksPanel`), `evaluate.js` (`computeAttacks`), `shared/dice.js`.

**Data:** Weapon properties are present, and the attack computation reads them. We did not check the data entry
for Two-Weapon Fighting.

**Open questions:** Do you use house rules for critical damage? How must the Nick mastery appear?

### T10: Spell filters and feature search (S)

**Value:** In combat, a player finds all bonus actions and reactions among the spells at once.

**Build:** Add filter chips to the Spells tab and a name search to the Features tab.

**Accept when:**
- The chips Action, Bonus action, Reaction, Concentration and Ritual narrow the spell tables.
- With two time chips on, spells of both times show.
- "Clear" shows all spells again. An empty result shows a message.
- The feature search shows only matching features and opens them.

**Start:** `SpellsTab.jsx`, `shared/engine/spell-list.js` (`castingTimes`), `Sheet.jsx` (`FeaturesTab`).

**Data:** Yes for spells. For features, we could not confirm a field for action, bonus action or reaction in the
main class files. So this slice gives features only a name search.

**Open questions:** Do you want one "My turn" list with attacks, spells and resources later?

### T11: Level-up: changed values and replaced choices (M)

**Value:** A player sees what a new level changes and can replace a choice at the correct time.

**Build:** Show before and after values on the level-up page. Offer a replacement where a curated rule allows it.

**Accept when:**
- Before the player confirms, the page lists changes of hit points, spell slots, spell limits and resources.
- Where a rule allows one replacement, the page offers one and shows the old and the new entry.
- "Cancel" leaves the character unchanged.
- A class level with no replacement rule shows no replacement.

**Start:** `client/src/pages/LevelUp.jsx` (preview), `shared/engine/decisions.js` (`openByAge`),
`client/src/components/Choices.jsx`, `shared/engine/curated.js`.

**Data:** The changed values come from the engine. We could not confirm a data field that says when a player may
replace a choice.

**Open questions:** A curated list, or free replacement with a warning? The "Roll" button now rolls again on each
click (`LevelUp.jsx:127-130`). Must the first roll stay?

### T12: Use potions and ammunition (M)

**Value:** Healing and ammunition stay correct without a manual change of the quantity.

**Build:** Add "Use" to healing potions. Link a ranged attack to an ammunition entry.

**Accept when:**
- "Use" on a healing potion rolls its dice, adds the hit points and lowers the quantity by one.
- A ranged attack row shows the quantity of the selected ammunition.
- An attack lowers it by one. The player can switch this off.
- At quantity 0, the row shows a warning, and the roll still works.

**Start:** `Sheet.jsx` (`InventoryTab`, `AttacksPanel`), `evaluate.js` (`computeAttacks`),
`shared/engine/scrolls.js` (similar "Use" logic).

**Data:** Partly. 36 base items in `data/items-base.json` have `ammoType`. We could not confirm that each healing
potion has a dice tag.

**Open questions:** Do you want to get back a part of the ammunition after combat?

### T13: Game master: group rest and level progress (M)

**Value:** The game master starts a rest for the group and tells the players when they level up.

**Build:** First slice: a rest request and a "level up" signal from the party page. Add XP in a second slice.

**Accept when:**
- The game master sends a short or long rest request. Each open sheet shows it.
- The sheet changes only after its player confirms in the rest dialog (T3).
- The server accepts a request only from the game master of that party.
- After the "level up" signal, each member sheet shows a link to the level-up page.

**Start:** `client/src/pages/Party.jsx` (`MemberCard`, `PartyPage`), `server/api.js`, `server/live.js`,
`shared/character.js`.

**Data:** No data for rests and milestones. For XP, a "Character Advancement" table is in `data/book/book-phb.json`
and `data/book/book-xphb.json`. Ledger does not load these files now (`server/data/loader.js`).

**Open questions:** Does your group use XP or milestones? May the game master apply a rest without a confirmation?

### T14: Favorites (M)

**Value:** A player keeps the most used things in one place.

**Build:** Add a star to attacks, spells, resources, items and skills. Show a Favorites box on the Main tab.

**Accept when:**
- A star adds the entry to the box.
- A click in the box does the same as a click in the original list.
- A removed item leaves the box.
- Old characters load, and a backup keeps the favorites.

**Start:** `Sheet.jsx` (Main tab), `SpellsTab.jsx`, `shared/character.js`, `server/backup.js`.

**Data:** No data needed.

**Open questions:** Is T10 enough at first, so that this ticket can wait?

### T15: Inventory comfort and attunement limit (M)

**Value:** A player finds items, pays money with correct change and sees the correct attunement limit.

**Build:** Three small parts that can ship separately: inventory search, "Pay" for coins, and a class rule for
attunement. The attunement rule is done. It reads the number from the text of a feature.

**Accept when:**
- A search shows matching items, also in closed bags, and names the bag.
- A payment of 5 sp from 1 gp leaves 5 sp.
- A payment above the owned total changes nothing and says why.
- An Artificer of level 10, 14 or 18 has an attunement limit of 4, 5 or 6.

**Start:** `Sheet.jsx` (`InventoryTab`), `client/src/components/Coins.jsx` (`MoneyPanel`),
`shared/engine/shop.js`, `evaluate.js` (lines 1122 and 1450).

**Data:** The TCE and EFA Artificer features give the limits 4, 5 and 6 as text. We saw no field for the number.
So this needs a curated rule.

**Open questions:** Must "Convert all coins" be part of this ticket?

## Not worth it or out of scope

- Targets and automatic damage on targets: Ledger has no tokens or targets.
- Token vision, movement automation, teleport and falling: these need a battle map.
- Animations, 3D dice, music and map modules: these are for a virtual tabletop.
- A full editor for activities: Ledger reads 5etools data and does not need a second item format.
- Enchantments that change other items: high effort, and T6 covers the common numbers.
- Bastions: a separate downtime system. Add it only if a group asks.
- Piety, renown and factions: optional rules that few sheets need.
- Sheets for vehicles, monsters, encounters and factions: these are not character sheets.
- Variant encumbrance levels: Ledger already shows the load and the capacity.
- Unidentified items: a possible later addition to loot drops. Ledger has no such state now.
- Create a spell scroll from a spell: Ledger already uses and copies scrolls.
- A separate edit mode: Ledger already separates the builder from the sheet.

## Open points

- We read code, templates, language keys and manifests. We did not open Foundry, so we did not see the sheet run.
  The descriptions of dnd5e come from its source files.
- We did not read compendium packs. So we do not know which features of the dnd5e content use each activity.
- The data counts come from one local 5etools copy on the state date. Another data source can differ.
- The statements "has no" for Ledger come from code reading and text search. We did not start Ledger for this study.
- A second check covered the data counts and the Ledger claims of T1 to T5. It did not read the dnd5e files again.
  Check the code references of a ticket before you start it.

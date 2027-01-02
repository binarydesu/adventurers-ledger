# Features

Adventurer's Ledger is a character builder and party tracker for D&D 5e, for the 2014 and the 2024
rules. It is a web app: players need only a browser. The app ships no content of the rulebooks. It reads data in the
5etools format. The code has the MIT license.

The goal is full support for both versions of the rules, also with partner content and homebrew. The tests at each change
and the tests with real data use both versions. The tests at each change use the 2024 rules more often.

All editions have the features on this page. What only one edition has is in its own README:
[server edition](server/README.md), [static edition](static/README.md), [hosted edition](hosted/README.md).

## Character builder

- Four ways to start: guided steps, quick build, random character, or import of an exported character. You can discard a character in the guided steps.
- A trash keeps a deleted character for 30 days.
- Guided steps: class, background, species, ability scores, equipment, spells and options, details, review. The step "Review" shows the whole character.
- Any start level from 1 to 20, and characters with more than one class. The step "Class" has a level for each class.
- 2014 rules: another skill or tool, when two of species, background and start class give the same one.
- The text of the rule at each decision, if the data has one.
- The builder shows each open decision and says what it is for. A live preview shows the result. Feat choices respect level prerequisites. A sign marks feats and options with other prerequisites that the character does not meet.
- A dice button on every decision picks a random valid option. One click fills all open decisions.
- Ability scores: standard array, point buy, manual, or dice with your own formula (for example `4d6kh3`).
- Custom background by the 2014 or the 2024 rules.
- Optional class features, for example from Tasha's Cauldron of Everything. The builder says which standard feature they replace.
- Lists like the 5etools list pages for spells, feats, invocations and items: search, sortable columns, filters that include or exclude a value, and bars for numbers such as the price. The lists of classes, backgrounds and species have filters too. The lists of items, monsters and NPC spells start with the rules version of the character, the party or the NPC, and a filter brings back the other one.
- Allowed sources for each character without a party: all, only some, or all except some. The list has a search and filters for the kind of source and the rules version.
- Starting equipment with item groups, such as your druidic focus, arcane focus or holy symbol.
- Name generator and backstory generator from the tables of your data.
- A character editor in pixel art and a crest editor for the picture, in the hosted edition and the server edition.
- An own picture for each character. In a 5etools site, a character without one shows the initials of its name, and a drawing from another edition stays.
- A window compares species, variants, classes, subclasses, feats and other options side by side.
- Species that you build from a list of traits, as in some homebrew books. One button takes the usual traits.
- A part "From your DM" for boons, transformations, bonus feats and other options that no class gives.
- Large pictures of species, classes and backgrounds, also from homebrew.
- Weapon mastery is a list of weapon kinds with filters and the rule of each mastery property.

## Character sheet

- Hit points with a typed field ("-5" damage, "+8" healing), temporary hit points, hit dice, death saves, rests.
- A Constitution saving throw after damage during concentration. A wrong damage number can be corrected.
- Switches for the action, the bonus action and the reaction that you used in this turn. In a fight of the party, they clear when your turn starts.
- A line at the lower edge of the sheet while a fight of the party runs: the round, whose turn it is, and who is next. It calls out your own turn, and a click opens the initiative. It says no more than that page, so a hidden monster stays hidden.
- One list for the turn: weapons, spells and features by action, bonus action and reaction, with the to-hit value or the save, the damage and the range. The spell slots are above it.
- The mastery of a weapon stands in the row of its attack, with the damage on a miss or the saving throw if it has one. A click on the name opens the rule. Only the 2024 rules have weapon mastery.
- Marks for masteries that last until the next turn of the attacker, such as Vex, Sap and Slow, with the attacker and the end. A mark is a reminder and changes no numbers. The DM sets marks on monsters in the initiative.
- The extra damage that a feature gives a hit, such as Divine Strike, below the attacks: the dice or the number at the level of the character, the type and "once per turn". A click rolls it, and a click on the name opens the rule. Dice with a name of their own, such as Superiority Dice, stand beside the dice of the class. The app reads both from the text, so homebrew works too.
- Switches for the states of features, such as a rage, a bladesong or a transformation. The app reads their values from the text, so homebrew works too. A list has what you choose again at a rest.
- A switch spends what the state costs, such as one use of a rage, and "Take back" gives it back.
- Effects, conditions and states with a time of up to 1 minute end by themselves. The initiative of the party counts the turns, or "New turn" does. "On again" brings back what is over.
- Switches for a lower attack roll with more damage, such as Great Weapon Master of 2014, and for one better weapon, such as Sacred Weapon or the weapon of Hex Warrior. They change only the attacks that the text names.
- Advantage and disadvantage that a feature or an item always gives count in the rolls. "Notes for rolls and values" names advantage and disadvantage under a condition or for a moment, such as the one of Reckless Attack, the lowest roll and rolls that you can repeat. It also names a bonus for a moment or under a condition, such as +2 to the armor class until the end of a turn or 10 feet more speed, with its number and the words of the rule. If a feature or an item makes others roll a saving throw, it names the ability and your DC. It names abilities that have no number too, such as a sight through magical darkness, telepathy or a rule for Hit Dice.
- Each advantage and each disadvantage has its reason in the row of the skill or the attack, such as "Disadvantage: Plate Armor (no training)". If both cancel each other, the row says so.
- "Where the numbers come from" shows each part of a number: of the armor class, the speed, the attacks, the saving throws, the skills and the death saves, with the name of each part. It is in the menu "More" of the sheet. It also names what has no effect, such as a condition that an immunity stops.
- Armor without training, loud armor and heavy weapons give disadvantage by themselves, as the rules version says.
- Damage with a type, such as "-8 fire", counts resistance, immunity and vulnerability, and a message names the source. A message says when the damage kills at once.
- Death saves count bonuses, penalties and features that let a lower number count as a 20.
- Effects of spells, such as Bless, Haste, Barkskin and Mage Armor, and own effects. A spell on a weapon, such as Magic Weapon or Shillelagh, asks for the weapon. The app reads the effect of other spells from their text. A spell that only gives a condition has no effect in this list, because the sheet has the conditions. The values show an active effect, and the rolls count it. An own spell effect ends with the concentration.
- The line "On you" shows the effects, the conditions, the exhaustion and the concentration on every tab, with what each of them does.
- "Choose actions" says which weapons, spells, features and items have a row in the list for the turn. The others are small buttons in the same group.
- Resources and a dice roller. Click an ability, save, skill or initiative box to roll.
- Roll on a table of the books with a click on the die in its head. The line with the result has a mark, and the dice log has its text.
- Spells in tables by level, with concentration, ritual and material marks. The columns of all boxes line up.
- A casting time column: Action, Bonus action, Reaction or a longer time.
- A mark names each spell that comes from a species, a feat, a feature, a subclass or an item, and how you use it. A spell that only the text of a feature gives is there too, and its free casts use the counter of the feature.
- A spellbook view lists the spells that a caster could prepare after the next long rest.
- Inventory with bags and containers, weight, coins and attunement.
- Own items: weapons, armor, shields, potions and magic items such as a ring or a wand, with or without an item of the data as a template. They can have bonuses, extra damage, ability scores, resistances, attunement and charges. They count on the sheet like an item of the data.
- Values and limits that stand only in the text of an item count while you use the item: senses, speeds, bonuses, proficiencies, and counters such as "until the next dawn", for stored spell levels or for minutes of use. A weapon and spells that only the text has are on the sheet too. This works for homebrew too, if the sentence is clear.
- Packs of the starting equipment, from "Add item" and from the treasury come as single items. A pack from the shop stays whole until the player selects "Unpack".
- Split a stack into two, for example to put a part of the rations into a bag. Equal stacks in the same place combine with one click.
- One click uses up a piece of a stack, such as a ration.
- Drag and drop moves items into bags and out of them, with a mouse or a finger.
- Each bag has a box of its own with its contents. It shows its load, and its weight limit if the data has one.
- A spell scroll stores its spell. The row shows if the character can read it, with the save DC and the attack bonus.
- Another item that holds one spell of choice, such as an enspelled staff, stores its spell too. The character casts it in the tab "Spells".
- Use a spell scroll with its ability check, or copy it into the spellbook of a wizard for the time and the coins.
- A list for the armor model of an armorer. The sheet has the speed, the counters and the actions of this model only. The dialog of a rest also has the list.
- Custom modifiers, counters, resistances and immunities for what the app does not know.
- In a Wild Shape form, all values of the sheet follow the form, with the reason of each value. This works for the 2014 and the 2024 rules, which differ.
- Checks with tools, with the ability of your choice, below the skills.
- Cover against attacks as a switch: it counts for the armor class and for Dexterity saving throws.
- A dialog for movement and load: jumps, falls with their damage, and what the character can carry. Features that change these values count.
- 2014 rules: the variant "Encumbrance" for a party.
- Companions and Wild Shape with a monster browser. It has the filters of the 5etools bestiary, for example ranges for CR, armor class and hit points.
- The armor class and the hit points of a companion follow its character when the stat block has a formula for them. The attack bonus, the damage and the save DC in its texts do too. For a creature of a spell, the card has the level of the spell and the variant.
- The tab of the companions names what the features of the character give to a companion, with the numbers.
- A feature that makes one weapon better is a switch with the list of the weapons. The attack of this weapon then has the bonus.
- A star marks favorite forms and companions. One click assumes a favorite form.
- The box "Actions" has a button "Use" for each healing potion. It rolls the dice, adds the hit points and takes one potion.
- A private journal.

## Party

- Each party uses the 2014 or the 2024 rules. Live updates show changes at once. Each character has one row with hit points, armor class, initiative, passive values, save DC, spell slots, resources and conditions.
- The pages of a party are Group, Initiative, Treasury, Notes and, for the DM, Prepare. The same row of links is on each of them.
- Shared and private notes, and a dice log. The DM can roll in secret: a switch in the dice log makes all rolls of the DM secret, and the rolls from the stat blocks of monsters are secret by default. The DM can show a secret roll to the players later.
- Initiative tracker with typed or rolled values. Monsters, NPCs and sidekicks have hit points and temporary hit points there. "Undo" takes back the last steps.
- The DM opens the stat block of a monster in the initiative with a click on its name. Conditions of monsters are labels that open the rule, and the players see those of a visible monster.
- Monsters that arrive in a later round wait where only the DM sees them. The end of a fight can become a hidden note with the rounds, the characters and the monsters.
- A character that a player makes after an invite joins the party right away. In the editions without a server, this also works while the table is closed: the invite link has the settings of the party, and the character joins later. The DM can save the characters of the players as files, for a player who has no backup.
- In the editions without a server, "QR code" shows the invite link as a picture that a phone can scan. The picture can be copied or saved.
- Own items with rules for the treasury and the loot drops. The player who claims one has all of its values at once. The search for loot also finds magic forms such as "+1 Longsword".
- Treasury with coins and loot. Players claim what they take, and can put own items and bags in for others.
- A trash keeps a deleted party for 30 days, with its notes, encounters, loot and treasury. Only the DM sees it.
- A setting for each party keeps players from adding items on their sheet.
- Loot drops: the DM prepares coins, items and bags, and drops them after a fight. A generator suggests hoards and what monsters carry.
- Encounter planner for the DM: difficulty by the 2014 or 2024 rules, with hints and a second opinion by the Lazy Encounter Benchmark.
- The list of monsters in the planner has filters and favorites, and the app suggests monsters. They can arrive in a later round, also in more than one wave.
- An encounter has notes and loot, and one button fills the initiative tracker.
- NPCs for the DM: a full copy of a monster or an empty form, with a field for each value, a live stat block and a private note. An NPC belongs to the DM and is there in each party of the DM.
- The app computes the proficiency bonus, saves, skills, initiative, passive Perception and hit points of an NPC. The DM can overwrite each of them and take it back.
- A new challenge rating suggests new hit points, armor class, attacks, save DCs and proficiency bonus. They come from the averages of the monsters in the data, and the DM takes the ones that fit.
- A search puts a spell into a text of an NPC, and its name opens it in the stat block. An attack has fields, and the app writes its sentence in the form of the 2014 or 2024 rules.
- An NPC goes into an encounter and into the initiative like a monster. The players see there what they see of a monster, and nothing else of it. It can have a name for the players until the DM shows the real one, and the picture of a monster.
- Sidekicks: an NPC with a sidekick class of the rules data and a level. A dialog goes through the levels, asks for the choices and shows the old and the new values. The last level can go back.
- A sidekick that casts spells starts with the ones that its class recommends for its role. The app counts them, offers the ones of its role, and writes the slots, the save DC and the attack bonus into the stat block.
- The page "Prepare" says when a sidekick is behind the average level of a party where it travels.
- The DM shares a sidekick with one player or with all players on the page "Group". They see its card and its stat block there, and they change its hit points. The private note stays with the DM.
- A sidekick with a name for the players shows this name in all texts. The hit points and the sharing belong to the party, so a sidekick can travel in two parties.
- A sidekick is on the side of the group. The encounter planner counts it as a character of its level, and the DM can leave it out.
- "Show to players in initiative" and "Add the party" add a sidekick to the initiative. Its hit points there are the ones of its card, also after the end of the fight. The players with whom the DM shares it see them and send its initiative. The others see what they see of a monster.
- Levels: free, by milestone or by experience points. The DM releases levels, gives points, and can ask for average hit points and one class.
- A private plan for later levels. At the level-up, the player takes over what it has for this level.
- An equipment shop for the DM in the builder.
- Party notes: the DM writes session recaps and handouts and shows them to the players.
- Clocks: a circle with 2 to 12 steps shows the progress of a danger or a plan. The DM moves it and decides whether the players see it.
- Own roll tables for the DM: one result in each line, with or without ranges. A roll is secret until the DM shows it. A table belongs to the DM and is there in each party of the DM.
- Allowed or blocked sources for each party, also from a 5etools blocklist export.

## Homebrew

- Skills of homebrew books work like the standard ones.
- The DM can choose variants of the rules for a party. A party can have several of them.
  - Critical hits: for 1d8+4, the standard rules give 2d8+4, "Perkins crits" give 8+1d8+4, and "Crits double everything" give (1d8+4) × 2. A character without a party has its own choice.
  - Skills of a book: with The Lord of the Rings Roleplaying, all characters of the party have the skills of that book, for example Old Lore in the place of History.
  - The same works with the Crystalpunk Campaign Guide, Dark Matter, Neon Odyssey, Obojima and Arcadia Issue 11. The data must have the book.
  - Spell points: each caster has one pool of points in the place of spell slots.
  - Honor or Sanity: each character has an additional ability score with checks and saving throws, and the DM changes it during play.
  - Epic Heroism or Gritty Realism: the rests take less or more time, and the dialog of a rest follows this.
  - Proficiency dice: the sheet shows and rolls a die in the place of the proficiency bonus.
  - No weapon mastery (2024 rules): the sheets and the builder show no masteries. The choices of the players stay stored.
- A banner above the sheet names the parts of a character that the app does not apply.
- In the tab "Features", "see text" marks a feature with a value that is not on the sheet, such as a speed for a time. The open feature names these values.
- Formulas in the texts of features and items show the number of your character, such as "8 plus your Wisdom modifier and Proficiency Bonus = 14". Dice in such a formula roll with a click. The rows of the actions show the save DC, the healing, the temporary hit points and the damage. This does not work for the texts of spells.
- The app reads files in the 5etools homebrew format, also partner content. A homebrew file can add only entries of its own sources.
- The goal is that partner content and homebrew always work, as well as the official books. The tests at each change use invented homebrew. The tests with real data read real homebrew files only for the check of the spell slots.
- A data check finds what the app cannot read or apply. The sheet names the part that belongs to the character.

## Export and import

- Printable sheet and PDF download.
- Spell cards for paper, in the size of a trading card. You choose the spells. A long text goes on to the next card.
- Fills the official 2024 character sheet. The player brings their own copy of that PDF.
- Character export for Foundry VTT 14 (`dnd5e` system) and import of Foundry actors and of character files. The uses of features and the charges of items go with the character in both directions. See [FOUNDRY.md](FOUNDRY.md).
- The items in the export have pictures, inline rolls and links to your own 5etools website. A macro for the module Plutonium adds its pictures, texts, rolls and effects.

## Interface

- Made for a computer, a tablet and a phone, with controls that are large enough for touch (WCAG 2.2 target size). The goal is that every page works well and looks right on all of them, in all common browsers. The tests at each change use the sizes of a computer, a tablet and a phone. Tests on real devices are open ([#9](https://github.com/binarydesu/adventurers-ledger/issues/9)).
- English. You can add other languages, see [TRANSLATING.md](TRANSLATING.md).

## What version 1 promises

These rules apply from version 1.0 on. The numbers before 1.0 have no promise, but the project already works by these rules.

**Your files stay good.** Each version 1.x loads the characters, the parties and the backups that version 0.9.0 or a later one saved. A test does this with real files of these versions (`test/old-files`). An older version does not have to load a file of a newer one.

**Tested versions.** Other versions can work too, but nobody tests them.

| Program | Tested version | Test |
|---|---|---|
| Node.js | 22, 24 and 26 | At each change, all unit and server tests |
| Chrome and Edge | Chromium 161 | At each change, all browser tests of the static edition and a part of the tests of the others. Each night, all tests of the others |
| Firefox | 162 | At each change, the static edition. Each night, the hosted edition, and all pages of the server edition in the sizes of a phone and a tablet |
| Safari, and all browsers of an iPhone | WebKit 27.2 | The same tests as Firefox. WebKit on Linux is close to Safari, but it is not Safari. |
| 5etools | 2.42.1 | A person starts the tests with real data before each release |
| Foundry VTT | 14.371 with `dnd5e` 6.1.2 | A person imports characters when the export changes, see [FOUNDRY.md](FOUNDRY.md) |

**What can change at any time:**

- The API of the server.
- The format inside the files. Do not write programs that read them.
- The result for homebrew that breaks the 5etools format.
- Texts, pages and the places of buttons.

**Security updates.** Only the newest version gets them. An update inside of 1.x keeps your data, so you can always take the newest version.

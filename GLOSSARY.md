# Adventurer's Ledger

A self-hosted character builder and party tracker for D&D 5e. This glossary gives the words for building a character.

## Building a character

**Character document**:
The stored record of one character: its **Answers** and its play state. The rules engine computes everything else from it.
_Avoid_: character data, save file

**Decision**:
Something the player must answer to build a character. A **Decision** is a **Choice** or a **Pool**.
_Avoid_: prompt

**Choice**:
A **Decision** with a list of options and a count, for example two skills from a class list.
_Avoid_: question

**Pool**:
A **Decision** where the player fills a limit from a list, for example the spells that a wizard knows or the skills for Expertise.
_Avoid_: picker

**Answer**:
What the player picked for one **Decision**. The **Character document** stores it.
_Avoid_: selection

**Pick**:
The selection of species, background or level 1 class. A **Pick** is not a **Decision**, but it opens the **Decisions** that follow from it. A new **Pick** deletes the **Answers** of the old one.
_Avoid_: base choice

**Open decision**:
A **Decision** with fewer **Answers** than it needs. `evaluate` marks it with `missing`, for **Choices** and **Pools** alike.
_Avoid_: unresolved, unanswered

**Trash**:
The place of a deleted character or party for 30 days. Only its owner sees it there and can restore it. For a party, this is the **DM**.
_Avoid_: recycle bin, archive

**DM**:
The Dungeon Master, the person who runs a party. Each party has one.
_Avoid_: game master, GM

**Variant**:
A change of the standard rules, for example the skills of a book or spell points. The **DM** chooses the variants of a party, and they count for all characters of the party.
_Avoid_: setting, rules version (this is 2014 or 2024)

**Mark**:
A reminder of a weapon mastery on a character or a monster, for example Vex. It names the attacker and its end, and it changes no numbers.
_Avoid_: condition, effect (the heading of the group in the app keeps this word)

**Counter**:
A limited number of uses that a character spends and gets back, for example rages, the charges of a wand or the free use of a spell. Spell slots and hit dice are no **Counters**.
_Avoid_: resource (the heading in the app and the stored field names keep this word)

**Mode**:
What a player picks for a feature during play and can change again, for example the model of an armor. It is a part of the play state. A **Mode** is not a **Decision**.
_Avoid_: pick, stance, form

**State**:
What a feature does for a time, for example a rage. The player switches it on and off on the sheet, and a rest ends it. A **State** can have a pick inside it, for example the animal of a rage. It is a part of the play state.
_Avoid_: effect (this is a spell or an own change), condition, buff

**Duration**:
How long a **State**, a condition or an effect lasts, counted in the turns of its character. What is over ends by itself, and the player can bring it back until the next turn.
_Avoid_: timer (this is the word of the code)

**Cover**:
What stands between a character and an attack: half or three-quarters. The player switches it on, or a feature gives it.
_Avoid_: shelter, protection

**Form**:
The creature whose body a character has with Wild Shape. The sheet then has the values of this body, and the mind and the features of the character.
_Avoid_: companion, state

**Encounter**:
A fight that the DM prepares: monsters with their numbers, the characters that take part, and a note.
_Avoid_: battle, combat

**NPC**:
A figure with a full stat block that a **DM** makes, for use in any party of this **DM**. It starts empty or as a copy of a monster, and it stays the same when the monster changes. Only the **DM** sees it, unless it is a shared **Sidekick**. It can have a name for the players, which stands for its real name until the **DM** shows this one. A person without a stat block belongs in the notes of the party.
_Avoid_: own monster, custom monster, villain

**Sidekick**:
An **NPC** with a sidekick class and a level that travels with a party. The **DM** builds it and can share it with one player or with the whole party.
_Avoid_: companion (this is a monster of one character), hireling

**Clock**:
A name with a number of steps that shows the progress of a danger or a plan, for example 4 of 6. The **DM** moves it.
_Avoid_: progress bar, timer, countdown

**Roll table**:
A list of results with a die that chooses one, from a book or from the **DM**.
_Avoid_: table (this is the open connection of a party), random table

**Table**:
The open connection of a party in the static edition and in the hosted edition. It runs in the browser of the DM, and the players connect to it.
_Avoid_: room, session, lobby

**Invite link**:
The address and the secret that let a player join a **Table**, with a copy of the settings of the party for the time before the table opens.
_Avoid_: invite code (the server edition has this for its short codes)

**Own item**:
An item that a player or the DM makes. It can have rules, and then it changes the values of the character while it is equipped.
_Avoid_: custom item, homebrew item (homebrew is a file with data)

**Template**:
The item of the data that fills the form of an **Own item**. The user can do without one.
_Avoid_: base item (that is the common item of a magic form), "made from"

**Loot drop**:
Coins, items and bags that the DM prepares. Only the DM sees them until they go into the treasury.
_Avoid_: reward, hoard

**Plan**:
The class and the **Answers** for levels that a character does not have yet. Only the player sees it. A level-up can take it over.
_Avoid_: build, draft

**Released level**:
The highest level that the DM lets a character reach.
_Avoid_: unlocked level, cap

**Edition**:
One of the three forms of the app that the same code builds: the server edition, the static edition and the hosted edition.
_Avoid_: version, variant

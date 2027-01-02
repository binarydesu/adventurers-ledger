# Modules

`scripts/engine-modules.mjs` writes this page from the code. Do not change it by hand. The text of a module is the comment
at the top of its file.

## server/data

### brew-images.js

Pictures of homebrew. A homebrew file names a picture by its web address. The app serves such a picture like one of the data source: the build gives it a path, "brew/&lt;hash>.webp", and only the server knows the address behind it. The address must belong to HOMEBREW_HOSTS, the hosts that the operator allows for homebrew.

Exports: `FLUFF_PROPS`, `BrewImages`, `slimFluff`

### build-process.js

Builds the compendium in a separate Node process. Homebrew is untrusted input: if processing it takes too long, needs too much memory or crashes, only this process dies. The server keeps serving the previous data and quarantines the homebrew that caused the failure.

Exports: none

### compendium.js

Builds the normalised "compendium" bundle sent to clients from raw 5etools data + homebrew. The bundle keeps the native 5etools entity format (so the rules engine stays portable), but with `_copy`, `_versions` and subraces already resolved and unneeded fields stripped.

Exports: `NEEDED_LISTS`, `buildCompendium`

### content-policy.js

The global content policy of the admin, like the 5etools block list: blocked sources and entries never reach the clients.

Exports: `normaliseContentPolicy`, `blockedFinishedItems`, `applyContentPolicy`, `allowedImages`

### copy-creature.js

What only creatures have in a `_copy`: the `_mod` operations for senses, skills, spells and the like, and the texts such as "&lt;$to_hit__str$>", which depend on the numbers of the creature. Behaviour follows the reference implementation in 5etools (js/utils.js, MIT License, (c) TheGiddyLimit and contributors). Homebrew can use all of this, so nothing here trusts the data.

Exports: `calculate`, `fillVariables`, `CREATURE_MODS`

### copy.js

Resolution of 5etools `_copy` / `_mod` / `_versions` data inheritance. Behaviour follows the reference implementation in 5etools (js/utils.js, DataUtil.generic.copyApplier), MIT License, (c) TheGiddyLimit and contributors. Re-implemented here without 5etools runtime dependencies.

Exports: `isSafePath`, `splitByTags`, `isLinearRegex`, `applyCopy`, `resolveCopies`, `expandVersions`

### entries.js

What the parts of the data build need to know of a single entry: its key, its rules version and the fields that stay.

Exports: `nameSource`, `strip`

### game-tables.js

The tables that the encounter planner and the loot generator need: experience points, encounter budgets and treasure. They come from the books and the loot file of the operator's 5etools data. The app has no copy of them. A table that is missing or has another form is null, and the planner then works without it. The data is untrusted, so every cell is checked and copied into plain lists.

Exports: `levelXp`, `buildGameTables`

### homebrew-entries.js

What the homebrew files of a build give to the lists of the data. A file gives only entries of its own sources, and none of these is an official source. So a file can never replace an official entry, also not when it was uploaded before the official data was there.

Exports: `HomebrewEntries`

### image-index.js

The pictures of the entries: which ones a page can show, and which paths the server gives out.

Exports: `buildImageIndex`, `imagePathsIn`

### loader.js

Loads raw 5etools JSON (and images) from a local directory or an HTTP(S) 5etools site. HTTP mode: Basic Auth (or extra headers), on-disk cache with ETag/Last-Modified revalidation, a refresh TTL, low concurrency and backoff on 429/5xx, so the source site sees very little traffic.

Exports: `STYLES_FILE`, `fetchBrewImage`, `isAllowedDataPath`, `loaderConfigFromEnv`, `DataLoader`, `IMAGE_PATH_RE`

### monster-averages.js

The averages of the monsters at each challenge rating, for the NPCs of the DM (shared/npc/npc-rating.js). They come from the monsters in the 5etools data of the operator, separately for the 2014 and the 2024 rules. The build computes them once.

Exports: `monsterAverages`

### monster-index.js

The monster index: one short entry for each monster, for the search on the server, the initiative tracker and the list of the monster browser (monster-stat.js).

Exports: `buildMonsterIndex`

### monster-stat.js

The data layer keeps one stat block per monster of the (policy-filtered) bestiary (shared/monster-stat.js), and the short list of all monsters for the monster browser. Monster data is untrusted (homebrew).

Exports: `monsterListRows`, `monsterTags`, `monsterListAnswer`, `STAT_LIMITS`, `buildMonsterStat`, `initiativeBonus`, `speedLine`, `speedNumbers`

### net-guard.js

Outbound HTTP for the data source, with a guard against server-side request forgery.

Exports: `ipv6Words`, `isBlockedAddress`, `BlockedAddressError`, `guardedLookup`, `assertAllowedHost`, `safeFetch`

### request-queue.js

The requests to the 5etools source, for the data and for the pictures: never more than a few at the same time.

Exports: `RequestQueue`, `RemoteQueue`, `lendPlaces`

### sanitize.js

Defensive JSON handling for 5etools data and (untrusted) homebrew uploads.

Exports: `DataError`, `safeJsonParse`, `assertMaxDepth`

### source-list.js

The list of the sources of a build: the books and the homebrew files that the entries of the data name.

Exports: `buildSources`

### species-lists.js

The species and the subspecies of the bundle, from the entries of the data after their `_copy`. The 5etools data calls them "race" and "subrace".

Exports: `getSubraceName`, `weighted`, `buildSpecies`

### spell-classes.js

Which classes and subclasses have a spell. The 5etools data has a file of its own for this. Older formats and homebrew write the classes at the spell, or the spells at the class.

Exports: `linkSpells`

## shared

### avatar.js

The drawn character: a small pixel picture that stands in for a portrait. This file knows its parts and picks them. The drawings are in client/src/lib/avatar-art.js. All of them are made for this app.

Exports: `AVATAR_PARTS`, `AVATAR_NAMES`, `AVATAR_COLORS`, `AVATAR_GROUPS`, `hiddenParts`, `cleanAvatar`, `avatarFor`, `shuffleAvatar`, `PICTURES`, `pictureKind`, `initialsOf`

### character-fields.js

The fields of a character document, and how two writers change it at the same time. A save sends only the fields that changed. The newest value of each field wins. This module knows no rules of the game, so the server can use it without the rules engine. Client and server use the same functions.

Exports: `FIELD_GROUPS`, `KEEP_MS`, `MAX_CHANGES`, `FieldError`, `parseField`, `isNewField`, `withoutNewFields`, `isPrivateField`, `withoutPrivate`, `isStateField`, `sameValue`, `diffFields`, `applyFields`, `parseChanges`, `mergeChanges`, `stampChanges`

### character-state.js

The play state of a character document: hit points, slots, counters, conditions and what else changes at the table.

Exports: `newState`, `pruneState`, `validateState`

### character.js

Character document model: creation, schema validation (shape + size limits) and migrations. Used by the client (before saving) and the server (on every write) - the server never trusts input. The other files take everything for a document from here, also what character-state.js and validation.js have.

Exports: `SCHEMA_VERSION`, `lookOf`, `characterEvent`, `newCharacter`, `migrate`, `validateNoteEntry`, `validateCharacter`, `validateSummary`, `LIMITS`, `ValidationError`, `newState`, `pruneState`, `validateState`

### clocks.js

The clocks of a party: {id, name, steps, value, visible, version, createdAt}. The API, the backups and the answers of a table read them with the same checks. The version grows with each change, so that a late answer replaces nothing newer.

Exports: `CLOCK_LIMITS`, `parseClockFields`, `parseClock`

### crest.js

The crest of a character: a coat of arms that stands in for a portrait. This file knows the parts of a crest and picks them. The drawings are in client/src/components/portrait/Crest.jsx. All of them are made for this app.

Exports: `METALS`, `COLORS`, `FIGURES`, `CREST_PARTS`, `PART_NAMES`, `hueOf`, `pick`, `chance`, `classFigures`, `cleanCrest`, `crestFor`, `shuffleCrest`

### dice.js

Dice expression parser and roller. Grammar (whitespace ignored): term (("+"|"-") term)* term := [count] "d" faces [("kh"|"kl") keep] | integer The terms at the start can stand in brackets with "*2" behind them: "(1d8+4)*2+1d8". Their total counts twice. Hard limits keep the parser safe against abuse (it also runs on the server).

Exports: `DICE_LIMITS`, `DiceError`, `parseDice`, `cryptoRandInt`, `rollDice`, `CRITICAL_RULES`, `CRITICAL_ROOM`, `criticalDice`, `normaliseExpression`, `d20Expr`, `describeRoll`, `readRollResult`

### dm-docs.js

The documents that belong to a DM and to no party. Each kind has its own collection in both stores (server/store.js and client/src/backend/static/store.js) and its own list in both kinds of backup. A new kind needs a line here, its routes (as in server/roll-tables.js) and a name in the summaries of the two backups in the client. `parse` checks the `data` of a document. The stored form is {id, ownerId, version, createdAt, updatedAt, data}.

Exports: `DM_DOCS`

### dm-tables.js

The roll tables that a DM makes: {name, lines: [{min, max, text}]}. The die has the highest number of the lines, and each of its results has exactly one line. The DM writes them as text with one result in each line. The form in the browser reads this text, and the server and the backups check the lines again.

Exports: `DM_TABLE_LIMITS`, `dieOf`, `findProblem`, `readTableText`, `tableText`, `parseDmTable`

### encounter-plan.js

Prepared encounters of the DM: the monsters, who of the group takes part, and a note. Pure functions. The server checks every request and every backup with them, and keeps the encounters away from the players.

Exports: `ENCOUNTER_LIMITS`, `monsterId`, `rowId`, `splitRow`, `moveRow`, `parseEncounter`, `keepNpc`, `fighters`

### fight-line.js

What the sheet of a character says about the running fight of its party. It reads the list that the user also sees on the page "Initiative", so it knows nothing about hidden figures.

Exports: `fightLine`

### hp-change.js

Changes of the hit points of a figure without a sheet: a monster, an NPC or a sidekick. Pure functions.

Exports: `MAX_TEMP_HP`, `changeHp`

### initiative-clash.js

The same values changed on both sides: here without a connection, and on the server in the meantime. `mergeInitiative` would take the own ones, so the page asks the DM first. Pure functions.

Exports: `clashOf`

### initiative.js

The initiative list of a party. Client and server use the same functions. No rules engine and no React here.

Exports: `EMPTY_INITIATIVE`, `MAX_COMBATANTS`, `MAX_REMOVED`, `MAX_USED_NAMES`, `isRunning`, `currentIdOf`, `readInit`, `sortCombatants`, `turnWithout`, `sortInitiative`, `startFight`, `isFriend`, `endFight`, `emptyList`, `stepTurn`, `setInits`, `addCombatants`, `numbersOf`, `newPlayer`, `newSidekick`, `withoutCharacters`, `linkCharacter`, `monsterFields`, `npcFields`, `newMonsters`, `removedOf`, `removeCombatant`, `fightReport`, `moveCombatant`, `toggleCondition`, `toggleMasteryMark`, `waitingOf`, `addWaiting`, `patchWaiting`, `removeWaiting`, `joinWaiting`, `arrivingNow`, `waves`, `mergeInitiative`, `undoStep`

### leveling.js

When a character may gain a level. The DM of a party chooses the way: free, by milestone or by experience points (XP). The server checks each new level with these functions, and the pages use them to show what is open. The XP that each level needs come from the game data. A party stores them with its rule, so that the server and a player without a connection need no game data for the check.

Exports: `LEVELING_MODES`, `MAX_XP`, `MAX_LEVEL`, `LevelingError`, `areSteps`, `parseLeveling`, `levelOfXp`, `countedXp`, `mayReach`, `levelIsReady`, `levelProblem`

### loot.js

Loot drops: the DM prepares loot (coins, items, bags) and later drops all of it, or single entries, into the party treasury. Pure functions. The server keeps prepared drops away from the players.

Exports: `LOOT_LIMITS`, `parseDrop`, `releaseFromDrop`, `describeEntries`, `countDropEntries`

### mastery-marks.js

The marks of a figure for a weapon mastery that lasts until the next turn of the attacker, such as "Vex, from Mira". A mark reminds the table and changes no number. A character has its marks in the play state (`state.masteryMarks`), and the initiative list has those of all other figures.

Exports: `MAX_MARKS`, `readMarks`, `marksField`, `isSameMark`, `addMark`, `toggleMark`

### monster-stat.js

Compact stat blocks of monsters and of the NPCs of a DM. Monster data is untrusted (homebrew), so every value is type-checked, cut to a size limit and copied into plain objects. The browser uses this file for the preview of an NPC.

Exports: `MOVES`, `STAT_LIMITS`, `FORMULA_LENGTH`, `isObj`, `text`, `num`, `moveValue`, `speedNumbers`, `speedLine`, `numberInText`, `fixedHitPoints`, `armorClass`, `damageText`, `commaParts`, `defenseList`, `cleanEntries`, `initiativeBonus`, `buildMonsterStat`, `copyStat`

### prerequisite.js

The prerequisites of feats and optional features as text, and the names of the feat categories. The lists, the details and the decisions of the builder all take them from here.

Exports: `featCategoryName`, `pactName`, `prerequisiteText`, `PREREQUISITE_KINDS`

### qr.js

A QR code (ISO/IEC 18004) of a text, as a square of dark and light modules. Byte mode only, with the text as UTF-8, and the error correction levels L and M. The app has its own encoder, so that an invite link goes to no other service.

Exports: `qrCode`

### roll-table.js

A roll table: a table with a die in the head of its first column. The app rolls the die and finds the line. The entries come from the 5etools data or from homebrew, so a table that this file does not understand gives null.

Exports: `ROLL_TEXT_MAX`, `cutText`, `cellsOf`, `readRollTable`, `lineAt`, `lineText`

### source-colors.js

The colors of the books on a 5etools site. They come from its style sheet, so the app has no list of its own. Each color keeps its hue and gets the lightness that the abbreviation of a book needs on the grounds of the app (rule R17).

Exports: `readSourceColors`, `colorsOfSource`

### source-names.js

Source code -> full name, extracted from 5etools js/parser.js (MIT License, (c) TheGiddyLimit and contributors).

Exports: `SOURCE_NAMES`, `SOURCE_ABBREVIATIONS`

### spell-text.js

The casting time, the range and the duration of a spell in words. The app and the PDF files use the same functions. The data is untrusted, so each part can be missing or have another type.

Exports: `spellTime`, `spellRange`, `spellRangeShort`, `spellDuration`

### tags.js

The markup of 5etools text ("{@spell fireball|phb}") and the links to a 5etools website. The app and the Foundry export share it.

Exports: `FIVETOOLS_PAGES`, `tokenize`, `safeHttpUrl`, `tagEntry`, `siteLink`, `diceExpr`

### text-rules.js

The characters that a text of the user may have. Names, titles and dates are one line: they take no control characters and no characters that change the direction of the text. A longer text may also have tabs, line breaks and the marks for a word that goes from right to left. All checks of names and notes use these functions.

Exports: `isLine`, `isText`, `cleanLine`, `lineWithoutMarks`, `textWithoutMarks`, `MIN_REGISTRATION_CODE`

### treasury.js

Party treasury: coins, loot items and a short history. Pure functions, no server or client code. The server validates every request with these functions and applies claims to character documents. All input is untrusted: the parse functions accept only known keys and fixed limits.

Exports: `COINS`, `TREASURY_LIMITS`, `TreasuryError`, `emptyCoins`, `newTreasury`, `ensureTreasury`, `copyEntry`, `treasuryView`, `parseCoins`, `addCoins`, `negateCoins`, `parseName`, `parseNewItem`, `parseEntry`, `countEntries`, `takeEntry`, `applyItemPatch`, `pushHistory`, `splitCoins`, `hasCoins`, `creditCoins`, `creditItem`, `creditEntry`, `takeFromCharacter`

### used-actions.js

What a character used in this turn: the action, the bonus action and the reaction. The state is only in the browser tab of the player: {used, turn}. `turn` is the round of the last own turn that the state knows, or 0 without a fight.

Exports: `TURN_ACTIONS`, `NOTHING_USED`, `readUsed`, `toggleUsed`, `ownTurns`, `followFight`

### util.js

Shared helpers used by the server, the rules engine and the client. Framework-free on purpose: this module runs in Node and in the browser.

Exports: `ABILITIES`, `lc`, `plainName`, `displayName`, `STANDARD_ARRAY`, `POINT_COST`, `POINT_BUY_BUDGET`, `SIZE_NAMES`, `SKILLS`, `CONDITIONS`, `DAMAGE_TYPES`, `DMG_TYPE_CODES`, `abilityMod`, `profBonus`, `fmtMod`, `crToNumber`, `crToPb`, `slug`, `entKey`, `parseUid`, `deepClone`, `uniq`, `progressionAt`, `stripTags`, `tagDisplayText`, `summarizeEntries`, `capital`, `IMAGE_PATH_RE`

### validation.js

What the checks of a character document share: its limits, the error with the place, and the checks of single values. The input is untrusted. A check returns the clean value, or it throws a ValidationError.

Exports: `LIMITS`, `ValidationError`, `isObj`, `ID_RE`, `requiredStr`, `str`, `weightOf`, `int`, `key`, `isInherited`, `moreValues`, `checkedList`

### variants.js

The variants of the rules that the DM chooses for a party. They count for all characters of the party. A party stores {kind: value}, and only the kinds that differ from the standard rules. The engine gets them as `sourcePolicy.variants`.

Exports: `VARIANTS`, `variantKinds`, `readVariants`, `areVariants`

## shared/engine

### ability-increases.js

The increases of ability scores that the player spreads: which ones a grant of the data allows, and whether the stored Answer fits. The Answer comes from a document, so every ability and every number is checked.

Exports: `abilitySpec`, `onlyAbilityValue`, `validateAbilityValue`, `validateAsiValue`, `describeAbilityAlt`

### ability-words.js

The names of the abilities in a text.

Exports: `ABILITY`, `abilityOf`

### actions.js

What a character can do with an action, a bonus action or a reaction: because of a feature, a feat, a trait or an item, with a spell, and what everybody can do. The data has a field for this only for spells and for the standard actions. For the rest, the rule text is read. The list is a help, not a ruling: the player can hide a row and add one by hand. The data is untrusted, so the walk and the length of every pattern test have limits.

Exports: `ACTION_TYPES`, `typesOfText`, `featureId`, `featureActions`, `actionItems`, `spellActions`, `spellValues`, `hasNick`, `attackRows`, `splitTimed`, `splitStandard`, `standardActions`, `rowResources`, `actionList`, `actionChoices`, `setAction`, `hideAction`, `showAction`, `pickWeapon`, `addAction`, `attackCount`

### attack-action.js

Whether an attack itself takes a bonus action or a reaction: "You can use your fangs to make an unarmed strike as a bonus action." It is not the same as "As a bonus action, you grow fangs", after which the Attack action uses them.

Exports: `attackAction`

### attack-boosts.js

What the player switches on for some attacks only: a lower attack roll for more damage ("take a -5 penalty to the attack roll. If the attack hits, you add +10 to the attack's damage"), and a weapon that a feature makes better for a time. A boost is {on, words, attack, damage, ability, canUse, die, dice, type, isEnhancement}: `on` says which attacks have it, in the form of `allowedAttacks`, or as {id} for one weapon. `words` are the ones of the text. `attack` and `damage` are functions of {mod, pb}. `ability` is one that a weapon can use instead of its own, see weapon-ability.js, and `canUse` gives the proficiency with the weapon. A spell can also give `dice` with their `type`, and `die`, another die for the weapon, as a function of {totalLevel}, see SPELL_EFFECTS in curated.js. `isEnhancement`: a weapon has only the best bonus of this kind. A text in another form gives nothing.

Exports: `attackTrade`, `imbuedWeapon`, `boostsOf`

### attack-limits.js

What makes a value of an attack wrong for the character: the attack belongs to another creature, the weapon is gone, or the damage counts only for some targets. The readers of attacks then give no values.

Exports: `OF_ANOTHER`, `isNotOwn`, `isLimited`, `wordsBehind`

### attack-reach.js

How far an unarmed strike or a natural weapon reaches, as the text of its feature says it.

Exports: `reachIn`, `longerReach`

### attack-sentence.js

What a sentence says about the attack that the character makes: melee or ranged, an unarmed strike or not, and the words for the weapon. attack-weapon.js then finds the attacks that these words mean. The sentence is in lower case.

Exports: `attackIn`

### attack-time.js

When the character has a weapon that is not always there: during a rage, while shifted, while a feature is active, or a few times per rest. The box "Actions" keeps such an attack behind a line that names this time, so that it does not look permanent. The module reads the sentences of the feature. It looks for the shortest name of the time first.

Exports: `hasCondition`, `timeOf`, `timeKey`, `timeWords`, `timeText`

### attack-weapon.js

Which attacks of the sheet the words for a weapon mean: "a light melee weapon", "your bite or claw", "the same weapon". attack-sentence.js finds these words in the text. Words that are not clear mean no attack.

Exports: `hasProperty`, `allowedAttacks`

### attack-words.js

One form for the many ways in which books and homebrew write about an attack. "Your unarmed attacks now do 1d6 magical slashing damage on hit." means "Your unarmed strikes deal 1d6 slashing damage on a hit." The modules that read weapons of the body and of features then need one pattern for the sentence and not one for each way to write it.

Exports: `plainAttack`

### background-texts.js

The tools and languages of a background that stand only in its list of proficiencies: "Languages: Two of your choice". 5etools has fields for them, but partner content and homebrew can leave them empty. This module writes each line as a sentence that text-proficiencies.js knows. Another line gives nothing.

Exports: `backgroundSentences`

### bags.js

Bags and other containers in the inventory. There is one level only: a bag never goes into a bag. An entry is in a bag when `entry.container` holds the id of the entry of that bag. An entry is a bag when the data gives its item a containerCapacity, or when `entry.bag` is true (a custom item that the user marked, or a bag from the party treasury). All functions return a new list. They never change what they get.

Exports: `isContainerItem`, `isBag`, `isWeightlessBag`, `bagWeightLimit`, `repairContainers`, `removeEntries`, `moveEntry`, `canMoveEntry`, `setBagMark`

### better-strikes.js

The features that improve the unarmed strike of the character, such as "Your unarmed strikes deal 1d6 ...". They stand only in the text. The module reads sentences of a fixed form and never the name of a feature.

Exports: `betterStrikes`, `limitedStrikes`

### blocked-parts.js

The parts of a character that a source list switches off, for example the one of a party. The character keeps them, and they come back outside the party. The species, the class and the background stay on in every party.

Exports: `blockedParts`

### blocklist.js

Import of a 5etools "Blocklist" export (file type "content-blocklist") into the content settings of the server or into the sources of a party. The file comes from outside: every field is checked, and no text of the file becomes a property name. The server checks the result again when it is saved.

Exports: `BLOCKLIST_LIMITS`, `POLICY_LIMITS`, `BlocklistError`, `parseBlocklist`, `parseBlocklistText`, `mergeIntoContentPolicy`, `mergeIntoSourcePolicy`

### cast-levels.js

The level of a spell that a feature or an item casts higher than its own: "you can cast hellish rebuke as a 2nd-level spell", "you can cast thunderwave at 3rd level from the lance". The data marks most of them ("hellish rebuke#2"). This module knows the mark, and it reads the text where the mark is not there.

Exports: `markedLevel`, `castLevels`

### casting.js

Casting a spell from the sheet: what a cast can spend, the dice of a spell at a slot level, and the change of the play state. The results hold ids and numbers. The client turns them into text. The data is untrusted, so every field is checked.

Exports: `canRitual`, `castChoices`, `defaultChoice`, `applyCast`, `addDice`, `spellRolls`

### class-dice.js

The dice that grow with a class, such as Sneak Attack, for the sheet. The value comes from the class table at the level of that class. The data is untrusted, so every cell is checked.

Exports: `cellValue`, `classDice`, `columnDie`, `tableValues`

### class-list.js

The classes of a character and the level of each one. The ids of many Answers name the level of the character, such as "L5:asi". If a level in the middle goes, the later levels move down, and their Answers move with them.

Exports: `addClass`, `setClassLevel`, `removeClass`

### class-table.js

The values that a class has only in its table: spell slots, the Pact Magic slots, and columns such as "Martial Arts". `level` is the class level.

Exports: `columnNumber`, `optionColumns`, `slotRowAt`, `pactSlotsAt`, `unarmoredMovement`, `martialArtsDie`, `casterOf`, `isPactCaster`, `slotLevelOf`

### companion-notes.js

What the features of the character give to its companions: "The creature adds your proficiency bonus to its weapon damage rolls", "Your steel defender gains a +2 bonus to Armor Class". A companion is a stat block that the player adds, and the sheet cannot know for which one a feature counts. So the tab of the companions shows the sentences with their numbers, and the player decides.

Exports: `companionNotesIn`, `companionNotes`

### companion-texts.js

The numbers in the texts of a companion that depend on its owner: the attack bonus, the damage and the save DC. A text such as "Bonus equals your spell attack modifier" becomes the tag "{@hit 7}", so the attacks of a companion are read and rolled as those of any other monster. A number that is not completely clear stays as the stat block has it.

Exports: `TEXT_LISTS`, `valuesInText`, `valuesInEntries`, `textsNeedSpellLevel`

### companion-values.js

The armor class and the hit points of a companion whose stat block gives a formula in words, such as "13 plus your Wisdom modifier" or "30 + 10 for each spell level above 3". The text can come from homebrew: this file reads it part by part and gives no value for a text that it does not understand completely.

Exports: `MAX_SPELL_LEVEL`, `readCompanionFormula`, `readPartsAt`, `companionOwner`, `sumOf`, `companionChoices`, `companionValues`, `companionStat`

### companions.js

Companions and Wild Shape: pure functions without framework or server code.

Exports: `COMPANION_ROLES`, `damagePool`, `healPool`, `tempPool`, `companionHp`, `changeCompanionHp`, `monsterAttacks`, `plainEntry`, `formExtras`, `parseWildShapeTable`, `wildShapeInfo`, `wildShapeFilters`, `formProblems`, `startWildShape`, `endWildShape`, `damageWildShape`, `healWildShape`

### concentration.js

Concentration saves after damage. A hit does not end anything by itself: it opens a check with its damage. The check keeps the hit points from before and after the hit, so that a mistyped damage can be corrected in one place and the hit points follow. All functions change the play state that they get.

Exports: `CHECK_LIMIT`, `concentrationDc`, `hpSnapshot`, `concentrationSave`, `pendingChecks`, `noteHit`, `canAdjustHp`, `closeCheck`, `correctHit`, `mergeHits`, `setConcentration`

### conditions.js

The conditions that a figure can have. The box on the sheet and the initiative list offer the same ones.

Exports: `conditionsFor`, `conditionName`, `conditionTone`, `conditionChoices`

### consumables.js

Things that a character uses up: healing potions and ammunition. The data is untrusted, so every field is checked.

Exports: `AMMO_TYPES`, `NO_AMMO_COUNT`, `healingDice`, `drinkPotion`, `weaponAmmo`, `shoot`, `chooseAmmo`

### core-books.js

The core books of each rules version, and the choice between the same thing from several books.

Exports: `handbookOf`, `guideOf`, `defaultCoreSources`, `isCoreBook`, `coreFirst`, `onlyCore`

### core-values.js

The values of the 5etools data that a sheet cannot do without. If 5etools gives such a field another name or another form, the engine reads nothing there, and a wizard would have no spell slots without a word. So the data build asks here which of these values are gone, and the app shows it to everybody.

Exports: `CORE_VALUES`, `measureCoreValues`, `missingCoreValues`

### counters.js

The counters of a character: what the sheet shows under "Resources". A counter has an id, a maximum and a recharge: "short", "short1" (one use on a short rest, or `atShortRest` uses, and all on a long rest), "long", "day" or "none". The play state stores the spent uses under the id, so the form of an id must not change (docs/adr/0003-ids-of-counters.md). `buildCounters` gets plain values and never changes them. The data and the character are untrusted.

Exports: `chargeId`, `counterOwner`, `rechargeAmount`, `itemCharges`, `freeUseCounters`, `itemSpellUseId`, `buildCounters`, `withFeatureCounters`, `countersNamed`, `spentUses`, `usesLeft`, `setSpent`, `spendUses`, `restCounters`, `dayRolls`, `dayAmount`, `newDayCounters`, `spentCharges`, `withCharges`, `withoutCharges`

### critical-rolls.js

The additional dice of critical hits, the attacks that are critical below a 20, and the death saves that count as a 20, from the effects of the character. The forms of the texts are in text-criticals.js and text-critical-range.js.

Exports: `criticalExtras`, `criticalExtrasOf`, `criticalRanges`, `criticalOf`, `extraDice`, `deathSaveCritical`

### curated.js

Curated rules: mechanics that 5etools only describes in prose. Matching is by feature name (case-insensitive) plus optional class / ruleset / origin constraints. Anything not covered here can still be handled on the sheet with custom modifiers. A table with a name from the data as its key has `__proto__: null`, so it does not find "constructor" and the like.

Exports: `SPELL_EFFECTS`, `CRITICAL_FEATURES`, `RESOURCE_COLUMNS`, `TAKES_OWN_COUNTER`, `FEATURE_RESOURCES`, `FEATURE_MODES`, `AC_FORMULAS`, `NATURAL_ARMOR_TRAITS`, `FLAT_EFFECTS`, `EXPERTISE_FEATURES`, `EXTRA_ATTACK_FEATURES`, `PACT_ATTACK_FEATURES`, `STRIKE_COLUMNS`, `MULTICLASS_SLOTS`, `matchesRule`, `matchesRuleOfOwner`, `OPTIONAL_FEATURE_REPLACES`, `SKILL_VARIANTS`

### damage-text.js

The damage of an attack as a text, such as "1d8+3".

Exports: `withMod`, `averageOf`

### damage-words.js

The words for damage and for a choice of the player, as parts of the patterns of all readers of texts.

Exports: `DICE`, `DIE`, `TYPES`, `TYPE`

### damage.js

Damage and death: what a resistance leaves of a hit, and what a death save or a hit at 0 hit points does. The functions with `s` change the play state that they get.

Exports: `typesIn`, `resistedDamage`, `defenseNames`, `specialTypes`, `diesAtOnce`, `markDead`, `applyDeathSave`, `hitWhileDown`, `applyHeal`, `withSameDamage`

### data-check.js

Checks the entries of the rules data before the engine reads them. The 5etools format can change, and homebrew is often less exact than the books. A value with a clear meaning is repaired. A value that the engine cannot read is taken out, so that it never breaks a character, and the entry keeps a note about it in `_check`.

Exports: `CHECKED_KINDS`, `checkEntry`, `checkData`

### data-index.js

Lookup structures over a compendium bundle (5etools format, pre-resolved by the server).

Exports: `classKey`, `subclassKey`, `parseClassFeatureRef`, `parseSubclassFeatureRef`, `classFeatureId`, `subclassFeatureId`, `sourceOf`, `variantKey`, `createIndex`, `getClassFeature`, `getSubclassFeature`, `featureRef`, `getEntity`, `getAnyItem`, `flexibleAbility`

### decisions.js

Decisions: the one place that writes Answers into a Character document. A Decision is a Choice or a Pool (see GLOSSARY.md). Every call takes a document and the data index, and returns the next document with a fresh `evaluate` result, so no caller holds a stale result.

Exports: `isEmpty`, `answer`, `togglePrepared`, `rootOf`, `ownsClassDecision`, `pick`, `setLevel`, `open`, `asksFor`, `openByAge`, `fitsCaps`, `fill`

### duration-of.js

How long the things that are on a character last by their rules: the spells, the states of features and the own effects.

Exports: `EFFECT_TIMES`, `durationsFor`

### durations.js

How long something lasts, in turns of the character: "end" (this turn), "next-start" or "next-end" (the next turn), or a number of rounds. A longer time than MAX_ROUNDS gives null: nobody counts it at the table, and a rest or the player ends it. The texts of the data are untrusted.

Exports: `MAX_ROUNDS`, `durationIn`, `featureDuration`, `canGoOn`, `spellDuration`

### encounter.js

The encounter planner: how hard a fight is for a group, what to watch out for, and suggestions for monsters. The numbers of the books come from the server (server/data/game-tables.js). Without them, only the benchmark counts.

Exports: `SHAPES`, `xpTable`, `monsterXp`, `groupFactor`, `budgets`, `benchmark`, `assess`, `livesIn`, `coreMonsters`, `suggestionPool`, `suggestEncounters`, `carriesTreasure`

### equip-use.js

Whether it makes a difference that an item is equipped. The sheet offers "Equipped" only there, so a lamp or a day of rations has no such button. In doubt the answer is yes: the texts of homebrew say more than the app can read.

Exports: `canEquip`

### equipment.js

Starting equipment: turns 5etools `startingEquipment` (class / background) into selectable options and applies a selection to the character's inventory.

Exports: `equipmentLines`, `textItemRef`, `repairItemRefs`, `itemGroupChoices`, `itemRefName`, `humanizeEquipmentType`, `grantChoices`, `mergeReloadSizes`, `toolPicks`, `equipmentMissing`, `replaceStartingEquipment`, `applyStartingEquipment`, `autoEquipItems`, `newItemId`

### evaluate.js

The rules engine: evaluates a character (a list of decisions) against compendium data and returns every derived value plus the choices and selection pools the character still owes. Pure function of (character, data, options) - no I/O, no framework. This file has the order of the steps. The modules in `collect` collect what species, background, class levels, feats and items give, and `sheet/sheet.js` computes the values.

Exports: `evaluate`

### expertise.js

Expertise: the Pools for it, from the features of classes and from grants of the data.

Exports: `pickExpertise`

### favored.js

The favored enemies and terrains of a ranger, as in the 2014 rules: which ones a feature lets the player choose, which ones it names, and what they are good for. A feat such as Elemental Adept has the same choice for a type of damage. The data has no fields for it, so this module reads sentences of a fixed form.

Exports: `FAVORED`, `HUMANOIDS`, `favoredOf`

### favorites.js

The favorites: ids such as "form:&lt;monster>" and "companion:&lt;monster>" of a character, and "monster:&lt;monster>" of the DM, which the browser stores. The box "Wild Shape" and the tab "Companions" show those of a character.

Exports: `MAX_FAVORITES`, `FAVORITE_RE`, `favoriteId`, `favoritesOf`, `isFull`, `toggleFavorite`

### feat-once.js

Which feats a character can take again. In both rules versions, a feat counts once, unless it says otherwise. Many books say it only in the text, so the field `repeatable` of the data is not enough.

Exports: `TakenFeats`

### feature-refs.js

The references inside the text of a feature to other features of the class or the subclass: which ones there are, which of them the player chooses, and what binds them to a state.

Exports: `collectRefs`, `optionRefs`, `collectOptionBlocks`, `strongerState`, `stateOf`, `boundByState`

### feature-text.js

The one way from the entries of a feature to the sentences that the readers of texts know. A reader gets blocks with sentences that have no tags and the usual words, and it only looks for its forms in them. The data is untrusted, so this module limits the depth of the entries, the number of blocks and the length of a sentence.

Exports: `MAX_SENTENCE`, `MAX_DEPTH`, `sentences`, `lowerWords`, `NOT_ABOUT_FEATURE`, `PLAIN_PART`, `READING`, `sentencesOf`, `blocksOf`, `allTexts`, `plainTexts`, `findForm`, `withoutChoices`, `sentenceReader`

### feature-weapons.js

The attacks that a feature creates and that no item of the inventory has: a blade of psychic energy, the weapon of an armor model, claws during a rage, a bolt of light. They stand only in the text. The module reads sentences of a fixed form, like natural-weapons.js, and never the name of a feature.

Exports: `limitedCreations`, `classKeyOf`, `featureWeapons`

### filters.js

The filters that the 5etools data writes as text, such as "level=1|school=E;D" for spells or "type=martial weapon|property=finesse;!heavy" for weapons.

Exports: `readFilter`

### fixed-values.js

The values that a feature of a class or a subclass always gives, from its text. The books and homebrew often leave the fields of 5etools for resistances, senses and speeds empty. This module goes through the entries and finds out whether a value depends on an action, a time, a state or a choice. sentence-values.js reads the value of each sentence.

Exports: `isBrew`, `defensesInArmor`, `resistanceByKind`, `fixedValues`, `LIMITS`

### form-values.js

What a character has only in a Wild Shape form, from the texts of its features: "While you are transformed by Wild Shape, you gain a +2 bonus to AC." The app knows when the character is in a form, so the player switches nothing. A sentence with a choice or a cost, and one with another form, gives nothing.

Exports: `formValues`, `castsInForm`

### free-book-spells.js

The spells that a feature adds to a spellbook by name: "you add the animate dead spell to your spellbook". The spells of a school that the player can choose, such as the ones of Evocation Savant, come from the fields of the data.

Exports: `freeBookSpells`

### gains.js

The Choices that give a skill, a tool or a language. The same one can come from several places, so the engine marks what the character has already.

Exports: `givesGain`, `isMixedGain`, `gainKey`

### gear-rules.js

What worn armor and heavy weapons do to the rolls of a character: the disadvantages of the rules, in the form of `rollMods`. A text can take such a disadvantage away. Then the sheet names the feature that does it.

Exports: `ARMOR_KINDS`, `lacksTraining`, `armorMods`, `heavyMods`

### generators.js

Name and backstory generators. Name tables and the "reasons" / trinket tables come from the user's own 5etools data (names.json, life.json); the remaining tables in this file are original to this project.

Exports: `nameTablesFor`, `randomName`, `generateBackstory`

### held.js

What a character has at one point of its levels, for the prerequisites of feats and optional features. Each method answers whether something is missing. What the rules data does not have for the rules version is never missing: then the app does not know it, or the player cannot get it.

Exports: `hasWords`, `Held`

### hit-damage.js

The extra damage that a feature deals under a condition, such as Divine Strike: "you can cause the attack to deal an extra 1d8 radiant damage". The player knows when it counts, so the sheet shows it as a roll beside the class dice. The module also reads the dice with a name of their own, such as the Superiority Dice, and how both of them grow.

Exports: `linesOf`, `moreSpeedFrom`, `growthOfAnother`, `firstName`, `growthFrom`, `namesIn`, `levelFor`, `hitDamage`, `namedDice`

### hit-points.js

The hit points of a character: what a level gives without a roll, the maximum and the hit dice.

Exports: `averageHp`, `hitPoints`, `hitDice`

### infused-items.js

What an infusion gives to the one who uses the infused item: "A creature gains a +1 bonus to Armor Class while wearing the infused item." The character knows the infusion, but only the player knows whether the item is on this character. So it is a state: the text in the words of a state, for the reader in text-states.js.

Exports: `isInfusion`, `infusedEntries`

### item-form.js

The form for the rules of an own item: its texts, and the rules that they give.

Exports: `rulesDraft`, `draftOfKind`, `rulesOfDraft`

### item-formula.js

The formula that a magic variant can have for its weight or its value, such as "[[baseItem.value]] + 50000". The text can come from homebrew: this file reads its parts and never runs it as code.

Exports: `readFormula`

### item-id.js

A new id for an inventory entry.

Exports: `newItemId`

### item-limits.js

The fields of an item with a value that its text gives only for a time, against something or for one roll. The data has such a value in the same field as one that always counts. The sheet then has it as a note with its condition (sheet/moment-notes.js).

Exports: `makesShield`, `withLastingBonuses`, `forbiddenForBonus`

### item-rules.js

What an own item is and what it does by the rules: `rules` at an own item of a character, of the treasury or of a loot drop. The player or the DM fills it in. `kind` says what it is. `base` is the template, an item of the data: the own item keeps from it what the form does not have, such as its text and its spells. The rules count like those of an item of the data: only while the character has it equipped, and attuned where it needs that. All input is untrusted: `parseItemRules` builds a new object from known fields only. ruled-item.js gives an own item the fields of the data, item-template.js reads the rules of an item of the data, and item-form.js has the form.

Exports: `BONUSES`, `BONUS_FIELDS`, `ITEM_KINDS`, `kindGroup`, `ARMOR_WEIGHTS`, `WEAPON_CATEGORIES`, `WEAPON_PROPERTIES`, `AMMUNITION`, `RECHARGES`, `RULE_LIMITS`, `signed`, `codeOf`, `diceText`, `wholeIn`, `parseItemRules`, `readItemRules`, `isMagic`, `extraDamageText`

### item-score-picks.js

The ability scores that an item changes: the ones that only its text names, and the ones that the player chooses, such as "one ability score of your choice increases by 2". Such a choice is play state like a Mode (modes.js): the player makes it when the character has the item, and not in the builder.

Exports: `scoresInText`, `scorePicksOf`, `withPickedScores`

### item-stock.js

What an item holds when the character finds it: "The kit has ten uses", "This jar contains 1d4 + 1 doses". The player counts it down. A number of dice gives the highest number, and the player marks at once what the own one does not have.

Exports: `highestOf`, `stockOf`

### item-template.js

The rules that an item of the data gives as the template of an own item.

Exports: `fitsKind`, `rulesOfItem`

### item-text-fixes.js

Two values of an item that its text says clearly, while the field of the data has an older or a general one: the type of the damage of a weapon ("which deals force damage instead of piercing damage") and the charges that come back ("has 10 charges and regains 1d6 + 4 expended charges").

Exports: `damageTypeInText`, `gainInText`

### item-text.js

The text of a magic variant. It has placeholders for the values of the finished item, such as "{=bonusWeapon}" or "{=baseName/l}". The text can come from homebrew: a placeholder that nobody knows leaves the text.

Exports: `fillPlaceholders`

### item-uses.js

How often a character can use an item, when only its text says it: "Once used, it can't be used again until the next dawn." The data has a field only for charges. A limit in another form gives nothing: no counter is better than a wrong one.

Exports: `itemUses`

### item-values.js

What an item gives only in its text while it is in use: "While wearing these goggles, you have darkvision out to a range of 60 feet." The books often leave the fields of the data empty, and homebrew does it even more. The module brings the sentences of an item into the form of a feature, and the readers of features then find the values. A value that has a field in the data does not count again.

Exports: `asFeature`, `ownCriticalRanges`, `itemValues`

### item-weapon-text.js

The weapon that an item is by its text alone: "this +1 dagger can detect water", "The key transforms into a magic longsword", "The rod functions as a morningstar". The data of such an item has no weapon. The sheet then takes the values of the weapon that the text names.

Exports: `weaponInText`

### items.js

Inventory item resolution (base items, magic items, magic variants) and helpers.

Exports: `itemTypeCode`, `propertyCodes`, `isArmor`, `isShield`, `isWeapon`, `isMagicWeapon`, `itemLabel`, `baseNameOf`, `ruleNames`, `baseItemsFor`, `shownItem`, `templateRules`, `detailsOf`, `resolveItem`, `variantName`, `itemBonus`, `itemParts`, `itemActive`, `damageTypeName`, `meleeOnlyMastery`, `isRangedWeapon`, `weaponKinds`, `masteryWeapons`, `toolOptionItems`, `isOfLaterAge`, `equipmentTypeOptions`

### later-dice.js

The larger dice that a later feature gives to an earlier one: "When you use the Deductive Intuition benefit of your Mark of Detection feat, you can roll 1d6 instead of 1d4", "The damage die of your Hunter's Mark is a d10 rather than a d6".

Exports: `laterDice`, `grownValue`, `withLaterDice`

### level-changes.js

What a new level changes, and which one choice it lets the player replace. Both compare two results of `evaluate`: the character before the level and the character with it.

Exports: `levelChanges`, `levelSwaps`, `swapped`

### level-dice.js

The dice of an attack that grow with the level of the character or with empty hands, as a text says it.

Exports: `fullDie`, `laterDice`, `laterParagraphs`, `dieAtLevel`, `withoutEmptyHands`, `emptyHandsDie`

### loot-generator.js

Suggestions for treasure from the tables of the books (server/data/game-tables.js): what single monsters carry, and hoards with gems, art objects and magic items. The result has the form of a prepared loot drop, so the DM can change all of it.

Exports: `THEMES`, `rollAmount`, `lootTables`, `fitsVariant`, `basesFor`, `magicForms`, `carriedLoot`, `hoardLoot`

### mastery-rules.js

The rule of each mastery property: its values for one attack, how long it lasts, and whether the party plays with masteries. The values come from the text of the data, so a property of homebrew has them too. A text that is not clear gives no values, and the sheet then shows the rule only.

Exports: `areMasteriesOff`, `masteryOf`, `masteryRules`, `masteryEnd`, `masteryTone`, `lastingMasteries`

### modes.js

A Mode is what a player picks for a feature during play and can change again (GLOSSARY.md), for example the model of an armor. The pick is play state: `state.modes` has {id: value}. It is no Decision, so it is never open. The table of the features with a Mode is FEATURE_MODES in curated.js. This module reads the options from the data and splits a feature into the part that always counts and the part of the picked option. The data and the character are untrusted.

Exports: `modeId`, `modeRule`, `modeOptions`, `modeParts`, `pickedMode`, `setMode`

### moment-amounts.js

The hit points and the damage that a text gives at a moment: "When you reduce a hostile creature to 0 hit points, you gain temporary hit points equal to your Charisma modifier + your warlock level". The sheet cannot know when that is, so it shows the amount of this character as a note with the words that say when it counts. A feature with a row in "Actions" has the amounts there. Extra damage of a hit belongs to hit-damage.js, and values to moment-values.js.

Exports: `momentAmountsIn`

### moment-bonuses.js

The bonus that a text gives only for a moment or for some rolls: "When you fail an ability check, you can roll 1d10 and add the number rolled to the check", "You gain a +2 bonus to AC against that attack". The sheet cannot know when that is, so it shows the bonus with its number as a note, and the player decides. Bonuses that always count, or that a switch turns on, belong to text-effects.js and text-states.js, and this module leaves them out.

Exports: `rolledIn`, `momentBonusesIn`

### moment-saves.js

The saving throws that a text makes others roll, with the DC of this character: "When you hit a creature, it must succeed on a Constitution saving throw (DC 8 plus your Proficiency Bonus and Strength modifier)". A feature with a row in "Actions" has the DC there. For all others the sheet shows it as a note with the words that say when it counts.

Exports: `momentSavesIn`, `usualDcIn`

### moment-values.js

The defenses, senses and speeds that a text gives only for a moment or under a condition: "While you manifest your other form, you are immune to the charmed condition". The sheet cannot know when that is, so it shows the value with the words of the rule that say when it counts. Values that always count, or that a switch turns on, belong to fixed-values.js and text-states.js.

Exports: `plain`, `timeIn`, `linesIn`, `valuesOfOption`, `momentValuesIn`

### more-abilities.js

The additional abilities of a variant of the rules: Honor and Sanity. They work like the six standard ones, but no class, item or monster has them. A character document keeps them beside the six scores: - `abilities.more`: {hon: 11}, the score at character creation. Without a value, the Decision about the scores is open. - `abilities.moreRolled`: {hon: 14}, what the player rolled for it. - `state.scoreChange`: {hon: -1}, what happened to the score during play. It is play state, so the DM can change it too. The values stay when the DM switches the variant off.

Exports: `MORE_ABILITIES`, `MORE_SCORE`, `RAISED_BY_LEVELS`, `moreAbilities`, `withFreeAbilities`, `abilitiesOf`, `baseScore`, `openAbilities`, `withScores`, `standardArray`, `pointBudget`, `rolledScores`, `pointsSpent`, `scoresFit`

### more-uses.js

One or two more uses of another feature: "You gain an additional use of your Second Wind and Action Surge class features", "You can use your Shifting trait one additional time". A feature or a worn item says it. uses/other-features.js reads a new number of uses.

Exports: `addsUses`, `withMoreUses`

### multiclass.js

The ability scores that a character needs to multiclass into a class, or out of it.

Exports: `multiclassRequirement`, `meetsRequirement`, `requirementText`

### named-options.js

The options that the player picks once and for good from the text of a feat, a feature or an option: "You gain one of the following benefits of your choice." and then the benefits, each with a name. The picked ones are features of their own, with their values and their uses. state-picks.js and modes.js are for what the player can pick again later.

Exports: `namedOptions`, `ownEntries`

### natural-armor.js

The armor class that stands only in the text of a trait of a species. The data has no field for it. The text counts only with whole sentences of a fixed form, because a missing bonus is better than a wrong one.

Exports: `naturalArmor`

### natural-weapon-forms.js

The words with which the books and homebrew describe a natural weapon. natural-weapons.js walks through the texts, and this module knows the sentences: what a hit deals, what the weapon is called, and which ability it uses.

Exports: `WORDS`, `STRIKES`, `IS_STRIKE`, `IS_NO_STRIKE`, `BODY_PART`, `NAMED_ATTACK`, `IS_WEAPON`, `WEAPON_DAMAGE`, `ownAbilityIn`, `otherAbilityIn`, `isOnlyForDamage`, `PLAIN_NAME`, `typeBeside`, `weaponName`, `nounIn`, `attackNameIn`, `isBareStrike`, `abilitiesOf`

### natural-weapons.js

The natural weapons that stand only in the text of a trait or a feat, such as a bite, claws, horns or hooves. The data has no field for them. The text counts only with sentences of a fixed form: a missing attack is better than a wrong one.

Exports: `limitedWeapons`, `naturalWeapons`, `specialAttack`

### number-words.js

The numbers that a text writes as words.

Exports: `numberOf`

### numbers.js

Numbers from character documents and from the data. Both are untrusted, so a wrong value never reaches a sum.

Exports: `clampInt`, `dataNumber`, `sum`

### only-text.js

Which values of a feature stand only in its text. The module calculates the character with and without the feature: a value that the text promises, and that changes nothing on the sheet, is only text. The sheet tells it to the player, and test/realdata/only-text.test.js counts it for all features of the data.

Exports: `createTextCheck`, `shownFeatureOf`

### option-picks.js

An optional feature that the player can take more than once: how often, and the id and the name of each pick.

Exports: `optionTimes`, `pickId`, `pickName`, `picksOf`

### origins.js

Where something of a character comes from. An origin has a type, and `from` when something else gave it, for example a feat that a background gives.

Exports: `originLevel`, `comesFromOption`, `fromExtra`

### other-languages.js

5etools has a field for each usual language. For any other language it says only "other", such as {common: true, other: true} or a choice from ["elvish", "other"]. The name stands only in the text, so this module reads it there. It keeps no list of names: books and homebrew add their own languages.

Exports: `otherLanguages`

### own-attack.js

Whether the character itself makes the attack in a sentence. "You can make an attack" gives one, but "you can command it to make an attack" and "when you make an attack" do not. The sentence is in lower case.

Exports: `isOwnAttack`

### own-defenses.js

The resistances, immunities and vulnerabilities that the player adds by hand, for what the app cannot know. The kinds have the names of the lists of the sheet.

Exports: `DEFENSE_KINDS`, `isDefense`, `ownDefenses`, `defenseOptions`

### own-items.js

Own items, which no source has, with rules of their own if they do something (item-rules.js), and own changes to items of the data: a name, a note and a weight. The rule values of an item of the data stay as the data has them.

Exports: `ITEM_NAME_MAX`, `ITEM_DESCRIPTION_MAX`, `ITEM_NOTE_MAX`, `cleanWeight`, `parseWeightText`, `ownEntry`, `editEntry`, `isChanged`, `undoEdit`

### packs.js

Packs and bundles: items that the data says hold other items ("packContents"), such as the Explorer's Pack or Arrows (20). Unpacking replaces one of them with its contents, each as an entry of its own. New equipment comes unpacked. Only a pack from the shop stays whole, as the thing that the player paid for. The sheet has a button that unpacks it. The data is untrusted, so every field is checked.

Exports: `MAX_QTY`, `MAX_ENTRIES`, `packParts`, `unpackEntry`, `unpackSome`, `unpackClaimed`, `hasPack`, `unpackNew`

### parts.js

Where a number of the sheet comes from. A value is the sum of its parts, and each part says what gives it. So the sheet can name the reason of each bonus and each penalty, and the reasons always add up to the number.

Exports: `named`, `labeled`, `totalOf`, `shownParts`, `proficiencyPart`

### pick-words.js

The words with which a text lets the player choose. Each pattern answers another question of the readers of texts.

Exports: `ASKS`, `PICKED_ONCE`, `PICKS_SOME`, `LISTS_OPTIONS`, `MAY_LIST_OPTIONS`, `OPENS_PARTS`

### plan.js

The plan of the player for the levels to come. A character holds only what the plan adds: the classes of the later levels and the answers to their decisions. There is no second copy of the character, so nothing can differ: the character always comes first, and `evaluate` computes the planned levels from the data of today.

Exports: `planOf`, `plannedLevel`, `hasPlan`, `atLevel`, `broughtBy`, `planClass`, `planAnswers`, `takePlan`, `tidyPlan`

### prepared-formula.js

The formula for the number of prepared spells, such as "&lt;$level$> + &lt;$wis_mod$>" or "&lt;$level$> / 2 + &lt;$cha_mod$>". The text can come from homebrew: this file reads its parts and never runs it as code.

Exports: `evalPreparedFormula`

### prerequisites.js

Whether a character meets the prerequisites of a feat or an optional feature. `shared/prerequisite.js` has their text.

Exports: `isEpicBoon`, `featLevel`, `prereqMetBySheet`

### proficiency-wording.js

The usual words for a sentence about proficiencies, for text-proficiencies.js. Homebrew says "proficient" and "armour", writes "Charisma (Deception)" for the skill, and puts two things in one sentence. A change here never drops a word that limits the proficiency, such as "while" or "until".

Exports: `usualProficiencyWords`, `asSentences`

### proficiency-words.js

The words for a proficiency grant of the data, for the options of an either-or grant.

Exports: `anyOfYourChoice`, `describeProfObject`

### proficiency.js

Proficiency Dice, a variant of the rules: a die takes the place of the proficiency bonus in ability checks, attack rolls and saving throws. Save DCs and passive values keep the bonus. Each value of the sheet keeps its number with the bonus, and the roll stands beside it as a text such as "+3+1d4". `fmtMod` and `d20Expr` take the number or the text.

Exports: `proficiencyDie`, `proficiencyRoll`, `rollField`, `PROFICIENCY_ROLL_RE`

### promises.js

What a text promises: the values and rolls that its sentences name for the character. This module must not use the readers of the texts, because `only-text.js` checks with it what the readers miss.

Exports: `PROMISES`, `promisesOf`, `promisesIn`

### random-character.js

Random characters: builds a complete random character, or picks random starting equipment. Decisions are written by `fill` in decisions.js; this file only starts from a random base.

Exports: `randomStartingEquipment`, `randomCharacter`

### randomize.js

Randomizer: decides what to pick at random for a Decision. It never writes an Answer into a document. `fill` in decisions.js does that. `random-character.js` builds whole random characters.

Exports: `pickOne`, `pickMany`, `rollAbilityScores`, `classAbilityPriority`, `assignArray`, `pointBuyFor`, `placeScores`, `rollMore`, `fillScores`, `availableOptions`, `randomChoiceValue`, `STANDARD_ARRAY`

### rest.js

Short and long rests: the new play state, what a rest changes, and whether a state is still the one after a rest, so that the sheet can undo it. What a rest does to the counters is in counters.js.

Exports: `newDaysOf`, `hitDiceRegained`, `hitDieHeal`, `restState`, `restChanges`, `replaceState`, `samePlayState`

### roll-extras.js

What a text adds to a roll of damage or healing at a moment, or to the dice of it: "roll a d6, and you gain a bonus to one damage or healing roll of the spell equal to the number rolled", "you can roll one additional damage die", "you can roll 1d8 and use the number rolled instead of expending a Superiority Die". The sheet shows it with the number of this character. moment-bonuses.js has the bonuses to checks, attacks and saves.

Exports: `rollExtrasIn`

### roll-hints.js

The advantage and the disadvantage that a text gives only for a moment or under a condition that the sheet does not know: "You have Advantage on the next attack roll you make before the end of this turn". The sheet shows it as a note for rolls, and the player decides. text-rolls.js reads the sentences that always count, and it reads first.

Exports: `WHEN`, `NEXT`, `inWords`, `clausesIn`, `rollsIn`, `rollHint`

### roll-mods.js

What changes a roll besides the numbers of the sheet: effects that are on, such as "+1d4 on saves", and conditions, such as disadvantage on attacks. `rollMods` lists them for a character, and `adjustRoll` applies them to one roll.

Exports: `isRollTarget`, `EFFECT_DICE_RE`, `activeEffects`, `effectTone`, `effectParts`, `effectValues`, `exhaustionName`, `conditionRules`, `rollMods`, `d20Tags`, `shownEffects`, `addedDice`, `rollReasons`, `adjustRoll`

### rule-differences.js

Every question that the 2014 and the 2024 rules answer in different ways, with both answers. The rest of the app asks here with `ruleFor` and does not compare the version itself. Not on this page: which entries and books belong to a version (rules-version.js, core-books.js), a feature with other numbers in each version (the rows with `ruleset` in curated.js), and what comes from the tables of the data: the experience points for each level, the budgets of fights and the treasure.

Exports: `RULES`, `ruleFor`, `exhaustionLoss`

### rule-text.js

The rule behind a Decision: the feature or the feat that asks for it. The builder shows its text beside the Decision.

Exports: `ruleOf`

### ruled-item.js

An own item with the fields that an item of the data has, so that the rest of the engine sees no difference.

Exports: `ruledItem`

### rules-version.js

To which rules version the entries and the books of the data belong. Every list of options asks here. 5etools marks some entries with `edition`. Homebrew and many official entries have no mark, so for some kinds the version of the book and the newer prints count too.

Exports: `RULESETS`, `markedVersion`, `bookVersion`, `isBookOf`, `isNewerBook`, `fitsRuleset`, `reprintPasses`, `entryFits`, `spellFitsRuleset`, `isSoldIn`, `saleContext`, `itemVersions`, `spellVersions`

### score-texts.js

The increases of ability scores that stand only in a text, and their maximum.

Exports: `chosenIncrease`, `scoreIncreases`, `maximumOverFixed`, `abilityMaximum`

### scrolls.js

Spell scrolls. An inventory entry of a scroll holds one spell (`entry.spell`). This module says whether a character can read it, what the text of the scroll states (DCs and attack bonus), what the copy into a spellbook costs, and how reading or copying changes the character. All functions return new values and never change what they get. The data and the character are untrusted.

Exports: `scrollLevel`, `scrollNumbers`, `COPY_PER_LEVEL`, `copyCost`, `scrollInfo`, `canHold`, `scrollSpells`, `setScrollSpell`, `readScroll`, `copyScroll`

### sentence-values.js

The values of one sentence: resistances, immunities, senses, speeds, hit points and the armor class. What the sentence depends on is the question of its caller, fixed-values.js or text-states.js. A sentence with another form gives nothing.

Exports: `damageTypes`, `readValue`, `noValues`, `sentenceValues`

### shop.js

Buying equipment. All sums are in copper pieces, which is also how the 5etools data gives item values. Pure functions: they return changed copies and never change what they get.

Exports: `COIN_VALUES`, `walletCp`, `receive`, `pay`, `priceOf`, `forSale`, `formatCp`, `buy`, `giveBack`

### skills.js

The skills of a character: the standard ones of 5e, and those that a homebrew file adds. A character knows a skill by its name in lower case. The skills of a homebrew file are on the sheet when the character comes from this file, or when something gives a proficiency in one of them.

Exports: `addedSkills`, `skillOf`, `variantsIn`, `skillsOf`

### sources.js

The sources (books) that a party or a server allows.

Exports: `POLICY_KINDS`, `SOURCE_ID_RE`, `makeSourceFilter`, `sourcesOfEdition`, `addSources`

### species.js

Species with a fixed set of variants ("Tiefling; Abyssal Legacy", "Dragonborn (Black)"), and species that several books print. The data describes a variant twice: as an own version of the species, and as single options of the species, such as a list of resistances. The player must decide only once.

Exports: `settleVariant`, `speciesVariants`, `withoutVariantOptions`, `variantOfOptions`, `isOlderPrint`, `traitOptions`, `speciesTraits`

### spell-amounts.js

The amounts of a spell without dice: "You gain 5 temporary hit points", "restoring 70 hit points", "takes 20 radiant damage", and "temporary hit points equal to your spellcasting ability modifier". casting.js reads the dice.

Exports: `spellAmounts`

### spell-attacks.js

The spell attacks that a feature gives without a spell: "As a bonus action, you can make a ranged spell attack against a creature within 60 feet of you. On a hit, it takes 1d8 radiant damage." The text must have the die, the type and the range. Without one of them, it gives nothing.

Exports: `SPELL_ATTACK`, `readSpellAttack`, `upgradedDie`

### spell-effects.js

The ready-made effects: well-known spells such as Bless that change the rolls and the numbers of a character. The list with the numbers is SPELL_EFFECTS of curated.js. What is on a character is play state: `state.spellEffects` has the key of the spell and {own?, choice?, weapon?}. `weapon` is the id of the attack row that a spell such as Magic Weapon is on. `own` marks a spell that this character concentrates on. The effect counts only as long as this concentration lasts, also when it is on another version of the spell: the names count. An effect without the mark comes from another character, or needs no concentration.

Exports: `spellEffect`, `cleanSpellEffects`, `usualValues`, `activeSpellEffects`, `offeredSpellEffects`, `weaponsForSpell`, `helpfulOptions`, `isHarmful`, `forgetTimer`, `endSpellEffect`, `putSpellEffect`, `endOwnEffects`, `endEffectsAtRest`

### spell-growth.js

How the dice of a spell grow, when only the text says it: "The damage increases by 1d6 for each spell slot level above 1." Most spells of the books have a tag for it ({@scaledamage 8d6|3-9|1d6}), and casting.js reads the tag first. Partner content and homebrew often have only the words. Words that do not say which dice grow give nothing: the dialog then shows the text, and no number is better than a wrong one.

Exports: `growthInText`, `cantripGrowth`

### spell-hit-dice.js

The Hit Dice that a spell rolls: "Roll one of your unexpended Hit Point Dice, and regain a number of Hit Points equal to the roll". The text has no dice for them, because each character has other ones. casting.js reads the dice that the text names.

Exports: `hitDiceRolls`

### spell-holders.js

Items that hold one spell of the choice of the DM or the player, besides the spell scrolls: an Enspelled Staff, a Spellwrought Tattoo, a spell gem. The entry of the inventory has the spell (`entry.spell`), as the one of a scroll. While the item is in use, the character casts it from the item like its other spells.

Exports: `spellHolder`, `heldSpell`, `holderInfo`

### spell-list-picks.js

The spells that a text lets the player learn from the list of another class: "You learn one cantrip of your choice from the Artificer, Cleric, or Wizard spell list", "choose a level 1 spell from the Warlock spell list. You always have it prepared."

Exports: `spellListPicks`, `traitSpellBlock`

### spell-list.js

The rules of the Spells tab: casting times, the usage of a granted spell, the spells of items, the level groups of the boxes, and the spells that a character could prepare after a long rest. The results hold ids and numbers. The client turns them into text. The data is untrusted, so every field is checked.

Exports: `castingTimes`, `SPELL_CHIPS`, `passesChips`, `grantUsage`, `parseAttachedSpells`, `itemSpellNumbers`, `spellBoxes`, `allowsSlots`, `ritualRule`, `prepareRule`, `preparableSpells`, `sheetSpells`, `spellBlockLabel`

### spell-points.js

The variant "spell points": one pool of points takes the place of the slots of the Spellcasting feature. Pact Magic keeps its slots. The pool and the costs come from the spell slots, so each caster and each edition has its own.

Exports: `HIGH_LEVEL`, `pointCost`, `pointPool`, `spentPoints`, `canMakeSlot`, `setPoints`, `makeSlot`, `canReturnSlot`, `returnSlot`

### spell-sentences.js

The sentences about a creature under a spell that the texts of features do not have: "you add 1d4 to your attack rolls", "your speed is halved", "your weapon attacks deal an extra 1d6 fire damage". spell-values.js puts the texts into these words first. The result has the form of the values in text-states.js. A sentence with another form gives nothing.

Exports: `spellSentence`

### spell-uses.js

How often a species or a feat casts its spells without a spell slot, when the data has another number than the text. The data can list a spell without a limit, although the text says "once you cast it, you can't do so again until you finish a long rest". This module reads a small set of fixed sentences, like text-uses.js. Another sentence gives nothing.

Exports: `spellUses`, `correctUses`

### spell-values.js

What a spell gives to the creature that it affects, when only its text says it: "The target gains a Fly Speed of 60 feet." The table SPELL_EFFECTS of curated.js counts first. This module makes the other spells of the books, of partner content and of homebrew ready for the same readers as the states of a feature.

Exports: `spellValues`

### srd-names.js

The free rules (SRD) give some spells and items another name than the books: "Acid Arrow" has the name of its maker there. 5etools writes the name of the free rules in the fields `srd` (2014) and `srd52` (2024). The demo of the hosted edition has only the free rules, so a character from there gets the names of the books when it comes into this data.

Exports: `withBookNames`

### stacks.js

Stacks of the inventory: split one entry into two, and combine equal entries in the same place. Nothing combines by itself, because a player can keep equal things apart for a reason. All functions return a new character. They never change what they get.

Exports: `splitEntry`, `equalStacks`, `combineEntries`

### state-cost.js

What a state costs when the player switches it on, such as one of the rages. The text of the feature says it: a limit of its own, or points and uses of something else. What a player paid is play state: `state.paid` has {id of the state: {id of the counter: count}}, so that the player can take it back while the state is on.

Exports: `stateCost`, `canPay`, `pickState`, `paidFor`, `takeBack`

### state-picks.js

What the player picks for a state, such as one damage type of a list.

Exports: `tableOptions`, `pickedValues`, `typesToChoose`, `givesChosenType`

### state-sentence.js

What a sentence gives in a state: values, changed rolls, or a pick of the player.

Exports: `withAmount`, `inOneSentence`, `valuesOf`, `merge`, `readSentence`

### state-values.js

What a state changes, in a form that the sheet can show: "armor class +3". The rules of a state can depend on the character, so this module puts its numbers in.

Exports: `notesWithNumbers`, `stateRows`

### state-words.js

The words around a value that counts only in a state: the time that they name, how a feature speaks of the state, and whom it speaks about. text-states.js finds the states, and state-sentence.js reads the values.

Exports: `COUNT`, `SAME_TIME`, `withoutLimits`, `timeOf`, `GRANTING`, `OWN_STATE`, `DEPENDS`, `usualWords`, `plain`, `isAboutOthers`, `withYou`, `withoutState`, `NEXT_PART`

### text-concentration.js

A bonus to the saving throw that keeps the concentration on a spell. It counts only for this roll, so the sheet names it in the notes for rolls.

Exports: `concentrationBonus`

### text-critical-range.js

What a text says about the number on the d20 that makes a critical hit, as rules in the form of FLAT_EFFECTS: "Your weapon attacks score a critical hit on a roll of 19 or 20", "the number needed for a critical hit is reduced by 1". A sentence with another form gives nothing, because it can have a condition that only the player knows.

Exports: `criticalRangeOf`

### text-criticals.js

What a text says about critical hits and death saves, as rules for `effectOf` in text-effects.js: "you can roll one additional weapon damage die when determining the extra damage for a critical hit with a melee attack", "when you roll 18-20 on a Death Saving Throw, you gain the benefit of rolling a 20 on it". A sentence with another form gives nothing, because it can have a condition that only the player knows.

Exports: `CRITICAL_FORMS`, `criticalRuleOf`, `criticalRules`

### text-effects.js

Bonuses that a text always gives, as rules in the form of FLAT_EFFECTS: initiative, saving throws and armor class. The ones for jumps, falls and the like are in text-movement.js. Features, feats, traits and options use the same sentences, so all their readers ask this module. A sentence with another form gives nothing: a missing bonus is better than a wrong one.

Exports: `AMOUNT`, `amountOf`, `effectOf`

### text-gear.js

What a text says about gear, as rules in the form of FLAT_EFFECTS: "While you wear medium armor, it doesn't impose disadvantage on your Stealth checks", "you can attune to up to four magic items at once". The data has no fields for it.

Exports: `gearRules`

### text-grants.js

What a feature gives only in its text. 5etools has fields for proficiencies, resistances and senses, but homebrew often leaves them empty and writes "You have proficiency in the Stealth skill", and this module reads a small set of fixed sentences in feats, optional features and traits. A sentence with another form gives nothing: a missing bonus is better than a wrong one. fixed-values.js does the same for the features of classes and subclasses.

Exports: `entriesByPick`, `textGrants`

### text-movement.js

What a text always changes for jumps, falls, the load, cover and the checks with tools, as rules for `effectOf` in text-effects.js. The 2014 and the 2024 rules have the same words for them. A sentence with another form gives nothing.

Exports: `MOVEMENT_FORMS`

### text-numbers.js

The numbers in the text of a feature that depend on the character: "DC 8 plus your Wisdom modifier and Proficiency Bonus", "Hit Points equal to 1d10 plus your Fighter level", "your spell save DC". The words stay, and the number comes behind them as the tag {@sheetNumber}. A formula that has a part without a known value gets no number.

Exports: `textOwner`, `dcIn`, `amountIn`, `ownDc`, `withNumbers`, `aboutFeature`, `numbersOf`

### text-proficiencies.js

The proficiencies that a feature of a class or a subclass gives only in its text, such as "You gain proficiency in Wisdom saving throws." The result has the grants of 5etools, so the same code adds them as the ones of a field. A text that this module does not know completely gives nothing: a missing proficiency is better than a wrong one.

Exports: `textProficiencies`

### text-rolls.js

What a text says about rolls: "You have Advantage on Strength checks and Strength saving throws", "you can treat a d20 roll of 9 or lower as a 10", "you can reroll the die". Features, states and items use the same sentences. A text that names a condition for the roll ("against being frightened") gives the condition too, and then the player decides. A sentence with another form gives nothing.

Exports: `rollTargets`, `advantageOf`, `rollsOf`

### text-spells.js

The spells that a feature gives only in its text: "You can cast the haste spell without expending a spell slot." The data has most of them in the field `additionalSpells`. This module reads the others, and the picks of a feature such as "Choose two level 3 spells in your spellbook". It knows a small set of forms, and another sentence gives nothing.

Exports: `spellsInText`, `itemSpellsInText`, `spellTableInText`, `preparesSpellsOfMark`, `spellAbilityInText`, `taggedSpellPick`, `spellPicksInText`

### text-states.js

What a feature gives only for a time, or while something lasts: "While raging, you have resistance to bludgeoning damage." The sheet cannot know when that is, so the player switches such a state on and off. This module reads the states from the text, with the same sentences that sentence-values.js knows for lasting values. It also finds what the player picks for it, for example one damage type. A sentence with another form gives nothing.

Exports: `BOLD_NAME`, `readStates`, `readLasting`

### text-uses.js

How often a character can use a feature, when only the text of the feature says it. The sentences are in the folder `uses`: wording.js brings them into the words of the books, and read-part.js puts their rules together. A feature gets nothing when another sentence of its text also limits the uses: no counter is better than a wrong one. A use can also cost something, such as a Focus Point. The limit counts all the same.

Exports: `withoutUses`, `textUses`

### timers.js

What is on a character only for some turns ends by itself: `state.timers` has {key: {at, left}} for it. `at` is the edge of the own turn ("start" or "end") at which one turn is gone, and `left` how many are left. The key is the kind and the id of the thing: "state:state-rage", "spell:bless|phb", "effect:&lt;id>", "condition:poisoned|phb" or "concentration". `state.turns` is {started, ended}, the last own turns of the fight that counted, so that two open sheets of one character count each turn once. `state.ended` has what ended by itself: [{key, value}]. The player can bring it back until the next own turn. The functions here change the play state that they get.

Exports: `MAX_TIMERS`, `readTimerKey`, `timerKeys`, `DURATIONS`, `setTimer`, `timeLeft`, `keepTimers`, `nextTurn`, `followTurns`, `bringBack`, `forgetEnded`, `endAtRest`

### tools.js

Tools: the ability of a check with one, and the ones that the text of a feature names.

Exports: `isTool`, `toolAbility`, `toolsForExpertise`

### turn-attacks.js

The attack that a feature gives with a bonus action or a reaction, such as a riposte. The data has no field for it, so the module reads sentences of a fixed form and takes the values from the rows of the attacks. A text that is not clear gives no values: a missing value is better than a wrong one.

Exports: `turnAttacks`, `attackFacts`, `rowAttack`

### value-clauses.js

The parts of a sentence with several values: "You gain resistance to cold damage, a flying speed of 30 feet, and you can breathe water". Each part becomes a sentence of its own with "you" or "your" at its start.

Exports: `clausesOf`, `bindsNothing`

### value-wording.js

The usual words for a sentence with a value. The books have few forms for it, and homebrew has many: "Your speed is increased by 10 ft." is "Your speed increases by 10 feet". The readers of values know only the forms of the books. A change here never drops a word that limits the value, such as "while" or "against".

Exports: `usualWords`

### weapon-abilities.js

The ability that the text of a weapon allows for its own attacks: "you can use your Charisma modifier instead of your Strength modifier for attack and damage rolls made with the weapon". A sentence with another form gives nothing.

Exports: `weaponAbilities`

### weapon-ability.js

Another ability for the attacks with weapons: "When you attack with a magic weapon, you can use your Intelligence modifier, instead of Strength or Dexterity, for the attack and damage rolls." Such a sentence counts for each weapon that it names, or for one weapon that the player picks ("you can touch one weapon"). The result is a boost in the form of attack-boosts.js: {on, words, ability}. A text in another form gives nothing.

Exports: `weaponAbility`, `pickedWeaponAbility`

### weapon-bonus.js

The bonus that a feature gives to one weapon of the character: "This magic weapon grants a +1 bonus to attack and damage rolls made with it", "Your bonded weapon gains a +1 bonus to its attack and damage rolls". The sheet does not know which weapon it is, so the player picks it (collect/states.js). A bonus for all weapons of a kind, or for one attack only, gives nothing here.

Exports: `pickedWeaponBonus`

### weapon-mastery.js

Weapon Mastery: the player picks kinds of weapons, and each weapon of these kinds has its mastery property.

Exports: `masteryNames`, `masteriesIn`, `pickMasteries`

### weapon-options.js

The natural weapons that the player picks for good from the text of a trait or a feat: "Choose one of the following options", and one of them is a pair of claws. Such texts have many forms, so only a trait with a weapon among its options asks. `traitOptions` in species.js reads the lists that name their level.

Exports: `optionsBehind`, `weaponOptions`

### weapon-proficiency.js

Which weapons a character is proficient with: by category, by name, or by a filter of the data.

Exports: `readWeaponFilter`, `fitsWeaponFilter`, `describeWeaponFilter`, `isProficientWeapon`

### word-values.js

The abilities that a text gives in words only: "You can see normally in darkness, both magical and nonmagical, to a distance of 120 feet", "You understand all spoken languages", "Magic can't put you to sleep", "double the number of hit points it restores". The sheet has no number for them, so it shows the words as a note, with the ones that say when they count. moment-values.js has the values of a defense, a sense or a speed.

Exports: `wordValuesIn`

## shared/engine/collect

### ability-scores.js

The ability scores: from the scores of character creation, the increases, the items, and what the player and the DM have set by hand.

Exports: `customParts`, `AbilityScores`, `checkBaseScores`

### action-sources.js

The features that the action list reads, and how it finds a feature that only the text of another one names.

Exports: `actionSources`

### armor-defenses.js

The defenses that a feature gives only in armor: "While wearing heavy armor, you have resistance to ...".

Exports: `addArmorDefenses`

### background.js

The background of a character, and the languages that every new character of the 2024 rules chooses.

Exports: `addBackground`, `addCreationLanguages`

### class-features.js

The features of classes and subclasses: what one of them gives, and the Decisions in its text.

Exports: `ClassFeatures`

### class-levels.js

The class levels of a character: hit points, proficiencies, the features of the class and of its subclass.

Exports: `ClassLevels`

### class-progress.js

The classes of a character with their levels and subclasses, as far as the engine has read the levels.

Exports: `ClassProgress`

### collectors.js

The collectors of one evaluation. Each one owns one part of what a character has, and it names in its constructor the others that it uses. The modules for species, classes and so on get the ones that they fill by name.

Exports: `createCollectors`

### conditions.js

What the conditions of a character do now. An immunity takes a condition's effect away, and a condition such as Petrified gives defenses of its own.

Exports: `readConditions`

### decision-list.js

The Decisions of a character: each Choice and each Pool, with the Answers that count. The Answers come from a document, so each one is checked against the options.

Exports: `DecisionList`

### favored-picks.js

The favored enemies, terrains and types of damage of a character: their Decisions, the languages that come with them, and the notes for the rolls. favored.js reads the texts.

Exports: `FavoredPicks`

### feat-queue.js

The feats that a character gets and that the engine still has to read. A Decision about a feat is in the queue too, also while it is open, so it keeps its place among the increases of the ability scores.

Exports: `FeatQueue`

### feats.js

The feats of a character: what each one of the queue gives.

Exports: `Feats`

### feature-list.js

The features of a character, in the order in which it gets them.

Exports: `FeatureList`

### form.js

A character in a Wild Shape form (GLOSSARY.md). The stat block takes the place of the body: its senses, speeds and defenses count, and the ones of the body do not. What the features give in a form comes on top. The items merge with the form, so they give nothing. In the 2014 rules the character keeps the traits of its species, and in 2024 it does not.

Exports: `formTempHp`, `enterForm`

### granted-spells.js

The spells that species, backgrounds, feats, options and classes give, besides the ones that a class learns.

Exports: `GrantedSpells`

### grants.js

What an entry of the data gives in its fields: proficiencies, Expertise, resistances, immunities and senses. Species, backgrounds, feats, optional features and features of classes have the same fields.

Exports: `Grants`

### increases.js

The increases of ability scores that species, backgrounds, feats and class levels give, in the order of the character.

Exports: `Increases`

### inventory.js

The items of a character with their entries of the data, and what the active ones give.

Exports: `readInventory`, `addItemValues`, `itemsAsFeatures`

### language-options.js

The languages that a character can choose. `rules` is what `rulesOf` gives.

Exports: `languageOptions`

### lasting-values.js

The resistances, immunities, senses and speeds that a character always has, and the effects that only a text gives.

Exports: `LastingValues`

### mode-picks.js

The Modes of a character: which of its features have one, and what the player has picked. modes.js reads the texts.

Exports: `ModePicks`

### named-features.js

The features in the form that the tables of curated.js and the counters read: by name, origin and class. The features are what `FeatureList` has, `modes` is the ModePicks of the character, and `classes` its ClassProgress.

Exports: `namedFeatures`, `featuresAtTable`, `idleParts`, `featureEffects`

### notes.js

The notes for the player: what the engine could not apply, and which rule a character does not meet.

Exports: `Notes`

### option-pools.js

The Pools of optional features that classes, feats, species and other options open, such as invocations or maneuvers.

Exports: `OptionPools`

### optional-features.js

Optional features: the Pools that offer them, what each one gives, and how often the character has it.

Exports: `OptionalFeatures`

### proficiencies.js

The proficiencies of a character, and where each skill, tool and language comes from.

Exports: `Proficiencies`

### proficiency-options.js

The options for the skills, tools, languages, weapons and saving throws that the player chooses. `rules` is what `rulesOf` gives.

Exports: `skillOption`, `skillOptions`, `grantChoice`, `mixedOptions`

### qualify.js

Whether the character meets the prerequisites of its feats and optional features, and which options of an open Decision it does not qualify for. This comes last, because a prerequisite can ask for a value of the sheet.

Exports: `Qualification`

### replacements.js

The same fixed skill or tool from the species, the background and the first class. In the 2014 rules, the player takes another one of the same kind instead (PHB 2014, chapter 4, "Proficiencies"). The 2024 rules have no such rule.

Exports: `addReplacements`

### rules.js

What stays the same while the engine collects: the character document, the rules data, and what of it the rules year, the sources and the variants of the party allow.

Exports: `rulesOf`, `isLostInForm`

### species-traits.js

The traits of a species that the player builds from a Pool of traits.

Exports: `addTraitPool`

### species.js

The species of a character: which entry of the data it is, and what it gives.

Exports: `addSpecies`

### spell-lists.js

Reads a block of `additionalSpells`, the field of the data for the spells that species, feats, classes and options give. A block names its spells by level, and spells with a limited use also by how often they can be cast.

Exports: `spellLists`, `followsSpellLevels`

### spell-search.js

Finds the spells that a text of the data means: a filter, a list of names, or one name. Only spells that the sources and the rules year allow count. `rules` is what `rulesOf` gives.

Exports: `spellFilter`, `spellsOfFilter`, `hasSpellOfFilter`, `spellsOfList`, `findSpell`

### states.js

The states of a character, such as a rage or a transformation (GLOSSARY.md): what the player can switch on, and what the states that are on give. The switch is play state and stands with the Modes: `state.modes` has "on" or the picked option. text-states.js reads the texts.

Exports: `giveValues`, `addStates`

### subclass-choice.js

The Decision for the subclass of a class.

Exports: `chooseSubclass`

### subclass-features.js

The features of the chosen subclass of one class. The text of a feature can name other features, and these can name more. A feature that the text binds to a state, or that belongs to a Mode, changes no Decision.

Exports: `SubclassFeatures`

### trait-choices.js

The options that the text of a trait or a feat gives for good. The player picks them once, and each one is a feature of its own with the values in its text.

Exports: `chooseNamedOptions`, `chooseTraitOptions`

## shared/engine/data-check

### abilities.js

The names of the abilities in the data.

Exports: `ABILITY_BY_NAME`

### fields.js

The form of each field, for every kind of entry that the engine reads. Add a new field of 5etools here.

Exports: `FORMS`, `isKnownField`

### forms.js

The basic forms of the data check. A form is a function (value, note, ctx) that returns the value for the engine, or undefined to leave it out. It returns the same value when nothing changes. `note(code, value)` writes down what is wrong, with the codes of data-check.js. `ctx` finds the entries that a value names (reference-index.js), or it is null.

Exports: `isObj`, `text`, `map`, `textOrMap`, `plain`, `number`, `anything`, `list`, `fields`, `count`, `progression`

### grant-forms.js

The forms of what an entry gives: proficiencies, ability increases and defenses.

Exports: `grant`, `abilityEntry`, `defense`

### reference-forms.js

The forms of the names of other entries: feats, features and items. Without `ctx`, no name is checked.

Exports: `featGrant`, `classFeatureRef`, `subclassFeatureRef`, `equipmentLine`

### reference-index.js

The names of the data, so that the data check finds what an entry refers to.

Exports: `referenceIndex`

### spell-forms.js

The forms of the spells that an entry gives: `additionalSpells`.

Exports: `spellBlock`

## shared/engine/sheet

### action-rows.js

The rows of the action list on the sheet, each with its counters and with the attack that it makes.

Exports: `actionRows`, `markAttacksInRows`

### amount-notes.js

The hit points and the damage that a feature gives at a moment, as notes of the sheet. moment-amounts.js reads them.

Exports: `addAmountNotes`

### armor-class.js

The armor class: worn armor, the features that replace it, natural armor, and what adds to each of them. The highest way counts, and the sheet shows the others too.

Exports: `armorClass`

### attacks.js

The attacks: one row for each weapon in hand, for each weapon that a feature creates and for each natural weapon, and the unarmed strike.

Exports: `attacksWithLimit`, `attackRows`

### checks.js

What a character adds to a d20 without an attack: saving throws, skills, passive values and initiative. Each value has the parts that it is made of, see parts.js.

Exports: `fromTexts`, `checkParts`, `savingThrows`, `deathSave`, `skillChecks`, `passiveValues`, `halfWithoutSkill`, `initiativeRoll`, `castingCheck`

### class-spells.js

The spells that a class can choose from. `listKey` names the list: the key of the class, or the key of a subclass with its own spellcasting, such as the Eldritch Knight.

Exports: `spellOptions`, `copiedSpells`, `wholeSpellList`

### cover.js

Cover against attacks: a bonus to the armor class and to Dexterity saving throws, in both rules versions. The player sets it as a part of the play state, and a feature can give it too. Two kinds of cover do not add up: the better one counts.

Exports: `COVER`, `coverOf`, `coverParts`

### feature-dice.js

The dice of the features on the sheet: the ones with a name of their own beside the class dice, and the extra damage of a hit. Both need the finished sheet, because an amount can be "your Charisma modifier".

Exports: `addFeatureDice`

### form.js

The values of the sheet while the character is in a Wild Shape form. The other modules of this folder compute them from facts with the body of the form.

Exports: `factsInForm`, `abilityPart`, `orPrinted`, `formArmor`, `formFields`

### given.js

What a rule with a function gets for its number: "a bonus equal to your Charisma modifier", "+2 when you reach ranger level 11".

Exports: `givenFor`

### held-scrolls.js

What the sheet shows for the spell scrolls in the inventory, and for the other items that hold a spell of choice.

Exports: `heldScrolls`

### inventory.js

The inventory of the sheet: a row for each entry, the bags, the weight and the attunement.

Exports: `inventoryWeight`, `attunement`, `inventoryRows`

### load.js

What a character carries and can carry. The rules of 2014 and 2024 have the same numbers. Only 2014 has the variant "encumbrance": a load takes speed, and a heavy load gives disadvantage too.

Exports: `carriedLoad`, `encumbrance`, `withEncumbrance`

### moment-notes.js

The bonuses that a feature gives for a moment, as notes of the sheet. moment-bonuses.js reads them from the texts. A value that the sheet has from the same feature already, as a number or as a switch, gets no note.

Exports: `groupOf`, `plainName`, `isInClassTable`, `addMomentNotes`

### movement.js

Jumps and falls. The rules of 2014 and 2024 have the same numbers: a long jump of the Strength score in feet, a high jump of 3 feet plus the Strength modifier, the half without a running start, and 1d6 damage for each 10 feet of a fall.

Exports: `jumps`, `fallRules`, `fallDice`, `fall`, `fallDamage`

### save-notes.js

The saving throws that a feature makes others roll, as notes of the sheet. moment-saves.js reads them.

Exports: `addSaveNotes`

### sheet.js

The sheet: the values of a character, from what `evaluate.js` has collected from species, class levels, feats and items. Each module of this folder computes one part from the facts.

Exports: `buildSheet`

### speed.js

The speeds of a character: from the species, features, items and exhaustion.

Exports: `speeds`

### spellcasting.js

The spells of a character: for each class its limits, its numbers and its Pools, then the slots, and the spells that come from other places.

Exports: `characterSpells`

### tools.js

The checks with tools: for each tool that the character is proficient with or carries, the value with each ability. The rules leave the ability to the DM (2014) or name the usual one (2024), so the player can change it.

Exports: `toolChecks`

### word-notes.js

The abilities that the texts give in words, and what they add to the dice of a roll, as notes of the sheet. word-values.js and roll-extras.js read them.

Exports: `addWordNotes`

## shared/engine/uses

### amounts.js

The number of uses in a sentence: the expressions for it, and the functions that read what they find.

Exports: `BONUS`, `AMOUNT`, `COUNT`, `SEVERAL`, `TIMES`, `countOf`, `amountOf`, `numberIn`

### casting.js

Sentences that let the character cast a spell some times without a spell slot. Their counter has `isCast`, because the free use of a granted spell can have a counter already.

Exports: `CASTING`, `isCasting`

### item-charges.js

The charges of an item in two sentences: "The shield has 4 charges. … The shield regains 1d4 expended charges daily at dawn." A feature makes such an item, for example an infusion, and then the feature has the counter. Some items have them only in the text.

Exports: `itemCharges`

### no-limit.js

Sentences that have the words of a limit and do not limit the feature, and the signs of a limit that no rule reads.

Exports: `isExtra`, `isNoLimit`, `withoutLooks`, `isAnotherNumber`, `isUnreadLimit`

### other-features.js

What a feature says about the uses of other features of the character: more of them, or back sooner.

Exports: `aboutOthers`, `changesOthers`

### phrases.js

The parts of a sentence that several rules for the uses of a feature share: a rest, the feature itself, and the end of the limit. All are texts for an expression, in the usual words of wording.js. A group is there only for a rest.

Exports: `REST`, `PER_REST`, `AT_REST`, `AT_LEVEL`, `THIS`, `ONE_SPELL`, `THIS_WAY`, `USE_IT`, `USE_AGAIN`, `AGAIN`, `PAY`, `ALL_EXPENDED`, `ALL_BACK`, `DO`, `ANYTHING`, `CAN`, `complete`, `firstMatch`, `rechargeOf`

### pools.js

Features with a pool of dice or points, and features that make a number of things. Both need their number and their rest.

Exports: `POOL_RULES`, `poolGrows`, `STOCK`

### read-part.js

The limit of one part of a feature, from its sentences. A limit in a form that no rule reads makes the uses unclear: no counter is better than a wrong one.

Exports: `readPart`

### rules.js

The sentences that limit the uses of a feature, each one complete and in the usual words of wording.js. A rule reads {times, rest}: a text of TIMES and a text of REST. The number and the rest can also stand in two sentences.

Exports: `RULES`

### table-pools.js

Pools whose number stands in a table: "The Moss Dice table shows the number of these dice. You regain all expended Moss Dice when you finish a long rest." The table can also stand in another feature of the same class or subclass.

Exports: `poolOf`, `tablePool`

### wording.js

The usual words for a sentence that limits the uses of a feature. The books have few forms for it, and homebrew has many: "You may use this ability twice between rests" is "you can use this ability twice per long or short rest". The rules in this folder know only the forms of the books. A change here never drops a word that says for whom or when the limit counts, such as "that creature" or "of 6th level or higher".

Exports: `THING`, `usualUses`

## shared/foundry

### actor-file.js

Reads the JSON of a Foundry actor. The file is untrusted: every field is read by name, checked for its type and cut to a limit.

Exports: `isObj`, `own`, `at`, `text`, `nameKey`, `int`, `htmlToText`, `readItems`

### attack-items.js

The attacks of the sheet that belong to no item of the inventory: natural weapons, the unarmed strike and what a feature creates. Foundry has weapons for them. A feature that attacks in its own way, such as a bite with a bonus action, gets the attack itself.

Exports: `addAttacks`

### export.js

Foundry VTT export: builds an actor document for the "dnd5e" game system from a character document. Pure functions. No server or client code. Game text comes only from the data index at run time. The mapping and its limits are in docs/FOUNDRY.md. The importer is in import.js.

Exports: `exportFoundryActor`, `foundryFileName`

### format.js

What the export and the import have to agree about: the flags of this app, the limits, and the keys of the dnd5e system.

Exports: `FOUNDRY_TARGET`, `FOUNDRY_FLAG`, `FOUNDRY_FORMAT`, `FOUNDRY_LIMITS`, `SKILL_KEYS`, `LANGUAGE_KEYS`, `isFoundryActor`

### import-answers.js

The Decisions of an imported character. Answers reach the document only through decisions.js (`answer`).

Exports: `applyAnswers`, `readFacts`, `fillFromFacts`

### import-inventory.js

The inventory of an imported character: the items of the data that the actor names, and own items for all others.

Exports: `readInventory`

### import-state.js

The play state of an imported character: hit points, slots, uses and charges.

Exports: `readState`

### import.js

Foundry VTT import: builds a character document from the JSON of a dnd5e actor. The file is untrusted: actor-file.js reads each field. See docs/FOUNDRY.md.

Exports: `FoundryImportError`, `parseFoundryText`, `importFoundryActor`

### inventory-items.js

The inventory of a character as items of an export. A bag becomes a container, and its contents point to it.

Exports: `WEAPON_PROPERTIES`, `addInventory`

### item-documents.js

The item documents of an export: their ids, their texts and the fields that each type has. The files that make the items (origin-items.js, spell-items.js, inventory-items.js) add them here.

Exports: `slug`, `entity`, `ItemDocuments`

### origin-items.js

The items of an export for what a character is: the species, the background, the classes and the features.

Exports: `addSpecies`, `addBackground`, `addClasses`, `addFeatures`

### pictures.js

The picture of an item in the Foundry export. Every path is a file that Foundry VTT ships itself (`icons/`), so the export has no picture of its own. The rules use what the data says (damage type, school, kind of weapon), not the names of entries. A list with names would be game content.

Exports: `PICTURES`, `spellPicture`, `featurePicture`, `classPicture`, `itemPicture`, `attackPicture`, `allPictures`

### spell-items.js

The spells of a character as items of an export.

Exports: `addSpells`

### text.js

The text of the Foundry export: 5etools entries as the HTML of an item in Foundry VTT. Every text goes through escapeHtml. Only the tags of this file are in the HTML.

Exports: `escapeHtml`, `textToHtml`, `richText`, `entriesToHtml`

### uses.js

The counters of a sheet and the field `system.uses` of Foundry items, in both directions. Export and import use the same rule for the item of a counter, so the file needs no own field for it. See docs/FOUNDRY.md.

Exports: `usesField`, `entryCharges`, `chargesField`, `placeCounters`

## shared/npc

### npc-attack.js

The attacks of an NPC as fields, and the sentence of the stat block that they make. The 2014 and the 2024 rules write the sentence in different forms, so the fields have no form. `readAttack` takes only a sentence that `writeAttack` can write again with the same words. All other attacks stay free text, and no number changes.

Exports: `ATTACK_KINDS`, `ATTACK_SCORES`, `MAX_DAMAGE`, `RANGE_RE`, `tidyDice`, `unroundedAverage`, `average`, `writeAttack`, `readAttack`

### npc-names.js

The two names of an NPC: the real one, and the one for the players (`playersName`). Before the DM shows the real name, no text and no picture for a player may have it. Pure functions, for the server, the table and the pages of the DM.

Exports: `baseName`, `maskName`, `tellsName`, `shownTo`

### npc-numbers.js

The numbers in the free texts of an NPC. The app changes only fields and save DCs, so a dialog that changes the values of an NPC lists the other numbers for the DM. Pure functions.

Exports: `mapTexts`, `mapSaveDcs`, `saveDcs`, `freeText`, `textsWithNumbers`

### npc-rating.js

A target challenge rating for an NPC: the new values follow the averages of the monsters in the data of the operator (server/data/monster-averages.js). Pure functions, and no numbers of their own. `ratingChanges` gives the old and the new values, and `applyRating` takes the ones that the DM has chosen.

Exports: `MIN_MONSTERS`, `averageAt`, `scaleDice`, `isBlank`, `ratingChanges`, `applyRating`

### npc-text.js

The texts of an NPC in the form. The stat block keeps the entries of 5etools, with their tags. The form shows them as plain lines: a tag is its text in square brackets, "- " starts an item of a list, and "| a | b |" is a row of a table. `links` keeps the tag behind each text in brackets, so a word that the DM leaves alone keeps its link or its roll.

Exports: `entriesToText`, `textToEntries`, `spellTag`, `insertSpell`

### npc-values.js

The values of an NPC that the app computes: the proficiency bonus from the challenge rating or from the level of a sidekick, and the saves, the skills, the initiative, passive Perception and the hit points from the scores. Pure functions. Each value has a key: "pb", "initiative", "passive", "hpDice" (the hit dice), "hp" (the hit points), "save.dex", "skill.stealth".

Exports: `MAX_HIT_DICE`, `signed`, `hitDiceCount`, `hitDie`, `hitDice`, `averageHp`, `valueKeys`, `canCompute`, `computedValue`, `valueOf`, `readValues`, `withComputed`

### npc.js

The NPCs of a DM: figures with a full stat block that belong to the DM and to no party. Pure functions. The fields have the names of the 5etools format, so `npcMonster` gives an entry like one of the bestiary, and the same function that builds the stat block of a monster builds the one of an NPC. The server checks every request and every backup with `parseNpc`. An NPC also has fields of the app: `ruleset`, `playersName`, `token`, the path of a picture of the data, the private `note`, `from`, the monster that it is a copy of, `pb`, `prof` and `own` for the values that the app computes (npc-values.js), and `sidekick` (sidekick-data.js).

Exports: `NPC_LIMITS`, `NPC_LISTS`, `ATTACK_LISTS`, `DEFENSES`, `checkHitDice`, `entriesOf`, `parseNpc`, `wordList`, `armorList`, `typeOf`, `statRuleset`, `npcEntry`, `npcFromStat`, `emptyNpc`, `npcMonster`, `npcStat`, `commaParts`, `defenseList`

### sidekick-data.js

The part of a sidekick that its NPC stores, and what follows from it. Pure functions without the game data, so a sidekick keeps its values when the source of its class is gone. An NPC stores its values as they are now, and beside them sidekick: {class: {key, name}, levels: [level, ...], parties: [{id}]} The number of levels is the level. A level has only what it has changed, so the last one can be taken back: {hp, scores: {str: 2}, saves: ["dex"], skills: ["stealth"], expertise: ["stealth"], attack: 2, ac: 1, features: [{name, entries}], cast: {cantrips: 2, spells: 3, slots: [3]}, role: {name, ability, classes: ["wizard"], title}} `hp` is the roll of the hit die, and null is the average. `attack` and `ac` are the bonus to all attack rolls and to the armor class. `cast` has all numbers of the level. `role` says which score the sidekick casts with and whose spells it can choose: class names, or none for all spells. Its `title` is the name of the feature. The chosen spells are not a part of a level: `spells` of the sidekick is [{name, source, level}]. `parties` are the parties where the sidekick travels. sidekick.js adds a level and takes one back.

Exports: `MAX_SIDEKICK_LEVEL`, `SIDEKICK_LIMITS`, `levelHp`, `sidekickFeatures`, `attackBonus`, `sidekickCasting`, `missingSpells`, `spellcastingOf`

### sidekick-share.js

A sidekick in a party: whom the DM shares it with, and its hit points. The players change the hit points, so both belong to the party and not to the NPC. Else a change of a player would give the form of the DM an old version. A party stores sidekicks: [{npcId, sharedWith, hp, tempHp, version}] `sharedWith` is null for nobody, "all" for each player, or the id of one user. `hp` is null while nothing is missing, so a full sidekick stays full when a level raises the maximum. `tempHp` is only there while the sidekick has temporary hit points. Pure functions, for the server, the table and the pages.

Exports: `EVERYBODY`, `sidekickHp`, `playerStat`, `dmCard`, `sidekickFields`, `shownSidekick`, `playerCard`, `withoutPlayers`

### sidekick.js

A sidekick: an NPC with a sidekick class and a level. Pure functions. `levelPlan` reads from the data what a level gives and what the DM chooses. The data has no fields for it, so this reads whole sentences, as engine/text-grants.js does. A sentence with another form changes nothing, and its text is in the stat block all the same.

Exports: `sidekickClasses`, `sidekickClass`, `isTooStrong`, `averageLevel`, `levelBehind`, `levelPlan`, `takeSteps`, `takeBack`, `changedValues`, `spellEntry`, `canChoose`, `recommendedSpells`

## shared/pdf

### page-flow.js

Text columns on the pages of a PDF: headings and paragraphs from top to bottom, and a new page when a column is full.

Exports: `INK`, `MUTED`, `ACCENT`, `RULE`, `Pages`

### pdf-file.js

Opens a PDF file: finds its objects through the cross-reference sections and unpacks its streams.

Exports: `openPdf`

### pdf-form.js

Reads and fills the form fields of an existing PDF, for example a character sheet template of the player. No dependencies, no DOM and no Node built-ins: it needs only `DecompressionStream`.

Exports: `readPdfForm`, `fillPdfForm`, `FORM_LIMITS`

### pdf-syntax.js

The syntax of PDF: reads the values in the source of a file, and writes values back. The source is a text with one character for each byte. A dictionary is a `Map`, an array is an array, and null, numbers and booleans are themselves.

Exports: `FORM_LIMITS`, `PdfName`, `PdfString`, `PdfRef`, `fail`, `toLatin1`, `fromLatin1`, `skipSpace`, `readWord`, `parseValue`, `serialize`, `decodeText`, `encodeText`

### pdf-update.js

Changes an open PDF without a new version of the whole file. The update stands after the old bytes: the changed and the new objects, and a cross-reference section of the same kind as the last one of the file.

Exports: `PdfUpdate`

### pdf.js

A small PDF writer without dependencies. Pure functions: no DOM, no Node built-ins.

Exports: `PAPER`, `LIMITS`, `byteOf`, `cutText`, `winAnsi`, `measure`, `wrap`, `pdfString`, `createPdf`

### sheet-fields.js

The fields of the official D&D character sheet (2024, English, two pages): their names, and where a few of them sit. The fields have generic names ("Text14", "Check Box3"), so the table below maps them. Two editions of the file exist. They differ in the names of the spell table and in the place of the first field.

Exports: `FIELDS`, `EDITIONS`, `templateFields`, `editionOf`, `isOfficialSheet`, `sheetProblems`

### sheet-pdf.js

Lays out a character sheet as a PDF. Pure function: it takes the character, the `evaluate()` result, the data index and a translate function, and returns the bytes of the file. It runs in the browser and in tests.

Exports: `SHEET_LIMITS`, `WEAPON_TEXT`, `pointsText`, `buildSheetPdf`, `pdfFileName`

### sheet-template.js

Fills the official D&D character sheet (2024, English, two pages) with a character. The app does not ship that sheet: the player chooses their own copy. sheet-fields.js knows the fields of the sheet.

Exports: `OFFICIAL_SHEET_URL`, `officialSheetValues`, `fillOfficialSheet`

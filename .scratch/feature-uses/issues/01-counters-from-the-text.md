# Class features with limited uses have no counter (M)

**Status:** done

**Category:** enhancement

**Blocked by:** `.scratch/counters/issues/01-build-the-list.md`

**Value:** The player marks each use of a feature on the sheet, and a rest gives the uses back. This also works for homebrew.

**Problem:** The sheet has a counter only for the columns of the class tables and for the features in
`FEATURE_RESOURCES` (`shared/engine/curated.js`). Other features tell the number of uses and the rest only in their
text. The player must add a custom resource by hand.

**Build:** Read the counter from the text of the feature, with a small set of fixed sentences. Follow
`shared/engine/text-grants.js`: a sentence with another form gives nothing, because no counter is better than a wrong one.

- The number: once, a number word, the proficiency bonus, or an ability modifier with a minimum of one.
- The recovery: a short rest, a long rest, or one use at a short rest and all at a long rest.
- A rule in `curated.js` or a class table column wins over the text.

**Accept when:**

- Synthetic features with each sentence form get the correct number and the correct rest.
- A feature that spends the resource of another feature gets no counter of its own.
- A feature whose text names two different numbers or rests gets no counter.
- Features with a rule in `curated.js` keep their counter id, so that spent uses stay.
- A test in `test/realdata` compares the counters with the `uses` values in the `foundry-*.json` files and
  `class/foundry.json` of the 5etools copy. The ticket lists the differences that remain.
- The counters work in all three editions.

**Start:** `computeResources` in `shared/engine/evaluate.js`, `FEATURE_RESOURCES` in `shared/engine/curated.js`,
and `shared/engine/text-grants.js`.

**Data:** Measured on 2026-12-25 with 5etools 2.42.0 and a copy of the public homebrew list. A simple search pattern
only checked that a feature has such a sentence. Nobody checked the numbers that it would give.

| Content | Result |
|---|---|
| Official class features that have a use count in the Foundry files and no counter on the sheet | About 30 |
| Of 27 of these features, how many the pattern finds | 24 |
| Official class features that the pattern finds in total, with false hits | 286 of 2042 |
| Homebrew class features that the pattern finds in total, with false hits | About 4600 of 42000 |

**Rules:** Take no code from another project. Do not copy game content into the repository.

## Comments

2026-12-25:

- The owner decided to move the counters into `shared/engine/counters.js` first. See `.scratch/counters/spec.md`.

2026-12-25:

- Done for class and subclass features. `shared/engine/text-uses.js` reads the text, and `buildCounters` uses it.
- With 5etools 2.42.0, 227 of 2254 class and subclass features give uses from the text. An agent read each of them.
  Some have a rule in `curated.js`, and this rule wins.
- `test/realdata/feature-uses.test.js` compares with `class/foundry.json`: 33 counters agree, and no counter differs.
  9 more have the same rest, but a formula that the test does not read.
- 21 entries with uses in that file have no counter on the sheet:
  - 13 have no number or a formula from a table. Most are pools of dice or points, or they spend another counter:
    "Harness Divine Power", "Infuse Item", "Death Coil", "Rage" (its counter has the name "Rages"),
    "Balm of the Summer Court", "Arcane Ward" (2014 and 2024), "Soul Fragments", "Warrior of the Gods",
    "Protective Field", "Psionic Strike", "Psi-Bolstered Knack" and "Healing Light".
  - "Psychic Whispers" spends the dice of another feature.
  - "Telekinetic Movement" (2024) is behind two references. The engine does not read the second one.
  - "Sneak Attack" and "Overchannel" have no limit for each rest.
  - "Paladin's Smite" and "Refined Reanimation" are free spells in a form that the module does not read.
  - "Pet Specialization" has three limits, and "Dispersion" spends hit dice.
- Species, feats, backgrounds and optional features have no counter from the text. A check found 217 hits. Some of them
  are free spells that have a counter already, or a limit under the wrong heading.
- The time of `evaluate` at level 20 went from 6.0 ms to 6.3 ms (median).

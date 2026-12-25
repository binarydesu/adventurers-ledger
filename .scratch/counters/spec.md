# Counters in one module

The owner confirmed this plan on 2026-12-25. The work starts after release 0.4.0.

## Problem

`computeResources` in `shared/engine/evaluate.js` builds the counters of a character. Other modules then work out for
themselves how many uses are left, what a rest gives back, and which counter belongs to a spell or a feature.
`casting.js` and `actions.js` build the id of a counter again. A new rule needs changes in many places, and a test of a
counter needs a complete character.

## Solution

The new module `shared/engine/counters.js` has all knowledge about counters. It does five things:

1. It builds the list of the counters of a character.
2. It says how many uses are left.
3. It sets the spent uses, or spends some.
4. It gives uses back after a rest or with a new day.
5. It finds a counter by name or id, and it says what a counter belongs to.

## Decisions

- **Scope:** Only what the sheet shows under "Resources". Spell slots, pact slots and hit dice stay where they are.
- **Rests:** `rest.js` still leads the rest. For counters it asks the module.
- **Name:** The term is "Counter", see `GLOSSARY.md`. The heading "Resources", `sheet.resources`,
  `state.resourcesUsed` and `customResources` keep their names. The form of `sheet.resources` does not change.
- **Ids:** See `docs/adr/0003-ids-of-counters.md`.
- **Input:** The module gets plain values: classes with levels, features, granted spells, inventory, ability modifiers,
  proficiency bonus and own counters. It never gets the `Evaluation`. `scrolls.js` is the example.
- **Tables:** `FEATURE_RESOURCES` and `RESOURCE_COLUMNS` stay in `curated.js`. Only the new module reads them.
- **Charges:** `charges.js` becomes a part of the module. `hasOwner` in `shared/character.js` asks the module what an id
  belongs to, and does not take `item:` and `custom:` apart itself.
- **Spells:** A spell row names the counter that pays for a free use, as it does for the charges of an item.
- **Names:** The search by name is in the module. `actions.js` still reads the text of the rules.
- **More spent than there is:** 0 uses are left. The stored value stays until somebody changes the counter or rests.
  Then it goes down to the maximum first.

## Tests

- New tests call the module directly, with small inputs written by hand.
- Tests that check visible behaviour through `evaluate` stay. Remove a test only when a new one checks the same.
- For each of the three tickets, compare the sheets of many random characters before and after the change. Nothing may
  differ. Do this once with the synthetic data and once with a 5etools copy. This comparison does not go into the
  repository.

## Order

1. `issues/01-build-the-list.md`
2. `issues/02-spend-and-give-back.md`
3. `issues/03-link-to-spells-and-features.md`
4. Then the tickets that change behaviour, each one alone:
   `.scratch/evaluate-audit/issues/12-channel-divinity-of-two-classes.md`,
   `.scratch/evaluate-audit/issues/09-free-uses-of-granted-spells.md`,
   `.scratch/feature-uses/issues/01-counters-from-the-text.md` and
   `.scratch/foundry-export/issues/02-export-the-uses-of-features.md`.

## Not part of this work

- Counters in the Foundry export and spent uses on the PDF.
- One module for all rules of features. This is another candidate of the same review.

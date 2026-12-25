# Class features with limited uses have no counter (M)

**Status:** ready-for-agent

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

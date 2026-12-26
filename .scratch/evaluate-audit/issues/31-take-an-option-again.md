# A Pool offers an option only once, also when its text lets the player take it again (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The player can take an invocation such as Agonizing Blast for a second cantrip.

**Problem:** A second pick works only in another Pool, for example the one of the DM. The Pool of the class offers the
option once.

**Reproduce:** Build a warlock of level 5 (2024 rules) and take Agonizing Blast.

Result: The list of invocations does not offer it again.

**Data:** Yes, four invocations in `XPHB` and one infusion in `TCE`. Checked with a local 5etools copy, version
2.42.0.

**Build:** Offer a further pick in the same Pool. The options with `*2` in `processSpeciesTraits` are a model, and
`optionTimes` knows how often.

**Accept when:**

- A warlock of the 2024 rules can take Agonizing Blast twice from the invocations.
- The first pick keeps its id and its Answers.
- An option that the text allows once stays there once.

**Start:** `processOptionalFeatures` in `shared/engine/evaluate.js`.

## Comments

2026-12-25:

- This finding comes from the work on the tickets 23, 24 and 26 to 28 of `.scratch/evaluate-audit/`.

2026-12-26:

- After a pick, the Pool offers the option again as `<key>*2`, like the traits of a species. The first pick keeps its key, its ids and its Answers. A later pick has the ids that a second pick in another Pool had before.
- The Pool "From your DM" offers a further pick too.
- A second pick needs the first one in the same Pool. So when a new level replaces an option that stands there twice, only the last pick can go.
- The local copy has five such options: four invocations and one infusion. A comparison of 4949 characters shows only the new entries in the lists.

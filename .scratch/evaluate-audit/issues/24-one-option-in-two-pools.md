# The same option in two Pools counts twice (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** An option gives its effects once, and each Decision has its own id.

**Problem:** Two Pools can offer the same optional feature. When the character has it in both, the engine gives it
twice, and its Choices have the same id twice. An option that stands in the Pool that it opens has the same fault.

**Reproduce:** Give a class of the fixtures two Pools with the same `featureType`, and an optional feature with a
skill to choose. Take it in both Pools.

Result: `result.features` has the feature twice, and `result.choices` has the id of the skill Choice twice.

**Build:** Give the effects of an optional feature once. Do not offer it in a second Pool, except when its text allows
more than one pick.

**Accept when:**

- The example has the feature once and the Choice once.
- A stored character with the option in two Pools stays valid, and the sheet names the second pick.
- An option that the text allows more than once still works.
- The ids of all Pools and Choices stay the same.

**Start:** `processOptionalFeatures` in `shared/engine/evaluate.js`, and `poolValue`.
`test/unit/extra-options.test.js` has the same case for an option from the DM.

## Comments

2026-12-25:

- This finding comes from the work on tickets 15 and 20.
- Done: the engine counts the picks of each option. A stored second pick stays in its Pool, has no effect, and has a note under "Not applied by the app".
- A further pick that the text allows has Decisions with ids of its own (`...-2`).

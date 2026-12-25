# The epic boon at level 19 allows no other feat (S)

**Status:** done

**Category:** bug

**Blocked by:** None. Proposed for after release 0.4.0.

**Value:** A 2024 character can take each feat that the rules allow.

**Problem:** The 2024 rules let the player take an epic boon or another feat at level 19. The engine offers only the
category EB there. At an "Ability Score Improvement" at character level 19 or higher, for example of a second class,
it offers no epic boon.

**Reproduce:** Evaluate a 2024 class with `featProgression: [{name: "Epic Boon", category: ["EB"], progression: {19:
1}}]`, and a class with "Ability Score Improvement" at character level 20.

Result: At level 19 only epic boons are in the list. At level 20 no epic boon is in the list.

**Build:** Offer the categories G, O, EB and the allowed fighting styles in both places. `featOptions` already hides
feats above the level.

**Accept when:**

- Level 19 offers epic boons and the other categories.
- An "Ability Score Improvement" at character level 19 or higher offers epic boons. At a lower level it does not.
- Other entries of `featProgression` keep their categories.
- A stored Answer stays.

**Open points:**

1. Must the random character still take an epic boon at level 19? Proposal: yes.

**Start:** `handleClassFeature` (shared/engine/evaluate.js, line 1137) and `chooseProgressionFeats`. The line numbers
are for commit `a77d2c8`.

## Comments

2026-12-25:

- This ticket comes from a review of all of `shared/engine/evaluate.js`.
- The probe used synthetic data and is not in the repository. Nobody checked this with real data yet.
- Both places now use one list of categories. The label names all of them.
- A random character still takes an epic boon at level 19. Tests: `test/unit/epic-boon-choice.test.js`.

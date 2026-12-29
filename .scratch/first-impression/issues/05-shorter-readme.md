# A shorter README with a personal voice (S)

**Status:** needs-info
**Category:** enhancement
**Blocked by:** 01

**Value:** A visitor knows after half a minute why this app exists and for whom it is.

**Problem:** `README.md` has 137 lines, and about 40 of them are a list of functions. `docs/FEATURES.md` has the same
list with more details. All documents use the same simplified English. That is right for instructions. In the first text
about the project, it sounds like the manual of a machine.

## What

- Start with two or three sentences of the owner: why the project exists, and what the group plays with it.
- Keep at most ten functions, the ones that other builders do not have. Link to `docs/FEATURES.md` for the rest.
- Move the comparison of the editions to `docs/EDITIONS.md`, and keep one sentence for each edition.
- Cut the entries of `docs/FEATURES.md` that are longer than 300 characters into short ones.
- Change the rule in `CLAUDE.md`: the simplified English counts for instructions and reference documents. It does not
  count for the introduction in `README.md`.

## Acceptance criteria

- [x] `README.md` has at most 80 lines.
- [ ] The introduction is from the owner.
- [x] No information is lost. What left `README.md` is in another document.

## State

`README.md` has 61 lines, and the comparison is in `docs/EDITIONS.md`. The long entries of `docs/FEATURES.md` are short
ones now. `CLAUDE.md` has the new rule. Only the introduction from the owner is missing.

## Questions for the owner

1. Why did you start the project? Two sentences in German are enough.
2. Which three functions do you show to a friend first?

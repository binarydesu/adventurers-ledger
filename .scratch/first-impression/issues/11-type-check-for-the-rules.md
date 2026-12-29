# A type check for the rules engine (M)

**Status:** needs-triage
**Category:** enhancement
**Blocked by:** 09

**Value:** A wrong field name in the rules shows before a test or a player finds it.

**Problem:** The project is JavaScript without types. The rules in `shared/engine` pass large objects between many
files, and only
the tests find a wrong name.

## What

- Decide first if this is worth the work. The tests with real data already find many of these errors.
- If yes: run `tsc` with `checkJs` and `noEmit` for `shared/engine` only. The files stay JavaScript, and there is no new
  build step.
- Describe the character, the index of the data and the result of `evaluate` as types in comments.
- Do not change the code to TypeScript.

## Acceptance criteria

- [ ] The decision and its reason are in this ticket.
- [ ] If the answer is yes: the check runs in the CI, and `shared/engine` passes without a general exception.

## Notes

It needs `typescript` as a package for the development, so the owner must approve it.

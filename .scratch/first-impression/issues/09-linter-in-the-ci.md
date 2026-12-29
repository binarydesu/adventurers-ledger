# A linter in the CI (S)

**Status:** needs-info
**Category:** enhancement
**Blocked by:** None

**Value:** A machine finds an unknown name or an unused import before a person does.

**Problem:** The repository has no linter and no fixed format. 41 lines of `client/src/pages/Sheet.jsx` are longer than
200 characters. Up to now, a script outside of the repository looks for unknown names.

## What

- Add `eslint` with the recommended rules and the rules for React hooks, as packages for the development only.
- Add `npm run lint`, and run it in `ci.yml` and in the list of checks in `CONTRIBUTING.md`.
- Start with rules that find errors: unknown names, unused names, unreachable code and wrong hooks.
- Set a limit for the length of a line, for example 160, and for the length of a function, for example 150. Existing
  cases go into a list that only gets shorter.

## Acceptance criteria

- [ ] `npm run lint` passes, and the CI fails for a new problem.
- [ ] The app and the packages of the three editions ship none of the new packages.
- [ ] No behavior of the app changes.

## Prepared

A trial outside of the repository, with `eslint` 10 and its recommended rules, had 60 messages:

- One was a real error: on the page of a party, the dice stayed with a character that had left. It is corrected.
- The unused names, one double key and some useless assignments are gone.
- The rest needs only settings: `return` in the macro for Foundry VTT, `StorageUtil` in the tests of the static edition,
  control characters in six patterns, and functions with the name `use…` that are no hooks.
- 14 messages of `exhaustive-deps` are no errors. Each list of dependencies leaves something out on purpose. So this
  rule needs a comment at each place, or it stays a warning.

After the yes of the owner, this ticket is a small change.

## Question for the owner

`CLAUDE.md` says that a new package needs your yes. Are `eslint` and `eslint-plugin-react-hooks` fine as packages for
the development?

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

## Question for the owner

`CLAUDE.md` says that a new package needs your yes. Are `eslint` and `eslint-plugin-react-hooks` fine as packages for
the development?

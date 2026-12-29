# Structure of two parts of the client (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The builder does not load the character again at each step.

**Problem:**

- `client/src/App.jsx` uses the whole route as the key of the page. Each step of the builder is then a new page. It
  loads again, and the effect at `Builder.jsx:566` has no use.
- `components/PartyMembers.jsx:4` imports `CharPortrait` from a page.

**Build:**

- The key of the builder has no step. Check that an open change does not get lost.
- Move `CharPortrait` to `client/src/components`.

**Accept when:**

- A change of the step sends no request for the character.
- The tests of the builder pass.

## Comments

2026-12-28: The key of the builder has no step. `CharPortrait` is a component. A new test in `test/e2e/loads.spec.js`
checks the requests and an open change.

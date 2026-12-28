# Structure of two parts of the client (S)

**Status:** ready-for-agent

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

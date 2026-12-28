# Names such as "constructor" on plain objects (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A name from outside cannot stop a request or a calculation.

**Problem:** `CLAUDE.md` says that a plain object must not get a key from outside, because `Object.prototype` is
frozen. Three places do it:

- `parseCookies` in `server/http.js:108`: a cookie with the name `toString` gives status 500.
- `shared/engine/evaluate.js:988`: the keys of a filter text. The parser `readWeaponFilter` (`:3009`) does the same
  work with a `Map`.
- `shared/engine/randomize.js:45` and `:54`: each key of `primaryAbility`. An unknown name also takes the highest
  score away.

**Build:**

- Use `Object.create(null)` or a `Map`.
- Use one parser for both filter texts.
- Take only the names in `ABILITIES` in `randomize.js`.

**Accept when:**

- A unit test for each place uses the name `constructor` with a frozen prototype.

## Comments

2026-12-28: Done. One parser reads both filter texts.

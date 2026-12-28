# Three places in the documents do not match the code (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The documents are true.

**Problem:**

- `docs/static/SECURITY.md:66` names only the broker of PeerJS. The static edition uses the same `peer.js` as the
  hosted edition, and `docs/hosted/SECURITY.md:91` names more servers.
- `docs/MAINTENANCE.md:123` has three groups of paths for `ROUTES_RE`. `ledger.js:24` in `client/src/backend/static`
  has six.
- `docs/FOUNDRY.md` does not name everything that an export leaves out. See the tickets about the Foundry export.

**Build:**

- Correct the three places.

**Accept when:**

- Each statement has its place in the code.

## Comments

2026-12-28: All three places say what the code does. The list of docs/FOUNDRY.md comes from a comparison of the fields
of shared/character.js with the export.

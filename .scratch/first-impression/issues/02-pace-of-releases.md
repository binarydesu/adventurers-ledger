# A fixed pace for releases, and no new functions before 1.0 (S)

**Status:** needs-triage
**Category:** enhancement
**Blocked by:** None

**Value:** A version is something that people used before it came out.

**Problem:** The repository had 121 commits on one day and 10 releases in 5 days, 6 of them on one day. A stranger asks
who read and tried all of this. `docs/VERSIONS.md` says to collect corrections for one to two weeks, but nothing
enforces it.

## What

- Decide on a pace. The proposal: at most one release in two weeks. Lost data and security problems are the exception.
- Decide on a stop for new functions until 1.0. The proposal: after 0.11.0, only corrections, the tickets of this folder
  and the tickets of `.scratch/release-1-0`.
- Write both decisions into "When to release" and "What comes next" of `docs/VERSIONS.md`.
- Add a step to "Make a release" in `docs/MAINTENANCE.md`: the owner used the test page for some days before the
  release.

## Acceptance criteria

- [ ] `docs/VERSIONS.md` and `docs/MAINTENANCE.md` have the decisions.
- [ ] The part "What comes next" fits the stop for new functions.

# A release needs a green CI run of the same commit (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A fault shows before it is on `main`, and no release goes out without all tests.

**Problem:** For 0.9.0, the CI found a broken Docker build only after the push to `main`. The workflow "Release" runs
the unit tests again, but it does not look at the browser tests and the Docker test of the CI.

**Build:**

- The workflow "Release" stops when its commit has no successful run of `ci.yml`. The message says how to start one.
- Add a step to "Make a release" in `docs/MAINTENANCE.md`: start `ci.yml` by hand on the work branch, and push to
  `main` only after it is green.

**Accept when:**

- A start of "Release" on a commit with a failed, a running or a missing CI run stops before it makes a tag.
- A start on a green commit works as before, by hand and with a tag.

**Start:** `.github/workflows/release.yml`, `.github/workflows/ci.yml`.

## Comments

- `scripts/ci-is-green.sh` looks at the newest run of `ci.yml` for the commit. It ran against commits with a successful,
  a canceled, a failed and a missing run. The next release is the first real use in the workflow.

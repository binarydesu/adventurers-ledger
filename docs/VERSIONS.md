# Version plan

State: 2026-12-29. The current version is 0.10.1. The tested 5etools version is 2.42.1.

This page says how the versions get their numbers, how they follow the versions of 5etools, and what comes next. The
owner decides on each release and its number.

## The number of a version

A version has the form `major.minor.patch`, as [Semantic Versioning](https://semver.org) defines it.

| Part | Before 1.0 | From 1.0 on |
|---|---|---|
| Patch, `0.10.1` | Corrections only | Corrections only |
| Minor, `0.11.0` | New functions. An operator can have to change something. | New functions. Files and settings stay valid. |
| Major, `1.0.0` | Starts the promises in [FEATURES.md](FEATURES.md#what-version-1-promises) | A promise changes, for example old files do not load any more |

All three editions have the same number, because they come from the same code.

## Why the number does not copy 5etools

5etools publishes about four versions each month. In 2026, there were 20 minor versions and 28 patch versions. Most of
them bring new books or correct texts. The Ledger reads this data when it runs, so most of them need no change here.

A copied number would have these effects:

- The Ledger would need a release for each 5etools version, also without a change.
- A correction of the Ledger between two 5etools versions would have no number.
- The number would no longer say if an update needs work from the operator.

## How the versions follow 5etools

The Ledger keeps its own number. Each release names the 5etools version that it was tested with:

- in the title of the release, for example "0.11.0 (tested with 5etools 2.42.1)"
- in the table "Tested versions" in [FEATURES.md](FEATURES.md#what-version-1-promises)

A newer 5etools version normally works too. The data check of the app names the entries that it cannot read.

If there is a new 5etools version, do these steps:

1. Update your 5etools copy outside of this repository.
2. Run `FIVETOOLS_DIR=/path/to/5etools npm run test:realdata`.
3. Compare the result with this table:

| Result | What to do | Version |
|---|---|---|
| All tests are green | Change the tested version in `docs/FEATURES.md` | None. The next release has it. |
| A new book has rules that the app does not know | Write a ticket | The next minor version |
| A test fails, but characters still work | Correct it | The next patch or minor version |
| Characters are wrong, or the data build fails | Correct it now | A patch version of its own |

Do these steps for each new minor version of 5etools, so every two or three weeks. Do them also before each release of
the Ledger. A patch version of 5etools alone needs no check.

## When to release

| Reason | When |
|---|---|
| Lost data, a security problem, or a 5etools version that breaks characters | As soon as the correction is tested |
| Other corrections | Collect them for one to two weeks |
| New functions | When a group of functions is complete |

The steps of a release are in [MAINTENANCE.md](MAINTENANCE.md#make-a-release).

## What comes next

### 0.11.0: corrections of the code review

The work is done and is in the section "Unreleased" of the [changelog](../CHANGELOG.md). It is a minor version, because
operators must know some changes of the server.

Before the release:

- A green CI run
- The tests with real data
- A look at the test page by the owner

### 0.12.0: the page in a 5etools site

The tickets are in `.scratch/site-integration`.

- 01 to 04 are done: links to pages that do not exist, tags without a source, the characters in the state file of the
  site, and the wide mode.
- 05 is ready: the entry in the menu, as a part of the build of an own image. All other sites add the line by hand.

If the owner wants this work earlier, it can go into 0.11.0.

### 0.12.x: the evening and the devices

These two tickets in `.scratch/release-1-0` need people and real devices:

- 05: test the ways to keep the data on an iPhone, an Android phone and a computer
- 06: play a game evening in the hosted edition

The corrections from these tests become patch versions.

### 1.0.0: the promises start

Conditions:

- Tickets 05 and 06 are done, and there is no open fault that loses data.
- No version of the last two weeks had to correct lost data.
- The owner has read the promises in `docs/FEATURES.md` again.
- All tests are green with the newest 5etools version.

The test with Foundry VTT 13 (ticket 08) and more ready-made effects (ticket 09) are no conditions.

### After 1.0

| Version | Subject |
|---|---|
| 1.0.x | Corrections |
| 1.x | New books and new rules in the 5etools data, and wishes of the players |
| 2.0 | Only if a promise must change. No work is planned for it. |

Only the newest version gets corrections and security updates. There are no branches for old versions.

## Keep this plan up to date

- After each release, change the state at the top, and remove the finished part from "What comes next".
- Put the work itself into tickets in `.scratch/`. This page names only the order.

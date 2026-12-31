# Version plan

State: 2026-12-30. The current version is 0.11.0. The tested 5etools version is 2.42.1.

This page says how the versions get their numbers, how they follow the versions of 5etools, and what comes next. The
owner decides on each release and its number.

## The number of a version

A version has the form `major.minor.patch`, as [Semantic Versioning](https://semver.org) defines it. An app has no
interface for other programs, so this project counts what an update means for a user or an operator.

Ask these questions in this order. The first "yes" gives the number:

| Question | Before 1.0 | From 1.0 on |
|---|---|---|
| 1. Does the update break a promise in [FEATURES.md](FEATURES.md#what-version-1-promises)? For example: an old file does not load, or a character loses data. | Minor, with a warning in the changelog | **Major** |
| 2. Must an operator change something by hand, for example a setting or the Docker file? | Minor | **Major** |
| 3. Can a user do something new? Or does a page work in a different way? | Minor | **Minor** |
| 4. None of these: corrections, clearer texts, faster or cleaner code | Patch | **Patch** |

These rules make the questions clear:

- The size of the work does not count. A large rewrite of the code without a change for the user is a patch.
- A corrected rule can change a number on a sheet. That is a patch, because the old number was wrong.
- A new 5etools version alone gives no version. The table [below](#how-the-versions-follow-5etools) says when it does.
- One release has one number. The change with the highest part decides.
- All three editions have the same number, because they come from the same code.

## Why the project stays at 0.x for now

A 0 at the start says: "This can change, and it is not proven yet." This is true until a group has played with the app, on more than one evening.
Version 1.0 is not a reward for many functions. It starts the promises. The conditions are [below](#100-the-promises-start).

There is no version 0.99 and no "beta" name. After 0.11 comes 0.12, and 1.0 comes when its conditions are true.

## Other methods

| Method | Example | Why not |
|---|---|---|
| The date as the number | `2027.1` | It says how old a version is. It does not say if an update is safe, and that is the question of an operator. |
| One number that counts up | `12` | It does not separate a correction from a change. |
| The number of 5etools | `2.42.1` | See the next section. |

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
| Other corrections | Collect them. There is at most one release in two weeks. |
| New functions | The five parts [below](#the-last-new-functions-before-10). Then no new function until 1.0, only corrections. |

The steps of a release are in [MAINTENANCE.md](MAINTENANCE.md#make-a-release).

## What comes next

### The last new functions before 1.0

The owner decided on 2026-12-30 that the first four parts still come before 1.0. The fifth part followed on 2026-12-31,
because the players need it to prepare the game evenings:

1. A safer way to keep the characters and the settings in the browser.
2. Weapon mastery: the rule and its values in the row of the attack, marks on characters and monsters, and a switch for
   the whole party.
3. A check of the 2014 rules: classes, subclasses and species. What is missing gets added.
4. A better builder and level-up: several classes with their own levels, own rolls for hit points, the text of the rule at
   each decision, and another skill or tool for one that comes twice in the 2014 rules.
5. An invite link that works while the table of the DM is closed, with the settings and the homebrew of the party.

After these parts, there is no new function until 1.0. There are only corrections.

### Then: the devices and the evening

These two issues need people and real devices. They come after the safer way to keep the characters, because they test it:

- [#9](https://github.com/binarydesu/adventurers-ledger/issues/9): test the ways to keep the data on an iPhone, an Android phone and a computer
- [#10](https://github.com/binarydesu/adventurers-ledger/issues/10): play two game evenings in the static edition, as a page of a 5etools site.
  At least one week is between them, with an update of the page. Once, the DM also practices the change of the browser.

The corrections from these tests become patch versions. After the evenings, the owner decides about the functions far
from the core ([#13](https://github.com/binarydesu/adventurers-ledger/issues/13)).

### 1.0.0: the promises start

Conditions:

- The issues [#9](https://github.com/binarydesu/adventurers-ledger/issues/9) and [#10](https://github.com/binarydesu/adventurers-ledger/issues/10) are done, and there is no open fault that loses data.
- The group played two game evenings with at least one week between them, and the page got an update between the two.
- The DM practiced the change of the browser once: save all to a file, load it in a second browser and open the table again.
- No version of the last two weeks had to correct lost data.
- The owner has read the promises in `docs/FEATURES.md` again.
- All tests are green with the newest 5etools version.

The hosted edition is no condition. It stays a prototype until a test of its own, also after version 1.0 if necessary.

Version 1.0 supports Foundry VTT 14 only.

### After 1.0

| Version | Subject |
|---|---|
| 1.0.x | Corrections |
| 1.x | New functions, for example more ready-made effects ([#11](https://github.com/binarydesu/adventurers-ledger/issues/11)) and the menu entry in an own image of a 5etools site ([#12](https://github.com/binarydesu/adventurers-ledger/issues/12)). New books and new rules in the 5etools data, and wishes of the players |
| 2.0 | Only if a promise must change. No work is planned for it. |

Only the newest version gets corrections and security updates. There are no branches for old versions.

## Keep this plan up to date

- After each release, change the state at the top, and remove the finished part from "What comes next".
- Put the work itself into [GitHub Issues](https://github.com/binarydesu/adventurers-ledger/issues). This page names only the order.

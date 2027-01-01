# The hosted edition and the server edition are extras

The static edition, the page of a 5etools site, is the product. The hosted edition and the server edition are extras that
get what costs no more work. The owner decided this on 2027-01-01. It goes further than
[ADR 0005](0005-static-edition-first.md), where all editions had to work in the same way after each change.

- New work goes to the static edition. It may use parts that only a 5etools site has, such as its dice roller or its
  windows, also when the other two editions have nothing like it.
- The other two editions get what comes with the same code, such as the rules, the calculations and most pages. They get no
  copy of a part that needs a 5etools site.
- The other two editions must still start, and they must not lose the data of a user. Security problems are fixed in all
  editions.
- All editions stay in one repository. With two of them, each correction of a rule would be necessary twice.

The CI runs all browser tests of the static edition for each change. The other two editions have a short check there. The
workflow "All editions" runs all of their tests each night and before a release.

The tests of the builder and the sheet run in the server edition, because a server makes them short. They test pages that
the static edition has too, so the CI still runs them in Chromium for each change.

# The export and the PDF leave out the text of features that a subclass feature names (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The person reads the complete text of a feature in Foundry and on paper.

**Problem:** The first feature of a subclass names other features by reference. The Foundry item and the PDF leave the
references out, so the item has only the introduction. The description of the subclass item has the full text.

**Reproduce:** Export a bard of the College of Dance (2024 rules).

Result: The feature item has the text of the introduction only.

**Data:** Yes. Checked with a local 5etools copy, version 2.42.0.

**Build:** Write the text of the named features into the feature item. For the PDF, find out first how much room there
is.

**Accept when:**

- The item of the first subclass feature has the text of the features that it names.
- A feature that names itself does not stop the export.
- A long text stays below the limit of the file.

**Start:** `entriesToHtml` in `shared/foundry.js`, `plainText` in `shared/sheet-pdf.js`.

## Comments

2026-12-25:

- This finding comes from the work on `.scratch/evaluate-audit/issues/22-features-behind-two-references.md`.
- The part about the PDF comes from reading the code.

2026-12-26:

- Each named feature is in the text once, so a feature that names itself ends there. A text stops after 60 named features, for a chain in homebrew.
- The features of a "choose one" block are not in the text. The chosen ones have an item already.
- The limit for the text of a feature is 8000 characters now. With real data, the longest one has 4674, and 3 of 374 have more than 4000. The largest file of 500 random characters has 0.13 MB.
- PDF of the app: there is room. With each of 367 subclasses at level 20, the file has 2 or 3 pages, and 72 of them get one page more. The limit is 12 pages. Each named feature has its own entry with up to 320 characters, as the others.
- Official sheet: no change. Its boxes have room for one line for each feature, or only for the names. The print page had the full text already.

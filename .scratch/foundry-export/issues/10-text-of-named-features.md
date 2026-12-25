# The export and the PDF leave out the text of features that a subclass feature names (S)

**Status:** ready-for-agent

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

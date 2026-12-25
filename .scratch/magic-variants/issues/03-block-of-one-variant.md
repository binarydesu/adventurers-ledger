# The admin cannot block a single magic variant (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A blocked item is not in the lists of the players.

**Problem:** The blocklist has entries of a kind. An entry of the kind `item` does not reach a magic variant, because
the data build asks for the kind `magicvariant`. Only the block of a complete source hides a variant.

**Build:** Let a block of the kind `item` count for a magic variant with the same name and source.

**Accept when:**

- A blocked variant is not in the variant list, the treasure generator and the data of the players.
- The admin can find the variant when they add the block.
- A block of an item with another name or source changes nothing.
- The block works in all editions that have a blocklist.

**Start:** `applyContentPolicy` in `server/data/compendium.js`, and the page where the admin adds a block.

## Comments

2026-12-25:

- This finding comes from reading the code. Reproduce it first.
- This finding comes from the work on `.scratch/homebrew/issues/01-magic-variants-disappear.md`.
- The finding was correct. The treasure tables also lose the finished items that only a blocked variant can make.
- A 5etools blocklist names such a variant with the category `magicvariant`. The app now reads it as a block of an item. The hosted edition has no blocklist.

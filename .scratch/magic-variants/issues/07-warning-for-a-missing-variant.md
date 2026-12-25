# The warning for a missing magic variant names the base item (XS)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** The warning names what is missing.

**Problem:** `processInventory` warns with `entry.ref || entry.base`. When only the variant is missing, the warning
names the base item, and that one exists.

**Reproduce:** Give a character a +1 dagger. Block the variant.

Result: The warning says that `dagger|xphb` is unknown.

**Data:** Yes, after the admin blocks a variant or its source.

**Build:** Name the variant when the data has the base item and not the variant.

**Accept when:**

- The warning names the variant, for example "+1 weapon".
- The warning names the base item when that one is missing.

**Start:** `processInventory` in `shared/engine/evaluate.js`, warning `warn.unknownItem`.

## Comments

2026-12-25:

- This finding comes from the work on the tickets of `.scratch/magic-variants/`.

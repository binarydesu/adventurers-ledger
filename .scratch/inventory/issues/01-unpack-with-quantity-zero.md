# "Unpack" shows a wrong message at quantity 0 (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The player gets a message that is true.

**Problem:** A pack with the quantity 0 still has the button "Unpack". A click shows "The inventory is full. Remove
items first." The inventory is not full. `unpackEntry` returns `null` for a quantity of 0 and for a full inventory,
and the sheet shows the same message for both.

**Reproduce:** Use the synthetic fixtures. Give a character `test pack|tst` with the quantity 0. `unpackEntry`
returns `null`, and `packSize` on the sheet is 3. The button shows for each `packSize` above 0. We read the message
in the code and did not test it in a browser.

**Build:** A pack with the quantity 0 has no "Unpack" button.

**Accept when:**

- At quantity 0, the row has no "Unpack" button. At quantity 1, it has the button.
- A full inventory still shows the message.
- A unit test covers the quantity 0.

**Start:** `shared/engine/evaluate.js` (`packSize`, line 1466), `client/src/pages/Sheet.jsx` (line 340) and
`shared/engine/packs.js` (`unpackEntry`). The line numbers are for commit `52891cd`.

## Comments

2026-12-23:

- This ticket comes from a code review of the commits after `6717de8` up to `52891cd`.
- The probe is not in the repository.
- Done. `packSize` is 0 at the quantity 0, so the row has no button.

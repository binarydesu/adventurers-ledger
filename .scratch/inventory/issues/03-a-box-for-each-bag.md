# A box for each bag

**Status:** done
**Category:** enhancement

## What

A bag stands in the middle of the list, with its contents below it. The eye does not see where the bag ends and where the
loose items go on.

## Decisions (2026-12-29)

- The items that are in no bag come first, in one list.
- Each bag has a box of its own below this list: a head with its name, its load and its fields, then its contents.
- A box closes to its head. Two boxes stand beside each other where there is room.
- The search still shows one list, and names the bag of each item.
- The list has no groups for equipped and other items. A click on the shield would then move the row away.

## Acceptance criteria

- [x] No bag stands between the loose items.
- [x] Drag and drop works between the list and the boxes, with a mouse and with a finger.
- [x] A bag over its limit is red.
- [x] All dialogs and pages fit on a phone of 320 px.

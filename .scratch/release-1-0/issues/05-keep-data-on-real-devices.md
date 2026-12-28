# Test the ways to keep the data on real devices (S)

**Status:** ready-for-human

**Category:** enhancement

**Blocked by:** None

**Value:** The dialog "Keep your characters safe" promises only what is true.

**Problem:** The tests use stand-ins for the windows of the browser. The sources for the rules of Safari are from 2020
to 2022.

**Build:**

- Chrome or Edge on a computer: choose a folder of a cloud program, change a character and look at the file. Start the
  browser again and select "Allow on every visit". Change something again.
- Chrome on an Android device: install the app, and choose a folder.
- iPhone: save all to a file, add the page to the home screen, choose the data there and load the file. Paste an
  invite link.
- iPhone: do not open the app for more than 7 days, and use Safari in this time. Look if the characters are still
  there.

**Accept when:**

- Each step has a result in the comments.
- A text of the dialog that is wrong is corrected.

**Why a person:** It needs real devices, a cloud account and a week of time.

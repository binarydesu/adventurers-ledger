# The wide mode of the site does not change the Ledger (S)

**Status:** ready-for-agent

**Category:** bug

**Blocked by:** None

**Value:** The page has the width that the user chose for the whole site.

**Problem:** A 5etools site has a wide mode in its preferences. It gives each `.container` the full width, and sets the
class `style-switch__wide` on the `html` element. `client/public-static/css/ledger/site.css` holds `.ledger-page` at
1140 to 1170 pixels. With a window of 1400 pixels, the menu is 1400 pixels wide and the Ledger 1170.

**Build:**

- In wide mode, `.ledger-page` and the parts of the app that have a maximum width take the width of the menu.
- Long texts keep a width that is easy to read.

**Accept when:**

- In wide mode, the left and the right edge of the app are at the edges of the menu.
- Without wide mode, nothing changes.
- A test of the static edition switches the mode and measures the width. The phone tests still pass.

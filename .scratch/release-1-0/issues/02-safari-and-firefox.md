# The browser tests also run in WebKit and Firefox (M)

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** None

**Value:** Players with an iPhone or with Firefox get the same quality as players with Chrome.

**Problem:** All browser tests run only in Chromium. Safari and all browsers of an iPhone use WebKit, and nothing
tests it.

**Build:**

- Add projects for WebKit and Firefox to the Playwright configurations. Start with the hosted edition and with the
  phone walks of all editions.
- Run them in `ci.yml` as jobs of their own, so that the time of the whole run stays about the same.
- Repair the faults that they find. A larger fault gets its own ticket.
- A test that needs a function that only Chromium has says so and runs only there.

**Accept when:**

- The CI fails when a phone walk or a test of the hosted edition fails in WebKit or Firefox.
- `docs/hosted/README.md` names the oldest tested version of each browser.

**Start:** `test/hosted/playwright.config.js`, `test/phone-pages.mjs`, `.github/workflows/ci.yml`.

**Note:** WebKit of Playwright on Linux is close to Safari, but it is not Safari. Ticket 05 covers a real iPhone.

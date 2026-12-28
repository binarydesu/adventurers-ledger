# The server does not ask the source once a day (M)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A server that runs for weeks gets new rules data.

**Problem:** `docs/server/README.md:135` says that the server asks the source for changes once a day
(`DATA_REFRESH_HOURS`). There is no timer. The value is only the age of the cache, and only the next build reads it
(`server/index.js:33`, `server/data/loader.js:167`). For a source from the admin page, `server/datasvc.js:48` always
uses 24 hours.

**Build:**

- A timer that does not keep the process alive starts the check when it is due.
- A source from the admin page uses the same setting.
- Build the data again only when a file changed.

**Accept when:**

- A test with a short interval sees conditional requests while the server runs, and a new build after a change.
- Without a change, there is no new build.

## Comments

2026-12-28: Done. A timer asks when the oldest file is due. The build process stops before the build when no file has
another text.

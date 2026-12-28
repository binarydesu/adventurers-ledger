# The pages guess when the new rules data is ready (M)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** After a change of homebrew, the page shows the new data without a reload.

**Problem:** `HomebrewList.jsx:60`, `:105`, `:110`, `:123`, `Homebrew.jsx:31`, `:54` and `Admin.jsx:174`, `:238` load
the data again after 1.5 to 3 seconds. When the build takes longer, the old data stays.

**Build:**

- One function in `client/src/lib/app.jsx` asks for the state of the data until the build is ready, and then loads it.
- Show that the build is running.

**Accept when:**

- A test with a slow build gets the new data without a reload.

## Comments

2026-12-28: A page that starts a build now waits for it with the check that the app has already. A line says so on the
pages "Homebrew" and "Admin".

# A failed load shows no message (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The user sees what went wrong, and can try again.

**Problem:** The print page has no case for an error, so a deleted character loads without end
(`client/src/pages/Print.jsx:29`). On other pages, a failed first load gives a short message and then the sign for
loading without end: `Party.jsx:67`, `:273`, `Roster.jsx:117`, `PartyNotes.jsx:101`, `Initiative.jsx:488`,
`Homebrew.jsx:46`, `Users.jsx:26`, `Admin.jsx:219`. This is against R2 and R7 in `docs/UI-CHECKLIST.md`.

**Build:**

- Use `NoList` with "Try again" on these pages.
- The print page shows the error.

**Accept when:**

- A browser test lets the first request of each page fail. The page shows the message, and "Try again" works.

## Comments

2026-12-28: All pages of the ticket use usePageLoad and PageWait. The print page shows the error of the character.

2026-12-29: The final review found pages with an error but without "Try again": the data source of the admin, the sheet,
the builder, the level-up, the plan and the print view. All of them have it now.

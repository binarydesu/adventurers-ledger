# Two registrations at the same time get the same name (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** Each account has its own name.

**Problem:** `createUser` in `server/auth.js:104` checks the name and then waits for the hash of the password. Two
registrations of one name at the same time both get 201.

**Build:**

- Check the name again after the hash, before the account goes into the list.

**Accept when:**

- A test sends two registrations of one name at the same time. One gets 201 and the other one the error for a used
  name.

## Comments

2026-12-28: Done. The name is checked again after the hash.

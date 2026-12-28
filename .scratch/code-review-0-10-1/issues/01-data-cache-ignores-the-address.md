# The data cache ignores the address of the source (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** After a change of the data source, the server uses the data of the new source.

**Problem:** `_cachePaths` in `server/data/loader.js:141` makes the name of a cache file from the path of the data
file only. After an admin changes the address from one site to another, the server builds the data of the old site for
up to 24 hours. A refresh also sends the ETag and the date of the old site to the new one.

**Build:**

- Put the base address into the key of the cache.
- Remove the files of an address that is no longer in use.

**Accept when:**

- A test changes the address between two servers with different data. The next build has the data of the second one.

## Comments

2026-12-28: Done. Each address has a folder of its own in the cache. A finished build deletes the other folders. The
first build after the update loads all files again.

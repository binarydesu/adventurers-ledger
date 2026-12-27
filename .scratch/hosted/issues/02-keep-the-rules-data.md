# The hosted edition keeps the rules data (L)

**Status:** done

**Category:** enhancement

**Blocked by:** `01-start-without-a-connection.md`

**Value:** The app starts without a connection also with an address as the source, and it starts faster with one.

**Problem:** With an address, the hosted edition loads and builds the rules data at each start.

**Build:** The app stores the finished rules data in the database of the data files and uses it at the next start.
With a connection, it looks in the background if the source has changed. Then it builds the new data and offers "Load
again".

**Accept when:**

- The second start uses the stored data, with and without a connection.
- Another source, another homebrew file and a new version of the app never use old data.
- New data of the source does not change an open page. The user gets a message with a button.
- The user name and the password of an address are not in the stored data.
- When the storage is full or not there, the app works as today.
- "Change the source" and a new choice delete the stored data of the old one.
- The monsters are available without a connection after the first visit of a page that needs them.
- The change log has the start time before and after, measured with the full data.

**Notes:**

- The finished data of version 2.42.0 has about 9 MB without the stat blocks of the monsters.
- A cheap check for a change is necessary, for example the version file of the source with the headers of the data
  files.
- Stored data is untrusted input like the data of the source.

**Start:** `client/src/backend/static/data-worker.js`, `client/src/backend/static/data-files.js`,
`client/src/backend/static/hosted-source.js`.

## Comments

2026-12-26:

- This is the second half of ticket 01. The owner decided the open points.
- The finished data lies in the store of the data files, in rows with names that no data file can have. So a new choice of the source deletes it in the same step, and the database needs no new version. An older version of the app can still open it.
- The check asks with `HEAD` for each file that the build read, and for `changelog.json`. It compares the ETag, or else the date and the size, as far as the host lets the page read them. When a host says nothing, the app builds the data in the background and compares the result.
- `raw.githubusercontent.com` lets a page read only the size. A change that keeps the size of each file shows there only together with a new version of 5etools. "Use this data" reads all files again.
- The data is not stored when a file did not load or when the app had to leave out broken homebrew.
- A ZIP file also starts from the finished data. It needs no check.

2026-12-27:

- The check comes at most once a day, because each one asks for about 100 files. A host that is busy (429 or 5xx) counts
  as no answer. The app then waits for one hour and does not read all files again.

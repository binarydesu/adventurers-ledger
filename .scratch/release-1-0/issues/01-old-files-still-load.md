# Files of an older version still load (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A user can update without fear for the characters. The promise of 1.0 depends on this.

**Problem:** The tests make their documents with the code of today. Only some tests look at a single field that an
older document does not have. So a change that breaks the files of 0.9.0 can pass all tests.

**Build:**

- Save files that the code of 0.9.0 made from the synthetic data of the tests: characters of both rules versions,
  "Save all to a file", the backup of the server, and a storage folder. Each file uses as many fields as possible.
- Make the files with a script that runs the tag `v0.9.0`. Nobody changes them later.
- A test loads each file with the code of today. It compares the decisions, the play state and the most important
  values of the sheet.
- Add a step to "Make a release" in `docs/MAINTENANCE.md`: each new minor version adds its own files.

**Accept when:**

- The test fails when the code drops or renames a saved field.
- The files load in the server edition and in the editions without a server.
- The files have no game content and no real names.

**Start:** `shared/character.js`, `server/backup.js`, `restore` in `client/src/backend/static/ledger.js`,
`test/fixtures/make-fixtures.mjs`, `test/table-pair.mjs`.

## Comments

- `test/old-files/make.mjs v<version>` takes the code of the tag and writes the folder of this version. The folders of
  0.9.0 and of 0.10.0 are there. The script stops when a character can have a field that its characters do not use.
- `test/server/old-files.test.js` loads the folders in all editions. With a renamed field, all of its tests fail.
- The table `CORRECTED` in the test takes a value of a sheet that changed on purpose.

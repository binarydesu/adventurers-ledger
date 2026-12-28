# A test of the update and of the way back from a backup (M)

**Status:** done

**Category:** enhancement

**Blocked by:** 01

**Value:** The two ways that every operator needs one day work, and somebody tried them.

**Problem:** The README describes the update and the restore. No test does what it says from the start to the end.

**Build:**

- Start the portable package of 0.8.0 and of 0.9.0 with synthetic data. Make accounts, characters and a party. Then
  follow the part "Updates" of the README to the version of today.
- Restore a backup of `scripts/backup.mjs` into an empty installation, and a file of the admin page into another one.
- Do the same for the Docker image, with the volume of the old container.
- Put the part that needs no download into a test. Correct the README where a step is wrong or missing.

**Accept when:**

- After each way, all characters, parties, homebrew files and accounts are there, and a user can sign in.
- The README says how to go back to the old version when an update fails.

**Start:** `docs/server/README.md` (parts "Backups" and "Updates"), `scripts/backup.mjs`,
`test/server/backup.test.js`.

## Comments

- The portable packages of 0.8.0 and 0.9.0 went to 0.10.0 as the README says it. All accounts, characters, parties and
  homebrew files were there. The way back and both kinds of restore also worked.
- Docker went from 0.9.0 to 0.10.0 and back with the same volume. The README had a backup that cannot work: Docker copies
  nothing out of `/tmp`, because this folder is in the memory. It has other commands now, and a restore.
- `test/server/old-files.test.js` tests the update and both restores. `test/docker-backup.sh` runs the commands of the
  README in the CI.

# A backup with valid data cannot be restored (M)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** Each backup that the server writes can be restored.

**Problem:** The restore has other limits than the API, and one bad entry refuses the whole file:

- The dice log: a long roll that the API accepts is too large for the restore (`server/backup.js:50`, `:326`).
- Notes: the restore counts the title and the text (`server/backup-party.js:91`). The API counts only the text
  (`server/notes.js:53`).
- Homebrew: a file whose source is official today refuses the backup (`server/backup.js:397`,
  `server/datasvc.js:357`). The data build only leaves such a file out, with a warning.

**Build:**

- Use the same limits in the API and in the restore.
- Leave out a single entry that does not fit, and name it in the preview. Do not refuse the file.

**Accept when:**

- A test makes the largest roll, the largest notes and such a homebrew file, and restores the backup.
- The preview names what it leaves out.

## Comments

2026-12-28: Done. The restore takes the longest roll and the largest notes of the API. It leaves a too large roll and
a homebrew file with an official source out, and the preview names them.

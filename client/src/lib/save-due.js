// When the app asks the user to save all to a file. The clock starts with the first change that no file has.
const REMIND_DAYS = 7;
/** Safari can delete the data of a page that nobody opens for 7 days, so a reminder after 7 days comes too late there. */
const REMIND_DAYS_MAY_DELETE = 1;
const DAY_MS = 86_400_000;

/**
 * `savedAt` is the day of the last file, or null without one. `unsavedSince` is the time of the first change after it, or
 * false when the file has everything. It is null when an older version of the app saved the file. Then the day of the file
 * counts, because nobody knows about later changes. `mayDelete`: the browser can delete the data of this page on its own.
 */
export function saveIsDue ({savedAt, unsavedSince, mayDelete = false}, now = Date.now()) {
	if (!savedAt) return true;
	if (unsavedSince === false) return false;
	const since = Date.parse(unsavedSince || savedAt);
	return !(now - since < (mayDelete ? REMIND_DAYS_MAY_DELETE : REMIND_DAYS) * DAY_MS); // also for a day that nobody can read
}

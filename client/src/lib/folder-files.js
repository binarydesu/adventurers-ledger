// The names of the files in the folder of the user. Beside the newest file there is one for each day of the week, so a
// mistake does not replace every good file. A file of the same name takes the place of the old one, and the app never
// deletes a file there.
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

const withEnd = (file, end) => file.replace(/\.json$/, `-${end}.json`);
const dayOf = time => new Date(time).toDateString();

/** The name that the file from the time `savedAt` gets before the next one replaces it. Null when it is from the same day as `now`. */
export function olderFile (file, savedAt, now = Date.now()) {
	if (!savedAt || dayOf(savedAt) === dayOf(now)) return null;
	return withEnd(file, DAYS[new Date(savedAt).getDay()]);
}

/** The homebrew has a file of its own, because it can be large and changes rarely. */
export const homebrewFile = file => withEnd(file, "homebrew");

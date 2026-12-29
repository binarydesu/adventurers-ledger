// The limit of characters of one user. Each way to get a new character calls this check.
import {HttpError} from "./http.js";

export const MAX_CHARACTERS = 200;

/** Refuses when the user has no room for `added` more characters. `added` 0 checks a state that has them already. */
export function checkCharacterRoom (store, ownerId, added = 1) {
	const count = store.characters.all().filter(c => c.ownerId === ownerId).length;
	if (count + added > MAX_CHARACTERS) throw new HttpError(400, "too_many", `Character limit reached (${MAX_CHARACTERS})`);
}

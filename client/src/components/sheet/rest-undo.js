// The last rest of a character, so that it can be undone for a moment.
import {useEffect, useState} from "react";

/** The rest is kept also over a reload of this browser tab. Returns [{kind, before, after, at} or null, set]. */
export function useRestUndo (id) {
	const key = `rest-undo:${id}`;
	const read = () => {
		try {
			return JSON.parse(sessionStorage.getItem(key));
		} catch {
			return null;
		}
	};
	const [value, setValue] = useState(read);
	// eslint-disable-next-line react-hooks/exhaustive-deps -- "read" uses only "key"
	useEffect(() => setValue(read()), [key]);
	const set = next => {
		setValue(next);
		try {
			if (next) sessionStorage.setItem(key, JSON.stringify(next));
			else sessionStorage.removeItem(key);
		} catch { /* storage not available */ }
	};
	return [value, set];
}

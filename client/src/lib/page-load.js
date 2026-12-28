// The data that a page needs before it can show anything.
import {useCallback, useState} from "react";
import {useApp} from "./app.jsx";

/**
 * `ask` gets the data and stores it in the page. The returned `load` calls it, tells the user about an error, and never
 * throws. `error` is the message of the last call, or null. A page without data shows it with `PageWait`.
 */
export function usePageLoad (ask) {
	const {toast} = useApp();
	const [error, setError] = useState(null);
	const load = useCallback(async () => {
		setError(null);
		try {
			await ask();
		} catch (e) {
			setError(e.message);
			toast(e.message, "error");
		}
	}, [ask, toast]);
	return {load, error};
}

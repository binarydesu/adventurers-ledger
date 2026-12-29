// The question before the DM leaves a form with changes.
import {useEffect, useState} from "react";
import {holdPage} from "../../lib/router.js";

/**
 * With `changed`, the browser and the app ask before the page goes away. `close` asks too, and then calls `onClose`.
 * While the question is open, `question` has the answers `stay` and `go`.
 */
export function useLeaveGuard (changed, onClose) {
	const [leaving, setLeaving] = useState(null); // what to do after the question

	useEffect(() => {
		if (!changed) return undefined;
		const onUnload = e => {
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", onUnload);
		const release = holdPage(leave => setLeaving(() => leave));
		return () => {
			window.removeEventListener("beforeunload", onUnload);
			release();
		};
	}, [changed]);

	const close = () => (changed ? setLeaving(() => onClose) : onClose());
	const go = () => {
		setLeaving(null);
		leaving();
	};
	return {close, question: leaving ? {stay: () => setLeaving(null), go} : null};
}

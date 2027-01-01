// The queue of a form that saves itself: it collects the changed fields and sends one request at a time.

/** The server refused the values, so the same request fails again. 429 asks to try later. */
const isRefused = err => err.status >= 400 && err.status < 500 && err.status !== 429;

/**
 * `send(fields)` saves the fields. `onSaved(fields, result, waiting)` gets the fields that are stored, and the fields that
 * changed again in the meantime. `onState` gets {status: "saving" | "saved" | "error", message?, code?, dropped?}: `code`
 * is the HTTP status of the failure, and `dropped` names the fields that the server refused.
 */
export function createAutosave ({send, onState, onSaved}) {
	let waiting = {};
	let busy = false;
	let timer = null;
	const hasWaiting = () => Object.keys(waiting).length > 0;
	const stop = () => {
		clearTimeout(timer);
		timer = null;
	};
	const flush = async () => {
		stop();
		// The running request sends the rest when it ends.
		if (busy || !hasWaiting()) return;
		const fields = waiting;
		waiting = {};
		busy = true;
		onState({status: "saving"});
		let result;
		try {
			result = await send(fields);
		} catch (err) {
			busy = false;
			const refused = isRefused(err);
			if (!refused) waiting = {...fields, ...waiting};
			onState({status: "error", message: err.message, code: err.status, dropped: refused ? Object.keys(fields).filter(k => !(k in waiting)) : []});
			return;
		}
		busy = false;
		onSaved(fields, result, waiting);
		if (!hasWaiting()) onState({status: "saved"});
		else if (!timer) flush();
	};
	return {
		change (part, delay) {
			Object.assign(waiting, part);
			stop();
			timer = setTimeout(flush, delay);
			onState({status: "saving"});
		},
		/** Takes a field out of the next request, because its value cannot be saved yet. */
		hold (key) {
			delete waiting[key];
		},
		/** Drops what waits. Without a running request, nothing is on the way any more. */
		cancel () {
			stop();
			waiting = {};
			if (!busy) onState({status: "saved"});
		},
		flush,
		waiting: () => busy || hasWaiting(),
	};
}

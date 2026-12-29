// Parts of the app that the browser loads only when somebody needs them, so the first page shows sooner.
import {useEffect, useState} from "react";
import {t} from "../i18n/index.js";
import {Modal, PageWait} from "../components/ui.jsx";

const waiting = new Set(); // The parts that nobody asked for yet.

/** `load` is a function with `import()`. The returned function gives the module and asks the web server only once. */
export function part (load) {
	let asked = null;
	const get = () => {
		waiting.delete(get);
		return asked ||= load().catch(e => {
			console.error("[ledger] a part of the app did not load", e);
			asked = null;
			throw new Error(t("app.partMissing"));
		});
	};
	waiting.add(get);
	return get;
}

/** The component `name` of a part. With `dialog`, the user sees a dialog while the part loads, and can close it. */
export function lazyComponent (get, name, {dialog = false} = {}) {
	let Loaded = null;
	return function Part (props) {
		const [{error, tries}, setTry] = useState({error: null, tries: 0});
		const [, setReady] = useState(Boolean(Loaded));
		useEffect(() => {
			if (Loaded) return undefined;
			let here = true;
			get().then(module => {
				Loaded = module[name];
				if (here) setReady(true);
			}, e => {
				if (here) setTry({error: e.message, tries});
			});
			return () => {
				here = false;
			};
		}, [tries]);
		if (Loaded) return <Loaded {...props} />;
		// After an update, the web server does not have the old part any more. Then only the new page helps.
		const retry = () => (tries ? window.location.reload() : setTry({error: null, tries: tries + 1}));
		const wait = <PageWait error={error} retry={retry} />;
		return dialog ? <Modal title={t("common.loading")} onClose={props.onClose}>{wait}</Modal> : wait;
	};
}

/**
 * Loads the other parts one after the other when the page has nothing to do. So the next page opens at once, and a page
 * that is open during an update of the web server has all parts already.
 */
export function loadRest () {
	const idle = window.requestIdleCallback || (run => setTimeout(run, 1000));
	const next = async () => {
		const [get] = waiting;
		if (!get) return;
		await get().catch(() => {});
		idle(next);
	};
	idle(next);
}

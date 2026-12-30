// The page of a 5etools site: after each change, a copy of the characters, the parties, the NPCs and the roll tables goes
// into the storage of the site. Then "Save State to File" of the site has them too. The work is in
// backend/static/state-copy.js.
import {useSyncExternalStore} from "react";
import {openStateCopy} from "@backend";
import {storage} from "./api.js";
import {allSettings} from "./backup-file.js";

const MARK = "ledger.stateCopy";
/** Some changes come together, such as the ones of a rest. */
const WAIT_MS = 2000;

const listeners = new Set();
/** Null in the editions without a site around the page. */
const copy = openStateCopy({
	lastMark: {get: () => storage.get(MARK), set: mark => storage.set(MARK, mark)},
	settings: allSettings,
	onChange: () => {
		for (const f of listeners) f();
	},
});
const subscribe = f => {
	listeners.add(f);
	return () => listeners.delete(f);
};
const NOTHING = {offer: null, trouble: null};
export const useStateCopy = () => useSyncExternalStore(subscribe, () => copy?.state || NOTHING);

/** One tab at a time, so that no tab replaces a copy that another one has just read. */
const locked = work => (navigator.locks ? navigator.locks.request(MARK, work) : work());
export const takeCopy = () => locked(() => copy.take());
export const dropCopy = () => locked(() => copy.drop());

let timer = null;
function sync () {
	clearTimeout(timer);
	timer = null;
	return locked(() => copy.sync()).catch(e => console.warn(e));
}

export function startStateCopy () {
	window.addEventListener("ledger:saved", () => {
		timer ||= setTimeout(sync, WAIT_MS);
	});
	// A phone can end a page in the background at any time.
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "hidden" && timer) sync();
	});
	sync();
}

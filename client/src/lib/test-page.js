// The test page is a build of the hosted edition that lies in the folder "test" beside the real page (.github/workflows/test-page.yml).
// Both have the same origin, so the browser gives them the same storage. This module gives each name in the storage of
// the test page a mark. So a test never reads or changes the characters of the real page. The demo (demo.js) gets a mark
// in the same way. This module must be the first import of each file that starts code: main.jsx and data-worker.js.
import {DEMO, TEST_PAGE} from "./edition.js";

/** The mark of this page. It is empty for the real page. */
export const STORAGE_MARK = `${TEST_PAGE ? "test-page:" : ""}${DEMO ? "demo:" : ""}`;

/** Puts the mark before every name that `scope` (the window or a worker) stores data under. */
export function separateStorage (scope, storageMark) {
	const mark = (type, methods) => {
		const proto = scope[type]?.prototype;
		if (!proto) return;
		for (const method of methods) {
			const original = proto[method];
			proto[method] = function (name, ...rest) {
				return original.call(this, storageMark + name, ...rest);
			};
		}
	};
	mark("Storage", ["getItem", "setItem", "removeItem"]);
	mark("IDBFactory", ["open", "deleteDatabase"]);
	mark("LockManager", ["request"]);
	const Channel = scope.BroadcastChannel;
	if (Channel) {
		scope.BroadcastChannel = class extends Channel {
			constructor (name) {
				super(storageMark + name);
			}
		};
	}
}

if (STORAGE_MARK) separateStorage(globalThis, STORAGE_MARK);

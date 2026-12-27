// Things that no JSON text can hold, such as a file or the handle of a folder, in a small database of this browser.
const STORE = "files";

function open (name) {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(name, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

/** One value in the database `name`. Each call fails when the browser has no storage, for example in a private window. */
export function fileStore (name, key) {
	const run = async (mode, action) => {
		const db = await open(name);
		try {
			return await new Promise((resolve, reject) => {
				const transaction = db.transaction(STORE, mode);
				const request = action(transaction.objectStore(STORE));
				transaction.oncomplete = () => resolve(request.result);
				transaction.onerror = () => reject(transaction.error);
				transaction.onabort = () => reject(transaction.error);
			});
		} finally {
			db.close();
		}
	};
	return {
		get: () => run("readonly", store => store.get(key)),
		put: value => run("readwrite", store => store.put(value, key)),
		delete: () => run("readwrite", store => store.delete(key)),
	};
}

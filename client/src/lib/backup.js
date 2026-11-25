// Calls for backup and restore. The bundle is binary, so these calls do not use the JSON helpers in api.js.

import {ApiError} from "./api.js";

const HEADERS = {"X-Requested-With": "ledger"};

async function call (path, {method = "GET", body} = {}) {
	let res;
	try {
		res = await fetch(path, {method, headers: body ? {...HEADERS, "Content-Type": "application/gzip"} : HEADERS, body, credentials: "same-origin"});
	} catch {
		throw new ApiError(0, "network", "Server not reachable");
	}
	if (!res.ok) {
		let data = null;
		try {
			data = await res.json();
		} catch { /* no JSON body */ }
		throw new ApiError(res.status, data?.error || "error", data?.message || res.statusText);
	}
	return res;
}

/** Download the bundle and hand it to the browser as a file. Returns the file name. */
export async function downloadBackup (includePasswords) {
	const res = await call(`/api/admin/backup${includePasswords ? "?passwords=1" : ""}`);
	const blob = await res.blob();
	const name = /filename="([A-Za-z0-9._-]+)"/.exec(res.headers.get("content-disposition") || "")?.[1] || "ledger-backup.json.gz";
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
	return name;
}

/** Ask the server what a restore of this file would change. Nothing changes on the server. */
export async function previewRestore (file) {
	return (await call("/api/admin/restore/preview", {method: "POST", body: file})).json();
}

/** Restore the file. `confirm` is the code from the preview of this same file. */
export async function applyRestore (file, confirm) {
	return (await call(`/api/admin/restore/apply?confirm=${encodeURIComponent(confirm)}`, {method: "POST", body: file})).json();
}

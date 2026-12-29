/** Offer a file to the user. */
export function downloadFile (name, blob) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	a.rel = "noopener";
	document.body.append(a);
	a.click();
	a.remove();
	// The browser can start to read the file a moment later.
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const downloadJson = (name, data) => downloadFile(name, new Blob([JSON.stringify(data, null, "\t")], {type: "application/json"}));

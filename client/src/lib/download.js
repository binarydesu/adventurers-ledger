/** Offer the data to the user as a JSON file. */
export function downloadJson (filename, data) {
	const blob = new Blob([JSON.stringify(data, null, "\t")], {type: "application/json"});
	const a = document.createElement("a");
	a.href = URL.createObjectURL(blob);
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	setTimeout(() => {
		URL.revokeObjectURL(a.href);
		a.remove();
	}, 0);
}

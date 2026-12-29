// The PDF file of a character. The browser loads the code for it only after the click.
import {part} from "./parts.jsx";

const pdf = part(() => import("./pdf-download.js"));

export async function downloadSheetPdf ({char, result, idx, t, toast}) {
	try {
		(await pdf()).saveSheetPdf({char, result, idx, t});
	} catch (e) {
		console.error("PDF export failed", e);
		toast?.(t("pdf.failed"), "error");
	}
}

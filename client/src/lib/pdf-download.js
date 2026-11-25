// Builds the PDF of a character sheet in the browser and starts the download. Nothing goes to the server.
import {buildSheetPdf, pdfFileName} from "@shared/sheet-pdf.js";

export function downloadSheetPdf ({char, result, idx, t, toast}) {
	try {
		const bytes = buildSheetPdf({char, result, idx, t});
		const url = URL.createObjectURL(new Blob([bytes], {type: "application/pdf"}));
		const a = document.createElement("a");
		a.href = url;
		a.download = pdfFileName(char.name);
		a.rel = "noopener";
		document.body.append(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 10000);
	} catch (e) {
		console.error("PDF export failed", e);
		toast?.(t("pdf.failed"), "error");
	}
}

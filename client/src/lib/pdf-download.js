// Builds the PDF of a character sheet in the browser and starts the download. Nothing goes to the server.
import {buildSheetPdf, pdfFileName} from "@shared/sheet-pdf.js";

export function downloadPdfBytes (bytes, fileName) {
	const url = URL.createObjectURL(new Blob([bytes], {type: "application/pdf"}));
	const a = document.createElement("a");
	a.href = url;
	a.download = fileName;
	a.rel = "noopener";
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function downloadSheetPdf ({char, result, idx, t, toast}) {
	try {
		downloadPdfBytes(buildSheetPdf({char, result, idx, t}), pdfFileName(char.name));
	} catch (e) {
		console.error("PDF export failed", e);
		toast?.(t("pdf.failed"), "error");
	}
}
